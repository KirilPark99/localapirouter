import time
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy import select, delete, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.models.entities import ProviderCredential, Provider, Proxy, CredentialModelPreference, DiscoveredModel
from app.schemas.entities import CredentialCreate, CredentialUpdate, CredentialRead, CredentialTestResult
from app.core.crypto import encrypt_secret, decrypt_secret, compute_fingerprint, mask_secret
from app.core.circuit_breaker import circuit_breaker, CredentialStatus
from app.adapters.factory import get_adapter
from app.services.proxy_service import ProxyService
from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error

class CredentialService:
    @classmethod
    def module_runtime_configuration(cls, provider, credential, router_key=None):
        configuration = {**provider.adapter_configuration,
            "credential_metadata": getattr(credential, "metadata_json", {}) or {}}
        configuration["credential_id"] = credential.id
        if configuration.get("module_id") == "freebuff":
            # SQLite can reuse a deleted numeric ID; retained pools belong to the original record.
            created = credential.created_at
            configuration["credential_instance"] = (
                created.replace(tzinfo=timezone.utc) if created.tzinfo is None
                else created.astimezone(timezone.utc)
            ).isoformat()
        if configuration.get("module_id") in ("lingling", "freebuff", "qoder"):
            configuration["profile_proxy_id"] = getattr(credential, "proxy_id", None)
        module = configuration.get("module_id")
        muse = module in ("muse-spark-web", "muse-web")
        if muse or module in ("workbuddy", "deepseek_web"):
            # Only a trusted router identity can opt into server-side thread reuse.
            scope = "muse_scope" if muse else {"workbuddy": "workbuddy_scope", "deepseek_web": "deepseek_scope"}[module]
            configuration[scope] = (
                router_key.id, str(router_key.created_at), str(credential.created_at)
            ) if router_key and router_key.id else None
        if not muse and configuration.get("module_id") not in ("codex_cli", "grok_builder_cli", "qoder", "kimi_web"):
            return configuration

        original_secret = credential.encrypted_api_key

        async def persist_credentials(fields):
            nonlocal original_secret
            import json
            from app.core.database import AsyncSessionLocal
            if muse:
                cookie = fields.get("cookie") if isinstance(fields, dict) else None
                if (not isinstance(cookie, str) or set(fields) != {"cookie"} or not cookie.strip()
                        or len(cookie) > 32768 or not cookie.isascii() or not cookie.isprintable()):
                    raise ValueError("Invalid rotated Muse cookie")
            elif configuration["module_id"] == "qoder":
                from modules.qoder.handler import normalize_auth
                if not isinstance(fields, dict) or set(fields) != {"auth_json"}:
                    raise ValueError("Invalid rotated Qoder account fields")
                normalize_auth(fields)
            elif (not isinstance(fields, dict) or not fields or
                any(name not in ("access_token", "refresh_token", "id_token") or not isinstance(value, str) or not value for name, value in fields.items())):
                raise ValueError("Invalid rotated CLI token fields")
            async with AsyncSessionLocal() as db:
                if muse:
                    from app.services.quota_service import lock_key
                    # Serialize compare + replace with profile edits, in provider → credential order.
                    await lock_key(db, credential.provider_id, Provider)
                    await lock_key(db, credential.id, ProviderCredential)
                current = await cls.get_credential(db, credential.id)
                if current is None:
                    raise ValueError("CLI credential was deleted during refresh")
                if muse:
                    if current.encrypted_api_key != original_secret:
                        raise ValueError("Muse profile changed during refresh")
                elif decrypt_secret(current.encrypted_api_key) != decrypt_secret(original_secret):
                    raise ValueError("CLI credential was changed during refresh")
                values = json.loads(decrypt_secret(current.encrypted_api_key))
                if not isinstance(values, dict):
                    raise ValueError("CLI credentials must use encrypted JSON storage")
                values.update(fields)
                if not muse and configuration["module_id"] != "qoder" and values.get("auth_json"):
                    auth = json.loads(values["auth_json"])
                    if not isinstance(auth, dict):
                        raise ValueError("Invalid pasted CLI auth JSON")
                    if configuration["module_id"] == "codex_cli":
                        tokens = auth.get("tokens") if isinstance(auth.get("tokens"), dict) else auth
                        tokens.update(fields)
                    else:
                        for entry in auth.values():
                            if isinstance(entry, dict) and ("key" in entry or "access_token" in entry):
                                entry.update(fields)
                                if "key" in entry:
                                    entry["key"] = fields["access_token"]
                                break
                        else:
                            raise ValueError("Grok pasted auth JSON has no token entry")
                    values["auth_json"] = json.dumps(auth)
                await cls.update_credential(db, current.id, CredentialUpdate(api_key=json.dumps(values)), invalidate_module=False)
                original_secret = current.encrypted_api_key

        async def read_credentials():
            """Fresh persisted token view; raises when the profile was removed or disabled."""
            import json
            from app.core.database import AsyncSessionLocal
            async with AsyncSessionLocal() as db:
                current = await cls.get_credential(db, credential.id)
                if current is None:
                    raise ValueError("CLI credential was deleted during refresh")
                if not current.enabled:
                    raise ValueError("CLI credential is disabled")
                raw = decrypt_secret(current.encrypted_api_key)
                try:
                    values = json.loads(raw)
                except Exception as exc:
                    raise ValueError("CLI credentials must use encrypted JSON storage") from exc
                if not isinstance(values, dict):
                    raise ValueError("CLI credentials must use encrypted JSON storage")
                auth_json = values.get("auth_json")
                if isinstance(auth_json, str) and auth_json:
                    try:
                        auth = json.loads(auth_json)
                    except Exception:
                        return values
                    if isinstance(auth, dict):
                        if isinstance(auth.get("tokens"), dict):
                            values = {**values, **auth["tokens"]}
                        else:
                            for entry in auth.values():
                                if isinstance(entry, dict) and ("key" in entry or "access_token" in entry):
                                    values = {**values, **entry}
                                    break
                return values

        configuration["read_credentials"] = read_credentials
        configuration["persist_credentials"] = persist_credentials
        return configuration

    @staticmethod
    def _is_keyless(provider: Provider, raw_key: str) -> bool:
        allowed = provider.auth_type == "none" or (provider.configuration or {}).get("external_auth") is True
        sentinel = raw_key.lower() in ("no-key", "none", "empty", "keyless", "")
        if sentinel and not allowed:
            raise ValueError("API Key cannot be empty/keyless for authenticated providers; explicitly select No Auth or external_auth")
        return provider.auth_type == "none" or sentinel

    @classmethod
    async def list_credentials(cls, db: AsyncSession, provider_id: Optional[int] = None) -> List[CredentialRead]:
        query = select(ProviderCredential).options(
            selectinload(ProviderCredential.provider),
            selectinload(ProviderCredential.proxy),
            selectinload(ProviderCredential.discovered_models),
        )
        if provider_id is not None:
            query = query.where(ProviderCredential.provider_id == provider_id)
        query = query.order_by(ProviderCredential.priority.asc(), ProviderCredential.id.desc())

        result = await db.execute(query)
        creds = result.scalars().all()
        return [cls._build_credential_read(c) for c in creds]

    @staticmethod
    def availability_summary(credential_id: int, enabled: bool = True) -> dict:
        """Shared status for both admin profile lists: auth, service, and generation."""
        cb = circuit_breaker.get_status(credential_id)
        if not enabled:
            status = CredentialStatus.DISABLED
            auth = service = generation = "disabled"
        else:
            status = cb["status"]
            auth = "invalid" if status == CredentialStatus.INVALID else "authorized"
            service = "cooldown" if status in (CredentialStatus.COOLDOWN, CredentialStatus.RATE_LIMITED) else "available"
            generation = "available" if status in (CredentialStatus.HEALTHY, CredentialStatus.DEGRADED) else "limited"
            if cb.get("model_cooldowns"):
                generation = "model_limited" if generation == "available" else generation
        return {"status": status, "authorization": auth, "service_availability": service,
                "generation_availability": generation,
                "cooldown_until": (at.isoformat() if (at := cb.get("cooldown_until")) else None),
                "cooldown_remaining_seconds": cb.get("cooldown_remaining_seconds", 0),
                "reason": cb.get("reason") or ("DISABLED" if not enabled else None),
                "scope": cb.get("scope") or ("credential" if cb.get("cooldown_until") else None),
                "model_cooldowns": cb.get("model_cooldowns"),
                "last_generation_at": (at.isoformat() if (at := cb.get("last_generation_at")) else None)}

    @staticmethod
    def _build_credential_read(c: ProviderCredential) -> CredentialRead:
        summary = CredentialService.availability_summary(c.id, c.enabled)
        cb_status = circuit_breaker.get_status(c.id)
        status = summary["status"]
        cooldown_until = summary["cooldown_until"] or c.cooldown_until
        model_cooldowns = cb_status.get("model_cooldowns") or None

        return CredentialRead(
            id=c.id,
            quota_rules=c.quota_rules or [],
            provider_id=c.provider_id,
            provider_name=c.provider.name,
            name=c.name,
            group_name=c.group_name,
            masked_key=c.masked_key,
            key_fingerprint=c.key_fingerprint,
            enabled=c.enabled,
            proxy_id=c.proxy_id,
            proxy_name=c.proxy.name if c.proxy else None,
            status=status,
            last_checked_at=c.last_checked_at,
            last_success_at=c.last_success_at,
            last_error=c.last_error,
            consecutive_failures=c.consecutive_failures,
            cooldown_until=cooldown_until,
            model_cooldowns=model_cooldowns,
            last_generation_at=cb_status.get("last_generation_at"),
            authorization=summary["authorization"],
            service_availability=summary["service_availability"],
            generation_availability=summary["generation_availability"],
            cooldown_remaining_seconds=summary["cooldown_remaining_seconds"],
            reason=summary.get("reason"),
            scope=summary.get("scope"),
            priority=c.priority,
            weight=c.weight,
            rpm_limit=c.rpm_limit,
            tpm_limit=c.tpm_limit,
            max_concurrency=c.max_concurrency,
            notes=c.notes,
            discovered_models_count=len(c.discovered_models) if c.discovered_models else 0,
            created_at=c.created_at,
        )

    @classmethod
    async def get_credential(cls, db: AsyncSession, credential_id: int) -> Optional[ProviderCredential]:
        result = await db.execute(
            select(ProviderCredential).where(ProviderCredential.id == credential_id).options(
                selectinload(ProviderCredential.provider),
                selectinload(ProviderCredential.proxy),
                selectinload(ProviderCredential.discovered_models),
                selectinload(ProviderCredential.model_preferences).selectinload(CredentialModelPreference.model),
            )
        )
        return result.scalar_one_or_none()

    @staticmethod
    async def _resolve_proxy(db: AsyncSession, proxy_id: Optional[int]) -> Optional[Proxy]:
        if proxy_id is None:
            return None
        if type(proxy_id) is not int or not 1 <= proxy_id < 2**63:
            raise ValueError("Invalid proxy ID")
        proxy = await db.get(Proxy, proxy_id)
        if proxy is None:
            raise ValueError("Proxy not found")
        return proxy

    @staticmethod
    async def _checked_fingerprint(db: AsyncSession, provider_id: int, key: str, credential_id: Optional[int] = None) -> str:
        from app.services.quota_service import lock_key
        if key.startswith(("http://", "https://")):
            raise ValueError("The provided API key looks like a URL. Please enter your actual provider API key / secret token, not the Base URL.")
        fingerprint = compute_fingerprint(key)
        # Serialize the duplicate check and write, including when the provider has no keys yet.
        await lock_key(db, provider_id, Provider)
        duplicate = select(ProviderCredential.id).where(
            ProviderCredential.provider_id == provider_id,
            ProviderCredential.key_fingerprint == fingerprint,
        )
        if credential_id is not None:
            duplicate = duplicate.where(ProviderCredential.id != credential_id)
        if await db.scalar(duplicate.limit(1)) is not None:
            raise ValueError("This API Key is already registered for this provider.")
        return fingerprint

    @classmethod
    async def create_credential(cls, db: AsyncSession, data: CredentialCreate) -> CredentialRead:
        prov_res = await db.execute(select(Provider).where(Provider.id == data.provider_id))
        prov = prov_res.scalar_one_or_none()
        if not prov:
            raise ValueError(f"Provider {data.provider_id} not found")

        proxy = await cls._resolve_proxy(db, data.proxy_id)
        raw_key = data.api_key.strip()
        if not cls._is_keyless(prov, raw_key):
            fingerprint = await cls._checked_fingerprint(db, data.provider_id, raw_key)
            encrypted_key = encrypt_secret(raw_key)
            masked = mask_secret(raw_key)
        else:
            fingerprint = f"keyless_{data.provider_id}_{uuid.uuid4().hex[:12]}"
            encrypted_key = encrypt_secret("no-key")
            masked = "(Keyless / No Auth)"

        from app.services.api_key_service import ApiKeyService
        rules = ApiKeyService._prepare_rules(getattr(data, "quota_rules", []), [])
        raw_group = getattr(data, "group_name", None)
        cred = ProviderCredential(
            provider_id=data.provider_id,
            name=data.name,
            group_name=(raw_group.strip() if raw_group and raw_group.strip() else None),
            encrypted_api_key=encrypted_key,
            key_fingerprint=fingerprint,
            masked_key=masked,
            enabled=True,
            proxy=proxy,
            status=CredentialStatus.HEALTHY,
            priority=data.priority,
            weight=data.weight,
            rpm_limit=data.rpm_limit,
            tpm_limit=data.tpm_limit,
            max_concurrency=data.max_concurrency,
            notes=getattr(data, "notes", None),
            consecutive_failures=0,
            metadata_json={},
            quota_rules=rules,
        )
        db.add(cred)
        await db.commit()

        # Fetch with relationships
        full_cred = await cls.get_credential(db, cred.id)
        assert full_cred is not None

        return cls._build_credential_read(full_cred)

    @classmethod
    async def close_module_profile(cls, provider, credential_id: int) -> None:
        from app.modules.loader import ModuleLoader
        module = ModuleLoader.get_adapter((provider.configuration or {}).get("module_id", ""))
        if module:
            await module.close_profile(credential_id)

    @classmethod
    async def update_credential(cls, db: AsyncSession, credential_id: int, data: CredentialUpdate, *, invalidate_module: bool = True) -> Optional[CredentialRead]:
        cred = await cls.get_credential(db, credential_id)
        if not cred:
            return None
        proxy = await cls._resolve_proxy(db, data.proxy_id)
        if data.api_key is not None:
            clean_key = data.api_key.strip()
            keyless = cls._is_keyless(cred.provider, clean_key)
            if not keyless:
                fingerprint = await cls._checked_fingerprint(db, cred.provider_id, clean_key, credential_id)
        if "quota_rules" in data.model_fields_set:
            from app.services.api_key_service import ApiKeyService
            from app.services.quota_service import lock_key
            cred = await lock_key(db, credential_id, ProviderCredential)
            cred.quota_rules = ApiKeyService._prepare_rules(data.quota_rules or [], cred.quota_rules or [])
        from app.modules.profile_loader import mark_profile_db_owned
        mark_profile_db_owned(cred)
        if data.name is not None:
            cred.name = data.name
        if "group_name" in data.model_fields_set:
            raw_g = data.group_name
            cred.group_name = raw_g.strip() if (raw_g and isinstance(raw_g, str) and raw_g.strip()) else None
        if "notes" in data.model_fields_set:
            raw_notes = data.notes
            cred.notes = raw_notes.strip() if (raw_notes and isinstance(raw_notes, str) and raw_notes.strip()) else None
        if data.api_key is not None:
            if keyless:
                cred.encrypted_api_key = encrypt_secret("no-key")
                if not cred.key_fingerprint.startswith("keyless_"):
                    cred.key_fingerprint = f"keyless_{cred.provider_id}_{uuid.uuid4().hex[:12]}"
                cred.masked_key = "(Keyless / No Auth)"
            else:
                cred.encrypted_api_key = encrypt_secret(clean_key)
                cred.key_fingerprint = fingerprint
                cred.masked_key = mask_secret(clean_key)
        if "proxy_id" in data.model_fields_set:
            cred.proxy = proxy
        if data.enabled is not None:
            cred.enabled = data.enabled
        if data.priority is not None:
            cred.priority = data.priority
        if data.weight is not None:
            cred.weight = data.weight
        if "rpm_limit" in data.model_fields_set:
            cred.rpm_limit = data.rpm_limit
        if "tpm_limit" in data.model_fields_set:
            cred.tpm_limit = data.tpm_limit
        if "max_concurrency" in data.model_fields_set:
            cred.max_concurrency = data.max_concurrency

        if data.api_key is not None or data.enabled:
            circuit_breaker.clear_auth(credential_id)
        if data.api_key is not None or data.enabled is not None:
            cred.status = circuit_breaker.get_status(credential_id)["status"] if cred.enabled else CredentialStatus.DISABLED
        await db.commit()
        await circuit_breaker.flush()
        full_cred = await cls.get_credential(db, credential_id)
        assert full_cred is not None
        if invalidate_module and (data.api_key is not None or data.enabled is False or "proxy_id" in data.model_fields_set):
            await cls.close_module_profile(full_cred.provider, credential_id)
        return cls._build_credential_read(full_cred)

    @classmethod
    async def bulk_assign_proxy(
        cls, db: AsyncSession, credential_ids: List[int], proxy_id: Optional[int]
    ) -> List[CredentialRead]:
        if not credential_ids:
            return []

        from app.modules.profile_loader import mark_profile_db_owned
        proxy = await cls._resolve_proxy(db, proxy_id)
        creds = (await db.scalars(
            select(ProviderCredential)
            .where(ProviderCredential.id.in_(credential_ids))
            .options(selectinload(ProviderCredential.provider), selectinload(ProviderCredential.discovered_models))
            .order_by(ProviderCredential.id.asc())
        )).all()
        changed = [c for c in creds if c.proxy_id != proxy_id]
        for cred in creds:
            mark_profile_db_owned(cred)
            cred.proxy = proxy
        await db.commit()
        for cred in changed:
            await cls.close_module_profile(cred.provider, cred.id)
        return [cls._build_credential_read(c) for c in creds]

    @classmethod
    async def bulk_assign_group(
        cls, db: AsyncSession, credential_ids: List[int], group_name: Optional[str]
    ) -> List[CredentialRead]:
        if not credential_ids:
            return []

        clean_group = group_name.strip() if (group_name and group_name.strip()) else None
        if clean_group and clean_group.lower() in ("no group", "none", "without group", "default", "без группы"):
            clean_group = None

        stmt = (
            update(ProviderCredential)
            .where(ProviderCredential.id.in_(credential_ids))
            .values(group_name=clean_group)
        )
        from app.modules.profile_loader import mark_profile_db_owned
        for cred in (await db.scalars(select(ProviderCredential).where(ProviderCredential.id.in_(credential_ids)))).all():
            mark_profile_db_owned(cred)
        await db.execute(stmt)

        # Ensure folder name is persisted in provider configuration folders if given
        if clean_group:
            prov_ids_res = await db.execute(
                select(ProviderCredential.provider_id)
                .where(ProviderCredential.id.in_(credential_ids))
                .distinct()
            )
            for pid in prov_ids_res.scalars().all():
                prov_res = await db.execute(select(Provider).where(Provider.id == pid))
                prov = prov_res.scalar_one_or_none()
                if prov:
                    cfg = dict(prov.configuration or {})
                    folders = list(cfg.get("folders", []))
                    if clean_group not in folders:
                        folders.append(clean_group)
                        cfg["folders"] = folders
                        prov.configuration = cfg

        await db.commit()

        result = await db.execute(
            select(ProviderCredential)
            .where(ProviderCredential.id.in_(credential_ids))
            .options(
                selectinload(ProviderCredential.provider),
                selectinload(ProviderCredential.proxy),
                selectinload(ProviderCredential.discovered_models),
            )
            .order_by(ProviderCredential.id.asc())
        )
        creds = result.scalars().all()
        return [cls._build_credential_read(c) for c in creds]

    @classmethod
    async def delete_credential(cls, db: AsyncSession, credential_id: int) -> bool:
        cred = await cls.get_credential(db, credential_id)
        if not cred:
            return False
        await cls.close_module_profile(cred.provider, credential_id)
        circuit_breaker.reset(credential_id)
        await db.delete(cred)
        await db.commit()
        await circuit_breaker.flush()
        return True

    @classmethod
    async def get_subscription_limits(cls, db: AsyncSession, credential_id: int, refresh: bool = False):
        import asyncio
        from app.modules.base import SubscriptionLimits
        cred = await cls.get_credential(db, credential_id)
        if cred is None:
            return None
        provider = cred.provider
        result = SubscriptionLimits(status="unsupported")
        if provider.adapter_type.strip().lower() == "custom_module":
            try:
                async with asyncio.timeout(30):
                    result = SubscriptionLimits.model_validate(await get_adapter(provider.adapter_type).get_subscription_limits(
                        api_key=decrypt_secret(cred.encrypted_api_key),
                        configuration=cls.module_runtime_configuration(provider, cred),
                        proxy_url=ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None,
                        timeout=15.0,
                        refresh=refresh,
                        passive_only=not refresh,
                    ))
            except RouterException as exc:
                # Provider auth failure must not expire the administrator's session.
                result = SubscriptionLimits(status="unavailable", message=f"Subscription limits unavailable ({exc.category.value}, HTTP {exc.status_code or 502})")
            except TimeoutError:
                result = SubscriptionLimits(status="unavailable", message="Subscription limits request timed out")
            except Exception:
                # Never forward upstream bodies, credentials or proxy URLs to the UI.
                result = SubscriptionLimits(status="unavailable", message="Could not read subscription limits")
        if not result.checked_at:
            result.checked_at = datetime.now(timezone.utc).isoformat()
        return result

    @classmethod
    async def reset_subscription_limits(cls, db: AsyncSession, credential_id: int, redeem_request_id: str):
        import asyncio
        from fastapi import HTTPException
        from app.modules.base import SubscriptionResetResult
        cred = await cls.get_credential(db, credential_id)
        if cred is None:
            return None
        provider = cred.provider
        if provider.adapter_type.strip().lower() != "custom_module" or (provider.configuration or {}).get("module_id") != "codex_cli":
            raise HTTPException(400, "Subscription reset is supported only for Codex CLI")
        if not cred.enabled or not provider.enabled:
            raise HTTPException(400, "Enable the Codex credential and provider before resetting")
        try:
            async with asyncio.timeout(30):
                result = SubscriptionResetResult.model_validate(await get_adapter(provider.adapter_type).reset_subscription_limits(
                    api_key=decrypt_secret(cred.encrypted_api_key),
                    configuration=cls.module_runtime_configuration(provider, cred),
                    redeem_request_id=redeem_request_id,
                    proxy_url=ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None,
                ))
        except RouterException as exc:
            # Never turn native OAuth errors into an administrator logout or expose bodies.
            code = exc.status_code if exc.status_code and 400 <= exc.status_code < 600 else 502
            if code in (401, 403):
                code = 502
            raise HTTPException(code, "Codex reset was not confirmed. Retry the same attempt; do not create another reset request.") from None
        except Exception:
            # A timeout/invalid reply is ambiguous: preserve the same redemption ID on retry.
            raise HTTPException(502, "Codex reset result is unknown. Refresh usage and retry the same attempt if needed.") from None
        if result.code == "reset":
            await cls.reset_circuit_breaker(db, credential_id)
        return result

    @classmethod
    async def test_credential(cls, db: AsyncSession, credential_id: int) -> CredentialTestResult:
        cred = await cls.get_credential(db, credential_id)
        if not cred:
            return CredentialTestResult(success=False, latency_ms=0, message="Credential not found")

        provider = cred.provider
        api_key = decrypt_secret(cred.encrypted_api_key)
        proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None

        adapter = get_adapter(provider.adapter_type)
        t0 = time.perf_counter()

        now = datetime.now(timezone.utc)
        cred.last_checked_at = now

        try:
            success, msg, models_count = await adapter.validate_credentials(
                base_url=provider.base_url,
                api_key=api_key,
                extra_headers=provider.extra_headers,
                configuration=CredentialService.module_runtime_configuration(provider, cred),
                proxy_url=proxy_url,
                timeout=15.0,
            )
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)

            if success:
                # A profile check proves authorization, not generation capacity.
                circuit_breaker.clear_auth(credential_id)
                cred.last_success_at = now
                cb = circuit_breaker.get_status(credential_id)
                cred.status = cb["status"]
                cred.cooldown_until = cb["cooldown_until"]
                cred.last_error = cb.get("last_error") if cb.get("cooldown_until") else None
                cred.consecutive_failures = 0 if cb["status"] in (CredentialStatus.HEALTHY, CredentialStatus.DEGRADED) else cred.consecutive_failures
                await db.commit()
                await circuit_breaker.flush()
                return CredentialTestResult(
                    success=True,
                    latency_ms=latency_ms,
                    message=msg,
                    models_found=models_count,
                )
            else:
                # A tuple False must go through the breaker too, otherwise the DB shows INVALID while
                # availability_summary reads HEALTHY from memory. Non-auth failures never mark INVALID.
                normalized = normalize_upstream_error(exception=None, response_body=msg)
                lowered = msg.lower()
                is_rate_limit = "429" in msg or normalized.category == ErrorCategory.RATE_LIMIT
                category = ErrorCategory.RATE_LIMIT if is_rate_limit else ErrorCategory.AUTH_ERROR
                delay = normalized.retry_after if is_rate_limit else None
                quota_scope = "credential" if is_rate_limit else None
                circuit_breaker.record_failure(credential_id, category, delay, msg, quota_scope=quota_scope)
                cb = circuit_breaker.get_status(credential_id)
                cred.status = cb["status"]
                cred.cooldown_until = cb["cooldown_until"]
                cred.consecutive_failures = cb["consecutive_failures"]
                cred.last_error = msg
                await db.commit()
                await circuit_breaker.flush()
                return CredentialTestResult(
                    success=False,
                    latency_ms=latency_ms,
                    message=msg,
                    models_found=0,
                    error_category=category.value,
                )
        except RouterException as re:
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            cred.last_error = re.message
            quota = {key: getattr(re, key) for key in ('quota_scope', 'quota_project', 'quota_limits')
                     if getattr(re, key, None) is not None}
            circuit_breaker.record_failure(credential_id, re.category, re.retry_after, re.message, **quota)
            cb = circuit_breaker.get_status(credential_id)
            cred.status = cb["status"]
            cred.cooldown_until = cb["cooldown_until"]
            cred.consecutive_failures = cb["consecutive_failures"]
            await db.commit()
            await circuit_breaker.flush()
            return CredentialTestResult(
                success=False,
                latency_ms=latency_ms,
                message=re.message,
                models_found=0,
                error_category=re.category.value,
            )
        except Exception as e:
            latency_ms = round((time.perf_counter() - t0) * 1000, 2)
            circuit_breaker.record_failure(credential_id, ErrorCategory.NETWORK_ERROR, error_message=str(e))
            cb = circuit_breaker.get_status(credential_id)
            cred.status = cb["status"]
            cred.last_error = str(e)
            cred.consecutive_failures = cb["consecutive_failures"]
            await db.commit()
            await circuit_breaker.flush()
            return CredentialTestResult(
                success=False,
                latency_ms=latency_ms,
                message=str(e),
                models_found=0,
                error_category=ErrorCategory.NETWORK_ERROR.value,
            )

    @classmethod
    async def reset_circuit_breaker(cls, db: AsyncSession, credential_id: int):
        circuit_breaker.reset(credential_id)
        cred = await cls.get_credential(db, credential_id)
        if cred:
            cred.status = CredentialStatus.DISABLED if not cred.enabled else CredentialStatus.HEALTHY
            cred.consecutive_failures = 0
            cred.last_error = None
            cred.cooldown_until = None
            await db.commit()
        await circuit_breaker.flush()

    @classmethod
    async def set_model_preferences(cls, db: AsyncSession, credential_id: int, model_ids: List[int]):
        cred = await cls.get_credential(db, credential_id)
        if not cred:
            raise ValueError("Credential not found")
        models = (await db.scalars(select(DiscoveredModel).where(
            DiscoveredModel.id.in_(model_ids), DiscoveredModel.provider_id == cred.provider_id))).all()
        if len(set(model_ids)) != len(model_ids) or len(models) != len(model_ids):
            raise ValueError("Model preferences must belong to this provider and contain no duplicates")
        from app.modules.profile_loader import mark_profile_db_owned
        mark_profile_db_owned(cred)
        await db.execute(delete(CredentialModelPreference).where(CredentialModelPreference.credential_id == credential_id))
        for order, mid in enumerate(model_ids):
            pref = CredentialModelPreference(
                credential_id=credential_id,
                model_id=mid,
                priority_order=order,
            )
            db.add(pref)
        await db.commit()

    @classmethod
    async def update_credential_notes(cls, db: AsyncSession, credential_id: int, notes: Optional[str]) -> Optional[str]:
        cred = await cls.get_credential(db, credential_id)
        if not cred:
            return None
        clean_notes = notes.strip() if notes and isinstance(notes, str) and notes.strip() else None
        from app.modules.profile_loader import mark_profile_db_owned
        mark_profile_db_owned(cred)
        cred.notes = clean_notes
        await db.commit()
        await db.refresh(cred)
        return cred.notes
