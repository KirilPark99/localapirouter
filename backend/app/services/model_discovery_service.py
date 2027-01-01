import asyncio
import re
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy import func, select, update, delete as sa_delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.entities import CredentialModelAccess, DiscoveredModel, Provider, ProviderCredential
from app.schemas.entities import DiscoveredModelRead, DiscoveredModelUpdate, ModelRatingInfo, normalize_model_type
from app.core.crypto import decrypt_secret
from app.adapters.factory import get_adapter
from app.services.proxy_service import ProxyService
from app.services.credential_service import CredentialService
from app.services.model_ratings_service import ModelRatingsService
from app.services.model_limits_service import ModelLimitsService
from app.core.errors import RouterException
from app.services.audio_service import AUDIO_ENDPOINT, audio_metadata, is_transcription_model

class DuplicateModelError(ValueError):
    pass


class ModelDiscoveryService:
    # ponytail: serialize manual adds in one process; use a DB constraint for multiple writers.
    _manual_add_lock = asyncio.Lock()

    @staticmethod
    def _set_model_type(model, model_type):
        from app.services.audio_service import SPEECH_ENDPOINT, speech_metadata
        previous_type = model.model_type
        model.model_type = model_type
        if model.model_type == "tts":
            model.capabilities = speech_metadata(model.capabilities)
            model.supported_endpoints = [SPEECH_ENDPOINT]
        elif model.model_type == "audio":
            model.capabilities = {**audio_metadata(model.capabilities), "text_to_speech": False}
            model.supported_endpoints = [AUDIO_ENDPOINT]
        elif previous_type in ("audio", "tts") or any(
                (model.capabilities or {}).get(key) is True for key in ("transcription", "text_to_speech")):
            model.capabilities = {**(model.capabilities or {}), "chat": True, "streaming": True,
                **{key: "unknown" for key in ("tools", "vision", "audio_input", "audio_output", "embeddings", "structured_output", "reasoning")},
                "transcription": False, "text_to_speech": False}
            model.supported_endpoints = ["/chat/completions"]
        endpoints = [path for path in model.supported_endpoints or [] if path not in ("/systemone", "/v1/systemone")]
        if model_type == "jev":
            endpoints = list(dict.fromkeys(["/chat/completions", *endpoints, "/v1/systemone"]))
        model.supported_endpoints = endpoints
        model.capabilities = {**(model.capabilities or {}), "system_one": model_type == "jev"}

    @classmethod
    def _validate_reasoning_effort(cls, val: Optional[str]) -> Optional[str]:
        if val is None:
            return None
        val = str(val).strip()
        if not val or val.lower() in ("default", "reset", "clear", "none_default"):
            return None
        if re.search(r"\d", val):
            raise ValueError("Reasoning effort cannot contain numbers, only words allowed")
        if not re.match(r"^[a-zA-Zа-яА-Я_-]+$", val):
            raise ValueError("Reasoning effort must contain only letters (a-z)")
        return val.lower()

    @staticmethod
    def compute_canonical_slug(provider_slug: str, provider_model_id: str) -> str:
        clean_model = provider_model_id.strip()
        if clean_model.startswith(f"{provider_slug}/"):
            return clean_model
        return f"{provider_slug}/{clean_model}"

    @classmethod
    async def fetch_models_for_credential(
        cls,
        db: AsyncSession,
        credential_id: int,
        new_models_out: Optional[List[str]] = None,
    ) -> List[DiscoveredModelRead]:
        result = await db.execute(
            select(ProviderCredential)
            .where(ProviderCredential.id == credential_id)
            .options(
                selectinload(ProviderCredential.provider),
                selectinload(ProviderCredential.proxy),
            )
        )
        cred = result.scalar_one_or_none()
        if not cred:
            raise ValueError(f"Credential {credential_id} not found")

        provider = cred.provider
        if not cred.enabled or not provider.enabled:
            raise ValueError("Credential or provider is disabled")
        api_key = decrypt_secret(cred.encrypted_api_key)
        proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
        adapter = get_adapter(provider.adapter_type)

        # Call adapter list_models
        discovered_data = await adapter.list_models(
            base_url=provider.base_url,
            api_key=api_key,
            extra_headers=provider.extra_headers,
            configuration=CredentialService.module_runtime_configuration(provider, cred),
            proxy_url=proxy_url,
        )

        now = datetime.now(timezone.utc)
        if not discovered_data:
            # An empty licence/account response is ambiguous; never revoke access implicitly.
            cred.catalog_checked_at = now
            await db.commit()
            return await cls.list_models(db, provider_id=provider.id)
        found_model_ids = {m.provider_model_id for m in discovered_data}

        # Query existing models for this provider (models belong to the provider)
        existing_result = await db.execute(
            select(DiscoveredModel).where(
                DiscoveredModel.provider_id == provider.id,
            )
        )
        existing_models = {m.provider_model_id: m for m in existing_result.scalars().all()}

        # Upsert models
        from app.services.audio_service import is_speech_model
        for item in discovered_data:
            speech = is_speech_model(item.provider_model_id, item.supported_endpoints)
            transcription = is_transcription_model(item.provider_model_id, item.supported_endpoints)
            canonical_slug = cls.compute_canonical_slug(provider.slug, item.provider_model_id)
            if item.provider_model_id in existing_models:
                # Update existing model without creating duplicate
                m = existing_models[item.provider_model_id]
                m.display_name = item.display_name
                m.capabilities = item.capabilities
                m.supported_endpoints = item.supported_endpoints
                if m.context_length is None and item.context_length is not None:
                    m.context_length = item.context_length
                m.max_output_tokens = item.max_output_tokens or m.max_output_tokens
                m.available = True
                m.discovered_at = now
                if m.model_type == "tts" or speech:
                    cls._set_model_type(m, "tts")
                elif transcription:
                    cls._set_model_type(m, "audio")
                elif m.model_type == "jev":
                    cls._set_model_type(m, "jev")
            else:
                # Insert new model
                low_id = item.provider_model_id.lower()
                auto_type = "tts" if speech else "audio" if transcription else "jev" if ("jev" in low_id or "typesafe" in low_id) and ("router" not in low_id) else "openai"
                new_model = DiscoveredModel(
                    provider_id=provider.id,
                    credential_id=None,
                    provider_model_id=item.provider_model_id,
                    display_name=item.display_name,
                    canonical_slug=canonical_slug,
                    capabilities=item.capabilities,
                    supported_endpoints=item.supported_endpoints,
                    context_length=item.context_length,
                    max_output_tokens=item.max_output_tokens,
                    input_price_per_1m=item.input_price_per_1m,
                    output_price_per_1m=item.output_price_per_1m,
                    model_type=auto_type,
                    enabled=True,
                    available=True,
                    is_visible=True,
                    discovered_at=now,
                )
                cls._set_model_type(new_model, auto_type)
                db.add(new_model)
                existing_models[item.provider_model_id] = new_model
                if new_models_out is not None:
                    new_models_out.append(canonical_slug)

        # Availability is shared and unioned across profiles; per-profile access lives below.
        await db.flush()
        provider_model_ids = [m for m in existing_models.values() if m.provider_model_id in found_model_ids]
        current = {r.model_id: r for r in (await db.scalars(select(CredentialModelAccess).where(
            CredentialModelAccess.credential_id == credential_id))).all()}
        valid_ids = {m.id for m in provider_model_ids}
        for model in provider_model_ids:
            row = current.pop(model.id, None)
            if row is None:
                db.add(CredentialModelAccess(credential_id=credential_id, model_id=model.id,
                                             allowed=True, source="discovery", checked_at=now))
            else:
                row.allowed = True
                row.source = "discovery"
                row.checked_at = now
        for row in current.values():
            # Probe-only rows (allowed=None, no discovery verdict) only carry probes — never deny via them.
            if row.allowed is None and row.source == "probe":
                continue
            if row.allowed is not False:
                row.allowed = False
                row.source = "discovery"
                row.checked_at = now
        cred.catalog_checked_at = now
        cred.catalog_complete_at = now
        await db.commit()
        return await cls.list_models(db, provider_id=provider.id)

    @classmethod
    async def filter_model_profiles(cls, db: AsyncSession, model, credentials, request=None) -> list:
        """Keep only profiles confirmed to serve this model; no rows at all keeps legacy behavior."""
        credentials = list(credentials)
        model_id = getattr(model, "id", None)
        if (not credentials or model_id is None or not isinstance(db, AsyncSession)
                or not isinstance(model, DiscoveredModel)):
            return credentials
        creds = [c for c in credentials if getattr(c, "id", None) is not None
                 and (getattr(c, "provider_id", None) in (None, model.provider_id))]
        if not creds:
            return []
        ids = [c.id for c in creds]
        rows = (await db.scalars(select(CredentialModelAccess).where(
            CredentialModelAccess.model_id == model_id,
        ))).all()
        denied = {r.credential_id for r in rows if r.allowed is False and r.credential_id in ids}
        allowed_all = {r.credential_id for r in rows if r.allowed is True}
        has_discovery = any(r.source == "discovery" for r in rows)
        by_cred = {r.credential_id: r for r in rows}
        caps = model.capabilities or {}

        # Only check capabilities a real request actually uses (plain text is never blocked by tool tests).
        wants_tools = bool(getattr(request, "tools", None)) or (
            isinstance(getattr(request, "tool_choice", None), (str, dict)) and bool(getattr(request, "tool_choice", None)))
        rf = getattr(request, "response_format", None)
        wants_schema = isinstance(rf, dict) and rf.get("type") in ("json_schema", "json_object")
        wants_vision = isinstance(getattr(request, "messages", None), list) and any(
            isinstance(getattr(m, "content", None), list) and any(
                isinstance(p, dict) and p.get("type") in ("image_url", "image", "input_image") for p in m.content)
            for m in request.messages)

        def permitted(c) -> bool:
            if c.id in denied:
                return False
            # Explicit declared False on capabilities blocks matching modality before dispatch.
            if wants_tools and caps.get("tools") is False:
                return False
            if wants_vision and caps.get("vision") is False:
                return False
            row = by_cred.get(c.id)
            probes = (row.probes or {}) if row is not None else {}
            # Probes are only applied to real requests that use them — and ONLY confirmed 'unsupported' verdicts.
            if wants_tools and (probes.get("tools") or {}).get("status") == "unsupported":
                return False
            # Strict native-tool requirement: never route to emulation.
            if wants_tools and (getattr(request, "native_tools_only", False) or (getattr(request, "tool_choice", None) == "native")):
                impl = (probes.get("tools") or {}).get("implementation") or ("native" if caps.get("native_tools", True) else "emulation")
                if impl != "native":
                    return False
            if wants_schema and (probes.get("json_schema") or {}).get("status") == "unsupported":
                return False
            if wants_vision and (probes.get("vision") or {}).get("status") == "unsupported":
                return False
            if c.id in allowed_all:
                return True
            # Profile explicitly synced its catalog and this model was absent from its snapshot.
            if has_discovery and getattr(c, "catalog_complete_at", None) is not None and getattr(c, "enabled", True):
                return False
            # Never confirmed profile must not ride on a model confirmed for specific profiles.
            if allowed_all:
                return False
            return True

        return [c for c in creds if permitted(c)]

    @classmethod
    async def restrict_model_profile(cls, credential_id: int, model_id, db: Optional[AsyncSession] = None) -> None:
        """Remove one profile-model pair after a confirmed upstream restricted-model refusal."""
        from app.core.database import AsyncSessionLocal
        async def apply(session: AsyncSession):
            cred = await session.get(ProviderCredential, credential_id)
            if cred is None:
                return
            if isinstance(model_id, int):
                mid = model_id
            else:
                mid = await session.scalar(select(DiscoveredModel.id).where(
                    DiscoveredModel.provider_id == cred.provider_id,
                    DiscoveredModel.provider_model_id == model_id,
                ).limit(1))
            if mid is None:
                return
            row = await session.get(CredentialModelAccess, (credential_id, mid))
            if row is None:
                session.add(CredentialModelAccess(credential_id=credential_id, model_id=mid,
                                                  allowed=False, source="error",
                                                  checked_at=datetime.now(timezone.utc)))
            else:
                row.allowed = False
                row.source = "error"
                row.checked_at = datetime.now(timezone.utc)
            await session.commit()
        if db is not None:
            await apply(db)
        else:
            async with AsyncSessionLocal() as session:
                await apply(session)

    @classmethod
    async def fetch_all_models(cls, db: AsyncSession) -> dict:
        result = await db.execute(
            select(ProviderCredential).where(
                ProviderCredential.enabled == True,
                ProviderCredential.provider.has(Provider.enabled == True),
            )
        )
        creds = result.scalars().all()
        summary = {
            "total_credentials": len(creds),
            "success": 0,
            "failed": 0,
            "errors": {},
            "new_models_count": 0,
            "new_models": [],
        }
        new_models: List[str] = []
        for c in creds:
            try:
                await cls.fetch_models_for_credential(db, c.id, new_models_out=new_models)
                summary["success"] += 1
            except Exception as e:
                summary["failed"] += 1
                summary["errors"][c.name] = str(e)
        summary["new_models_count"] = len(new_models)
        summary["new_models"] = new_models
        return summary

    @classmethod
    async def fetch_models_for_provider(cls, db: AsyncSession, provider_id: int) -> dict:
        result = await db.execute(
            select(ProviderCredential).where(
                ProviderCredential.provider_id == provider_id,
                ProviderCredential.enabled == True,
            )
        )
        creds = result.scalars().all()
        if not creds:
            raise ValueError(f"No enabled credentials found for provider ID {provider_id}")

        summary = {
            "total_credentials": len(creds),
            "success": 0,
            "failed": 0,
            "errors": {},
            "new_models_count": 0,
            "new_models": [],
        }
        new_models: List[str] = []
        for c in creds:
            try:
                await cls.fetch_models_for_credential(db, c.id, new_models_out=new_models)
                summary["success"] += 1
            except Exception as e:
                summary["failed"] += 1
                summary["errors"][c.name] = str(e)
        summary["new_models_count"] = len(new_models)
        summary["new_models"] = new_models
        return summary

    @classmethod
    async def batch_update_models(
        cls,
        db: AsyncSession,
        model_ids: List[int],
        enabled: Optional[bool] = None,
        is_visible: Optional[bool] = None,
        context_length: Optional[int] = None,
        reasoning_effort: Optional[str] = None,
        set_reasoning_effort: bool = False,
        temperature: Optional[float] = None,
        set_temperature: bool = False,
        model_type: Optional[str] = None,
        set_model_type: bool = False,
    ) -> int:
        if not model_ids:
            return 0
        values = {}
        if enabled is not None:
            values["enabled"] = enabled
        if is_visible is not None:
            values["is_visible"] = is_visible
        if context_length is not None:
            values["context_length"] = context_length if context_length > 0 else None
        if set_reasoning_effort:
            values["reasoning_effort"] = cls._validate_reasoning_effort(reasoning_effort)
        if set_temperature:
            values["temperature"] = DiscoveredModelUpdate.validate_temperature_range(temperature)
        if set_model_type and model_type is not None:
            model_type = normalize_model_type(model_type)
            models = (await db.scalars(select(DiscoveredModel).where(DiscoveredModel.id.in_(model_ids)))).all()
            for model in models:
                for field, value in values.items():
                    setattr(model, field, value)
                cls._set_model_type(model, model_type)
            await db.commit()
            return len(models)
        if values:
            result = await db.execute(
                update(DiscoveredModel)
                .where(DiscoveredModel.id.in_(model_ids))
                .values(**values)
            )
            await db.commit()
            return result.rowcount or 0
        return 0

    @classmethod
    async def set_visible_only(cls, db: AsyncSession, model_ids: List[int]) -> int:
        from sqlalchemy import case
        if model_ids:
            await db.execute(
                update(DiscoveredModel).values(
                    is_visible=case((DiscoveredModel.id.in_(model_ids), True), else_=False)
                )
            )
        else:
            await db.execute(update(DiscoveredModel).values(is_visible=False))
        count = await db.scalar(select(func.count()).select_from(DiscoveredModel).where(DiscoveredModel.is_visible.is_(True)))
        await db.commit()
        return count or 0

    @classmethod
    async def set_all_visibility(
        cls, db: AsyncSession, is_visible: bool, provider_id: Optional[int] = None
    ) -> int:
        stmt = update(DiscoveredModel).values(is_visible=is_visible)
        if provider_id is not None:
            stmt = stmt.where(DiscoveredModel.provider_id == provider_id)
        res = await db.execute(stmt)
        await db.commit()
        return res.rowcount or 0

    @classmethod
    async def add_model_manually(
        cls,
        db: AsyncSession,
        provider_id: int,
        credential_id: Optional[int],
        provider_model_id: str,
        display_name: str,
        context_length: Optional[int] = None,
        max_output_tokens: Optional[int] = None,
        model_type: Optional[str] = None,
    ) -> DiscoveredModelRead:
        p_res = await db.execute(select(Provider).where(Provider.id == provider_id))
        provider = p_res.scalar_one_or_none()
        if not provider:
            raise ValueError(f"Provider {provider_id} not found")

        if credential_id is not None:
            credential = await db.get(ProviderCredential, credential_id)
            if credential is None or credential.provider_id != provider_id:
                raise ValueError("Credential does not belong to the selected provider")
        provider_model_id = provider_model_id.strip()
        canonical_slug = cls.compute_canonical_slug(provider.slug, provider_model_id)
        if not canonical_slug.removeprefix(f"{provider.slug}/").strip():
            raise ValueError("Provider model ID must not be blank")
        if any(value is not None and value <= 0 for value in (context_length, max_output_tokens)):
            raise ValueError("Model token limits must be positive")
        now = datetime.now(timezone.utc)

        clean_mid = provider_model_id.lower()
        from app.services.audio_service import is_speech_model
        if model_type is not None:
            resolved_type = normalize_model_type(model_type)
        elif is_speech_model(provider_model_id):
            resolved_type = "tts"
        elif is_transcription_model(provider_model_id):
            resolved_type = "audio"
        elif ("jev" in clean_mid or "typesafe" in clean_mid) and ("router" not in clean_mid):
            resolved_type = "jev"
        else:
            resolved_type = "openai"

        model = DiscoveredModel(
            provider_id=provider_id,
            credential_id=credential_id,
            provider_model_id=provider_model_id,
            display_name=display_name.strip() or provider_model_id,
            canonical_slug=canonical_slug,
            capabilities={
                "chat": True,
                "streaming": True,
                "tools": "unknown",
                "vision": "unknown",
                "audio_input": "unknown",
                "audio_output": "unknown",
                "embeddings": "unknown",
                "structured_output": "unknown",
                "reasoning": "unknown",
            },
            supported_endpoints=["/chat/completions"],
            context_length=context_length,
            max_output_tokens=max_output_tokens,
            input_price_per_1m=None,
            output_price_per_1m=None,
            model_type=resolved_type,
            enabled=True,
            available=True,
            discovered_at=now,
        )
        cls._set_model_type(model, resolved_type)
        async with cls._manual_add_lock:
            existing = await db.scalar(select(DiscoveredModel.id).where(
                DiscoveredModel.provider_id == provider.id,
                DiscoveredModel.credential_id == credential_id,
                DiscoveredModel.canonical_slug == canonical_slug,
            ).limit(1))
            if existing is not None:
                raise DuplicateModelError("Model already exists for this provider and credential")
            db.add(model)
            await db.commit()
        await db.refresh(model)
        return await cls.get_model_read(db, model.id)

    @classmethod
    def _to_model_read(cls, m: DiscoveredModel) -> DiscoveredModelRead:
        rating_data = ModelRatingsService.find_rating(
            provider_model_id=m.provider_model_id,
            canonical_slug=m.canonical_slug,
            display_name=m.display_name,
        )
        rating = ModelRatingInfo(**rating_data) if rating_data else None
        limits = ModelLimitsService.compute_model_limits_fast(m, m.credential)

        return DiscoveredModelRead(
            id=m.id,
            provider_id=m.provider_id,
            provider_name=m.provider.name if m.provider else "",
            credential_id=m.credential_id,
            credential_name=m.credential.name if m.credential else None,
            provider_model_id=m.provider_model_id,
            display_name=m.display_name,
            canonical_slug=m.canonical_slug,
            capabilities=m.capabilities,
            supported_endpoints=m.supported_endpoints,
            context_length=m.context_length,
            max_output_tokens=m.max_output_tokens,
            input_price_per_1m=m.input_price_per_1m,
            output_price_per_1m=m.output_price_per_1m,
            enabled=m.enabled,
            available=m.available,
            is_visible=getattr(m, "is_visible", True),
            reasoning_effort=getattr(m, "reasoning_effort", None),
            temperature=getattr(m, "temperature", None),
            model_type=getattr(m, "model_type", "openai") or "openai",
            discovered_at=m.discovered_at,
            created_at=getattr(m, "created_at", None),
            rating=rating,
            limits=limits,
        )

    @classmethod
    async def list_models(
        cls,
        db: AsyncSession,
        provider_id: Optional[int] = None,
        credential_id: Optional[int] = None,
        only_enabled: bool = False,
    ) -> List[DiscoveredModelRead]:
        query = select(DiscoveredModel).options(
            selectinload(DiscoveredModel.provider),
            selectinload(DiscoveredModel.credential),
        )
        if provider_id is not None:
            query = query.where(DiscoveredModel.provider_id == provider_id)
        if credential_id is not None:
            query = query.where(DiscoveredModel.credential_id == credential_id)
        if only_enabled:
            query = query.where(DiscoveredModel.enabled == True, DiscoveredModel.available == True)

        query = query.order_by(DiscoveredModel.canonical_slug.asc())
        result = await db.execute(query)
        models = result.scalars().all()

        return [cls._to_model_read(m) for m in models]

    @classmethod
    async def get_model_read(cls, db: AsyncSession, model_id: int) -> Optional[DiscoveredModelRead]:
        result = await db.execute(
            select(DiscoveredModel)
            .where(DiscoveredModel.id == model_id)
            .options(
                selectinload(DiscoveredModel.provider),
                selectinload(DiscoveredModel.credential),
            )
        )
        m = result.scalar_one_or_none()
        if not m:
            return None
        return cls._to_model_read(m)

    @classmethod
    async def update_model(
        cls, db: AsyncSession, model_id: int, data: DiscoveredModelUpdate
    ) -> Optional[DiscoveredModelRead]:
        result = await db.execute(select(DiscoveredModel).where(DiscoveredModel.id == model_id))
        m = result.scalar_one_or_none()
        if not m:
            return None

        if data.enabled is not None:
            m.enabled = data.enabled
        if data.is_visible is not None:
            m.is_visible = data.is_visible
        if data.display_name is not None:
            m.display_name = data.display_name
        if "input_price_per_1m" in data.model_fields_set:
            m.input_price_per_1m = data.input_price_per_1m
        if "output_price_per_1m" in data.model_fields_set:
            m.output_price_per_1m = data.output_price_per_1m
        if "context_length" in data.model_fields_set:
            m.context_length = data.context_length if (data.context_length is not None and data.context_length > 0) else None
        if "reasoning_effort" in data.model_fields_set:
            m.reasoning_effort = cls._validate_reasoning_effort(data.reasoning_effort)
        if "temperature" in data.model_fields_set:
            m.temperature = data.temperature
        if "model_type" in data.model_fields_set and data.model_type is not None:
            cls._set_model_type(m, data.model_type)

        await db.commit()
        return await cls.get_model_read(db, model_id)

    @classmethod
    async def delete_model(cls, db: AsyncSession, model_id: int) -> bool:
        result = await db.execute(select(DiscoveredModel).where(DiscoveredModel.id == model_id))
        m = result.scalar_one_or_none()
        if not m:
            return False
        await db.delete(m)
        await db.commit()
        return True


async def filter_model_profiles(db, model, credentials, request=None):
    return await ModelDiscoveryService.filter_model_profiles(db, model, credentials, request)


async def restrict_model_profile(credential_id, model_id):
    return await ModelDiscoveryService.restrict_model_profile(credential_id, model_id)
