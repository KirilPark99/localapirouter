"""Read-only route preview: reuses engine eligibility checks without mutating any runtime state."""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.admission import admission
from app.core.circuit_breaker import circuit_breaker
from app.models.entities import DiscoveredModel, Provider, ProviderCredential, RouterApiKey
from app.routing.engine import RoutingEngine
from app.services.routing_service import RoutingService


class RoutePreviewService:
    @staticmethod
    def _limits_snapshot(cred) -> dict:
        """Read-only current load and local limits (never reserved)."""
        try:
            active, rpm_used = admission.load("credential", cred.id)
        except Exception:
            active, rpm_used = 0, 0
        out = {"active": active, "requests_last_minute": rpm_used}
        if cred.max_concurrency is not None:
            out["concurrency"] = f"{active}/{cred.max_concurrency}"
        if cred.rpm_limit is not None:
            out["rpm"] = f"{rpm_used}/{cred.rpm_limit}"
        if cred.tpm_limit is not None:
            out["tpm_limit"] = cred.tpm_limit
        return out

    @classmethod
    async def _credential_entry(cls, db, cred, model_obj, order: int, router_key=None, requested_model=None) -> dict:
        from app.services.quota_service import QuotaService, normalize_profile
        from app.services.log_service import LogService
        cred_id = cred.id
        prov = cred.provider if cred.provider is not None else await db.get(Provider, cred.provider_id)
        provider_name = getattr(prov, "name", None)
        reason = scope = None
        retry_after = None

        if not reason and not model_obj.enabled:
            reason, scope = "model_disabled", "model"
        if not reason and not model_obj.available:
            reason, scope = "model_unavailable", "model"
        if not reason and not cred.enabled:
            reason, scope = "profile_disabled", "credential"
        if not reason and not prov.enabled:
            reason, scope = "provider_disabled", "provider"
        if not reason:
            perr = circuit_breaker.proxy_error(getattr(cred, "proxy_id", None), cred_id, model_obj.provider_id)
            if perr is not None:
                reason, scope, retry_after = (perr.reason or "PROXY_ERROR"), "proxy", perr.retry_after
        if not reason:
            err = circuit_breaker.availability_error(cred_id, model_obj.provider_model_id)
            if err is not None:
                reason, scope = err.reason or "UNAVAILABLE", (err.scope or "credential")
                retry_after = err.retry_after
        if not reason:
            # Read-only RPM/concurrency local limits check (inspect admission load directly).
            active, rpm_used = admission.load("credential", cred_id)
            if cred.max_concurrency is not None and active >= cred.max_concurrency:
                reason, scope = f"local_concurrency_limit ({active}/{cred.max_concurrency})", "local"
            elif cred.rpm_limit is not None and rpm_used >= cred.rpm_limit:
                reason, scope, retry_after = f"local_rpm_limit ({rpm_used}/{cred.rpm_limit})", "local", 60

        quota_state = None
        for owner in (cred, router_key):
            if owner is None or not owner.quota_rules:
                continue
            usage = await QuotaService.usage(db, owner)
            if owner is cred:
                quota_state = [{"rule_id": u["rule_id"], "scope": u["scope"], "active": u["active"],
                                "remaining": u["remaining"]} for u in usage]
            for configured, rule in zip(owner.quota_rules, usage):
                matches = (rule["scope"] == "key" or
                           rule["scope"] == "model" and (rule["model"] == model_obj.canonical_slug or
                               owner is router_key and rule["model"] == normalize_profile(requested_model)) or
                           owner is router_key and rule["scope"] == "profile" and rule["model"] == normalize_profile(requested_model))
                if reason or not configured["enabled"] or not matches:
                    continue
                if not rule["active"]:
                    reason, scope = "quota_interval_inactive", rule["scope"]
                elif (rule["remaining"]["requests"] == 0 or rule["remaining"]["tokens"] == 0 or
                      rule["remaining"]["usd"] == 0 and any(
                          price is None or price > 0 for price in LogService.price_snapshot(model_obj).values())):
                    reason, scope = "quota_exhausted", rule["scope"]
                    retry_after = max(0, (datetime.fromisoformat(rule["end"]) - datetime.now(timezone.utc)).total_seconds())

        return {
            "order": order,
            "credential_id": cred_id,
            "credential_name": cred.name,
            "provider": provider_name,
            "provider_id": model_obj.provider_id,
            "model": model_obj.provider_model_id,
            "actual_model": model_obj.provider_model_id,
            "priority": cred.priority,
            "available": reason is None,
            "reason": reason,
            "scope": scope if reason else None,
            "retry_after": round(retry_after, 2) if retry_after is not None else None,
            "quota_rules": quota_state,
            "load": cls._limits_snapshot(cred),
        }

    @classmethod
    async def preview(cls, db: AsyncSession, model: str, endpoint: str = "/chat/completions",
                      stream: bool = False, router_key_id=None, tools: bool = False, vision: bool = False,
                      reasoning: bool = False) -> dict:
        model = (model or "").strip()
        if not model:
            raise ValueError("model is required")
        router_key = None
        if router_key_id is not None:
            router_key = await db.get(RouterApiKey, int(router_key_id))
            if router_key is None:
                raise ValueError("Router API key not found")

        from app.schemas.chat import ChatCompletionRequest, ChatMessage
        synth_tools = [{"type": "function", "function": {"name": "preview", "parameters": {"type": "object"}}}] if tools else None
        msg_content = ([{"type": "text", "text": "preview"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,"}}]
                       if vision else "preview")
        req = ChatCompletionRequest(model=model, messages=[ChatMessage(role="user", content=msg_content)],
                                    stream=bool(stream), tools=synth_tools)
        if reasoning:
            req.reasoning_effort = "high"

        candidates: list[dict] = []
        notes: list[str] = []

        key_allowed = True
        key_denied_reason = None
        if router_key is not None:
            try:
                RoutingEngine._check_permissions(router_key, model)
            except Exception as exc:
                key_allowed = False
                key_denied_reason = getattr(exc, "message", "key not allowed")

        async def append_pool(provider: Provider, model_obj: DiscoveredModel, credential_id=None, group_name=None):
            from app.services.model_discovery_service import ModelDiscoveryService
            q = select(ProviderCredential).where(ProviderCredential.provider_id == provider.id)
            if credential_id is not None:
                q = q.where(ProviderCredential.id == credential_id)
            if group_name is not None:
                q = q.where(ProviderCredential.group_name == group_name)
            all_creds = sorted((await db.scalars(q)).all(), key=lambda c: (c.priority, c.id))
            allowed_creds = await ModelDiscoveryService.filter_model_profiles(db, model_obj, all_creds, request=req)
            endpoints = model_obj.supported_endpoints or ["/chat/completions"]
            for cred in allowed_creds:
                if endpoint not in endpoints:
                    candidates.append({"order": len(candidates), "credential_id": cred.id, "credential_name": cred.name,
                                       "provider": provider.name, "provider_id": provider.id, "model": model_obj.provider_model_id,
                                       "actual_model": model_obj.provider_model_id, "available": False,
                                       "reason": "endpoint_unsupported", "scope": "endpoint"})
                    continue
                candidates.append(await cls._credential_entry(db, cred, model_obj, len(candidates), router_key, model))

        async def expand(name: str, visited: tuple, depth: int):
            if depth > 8 or len(candidates) > 500:
                return
            if name.startswith("route/"):
                if name in visited:
                    notes.append(f"Alias/nesting cycle at {name}; skipped")
                    return
                slug = name.split("/", 1)[1]
                profile = await RoutingService.get_profile_by_slug(db, slug)
                if profile is None or not profile.enabled:
                    notes.append(f"Routing profile {name} not found or disabled")
                    return
                raw_cands = [c for c in profile.candidates if c.is_active]
                if not raw_cands:
                    notes.append(f"Routing profile {name} has no active candidates")
                    return
                strategy = getattr(profile, "strategy", None) or "priority"
                ordered = sorted(raw_cands, key=lambda c: (c.priority_order, c.id))
                if strategy not in ("priority", "adaptive"):
                    notes.append(f"Strategy '{strategy}': showing candidates in configured priority order without advancing rotation")
                for cand in ordered:
                    if cand.candidate_type == "profile" or cand.target_profile_id is not None:
                        target = getattr(cand, "target_profile", None)
                        tslug = getattr(target, "slug", None)
                        if tslug:
                            tname = tslug if tslug.startswith("route/") else f"route/{tslug}"
                            await expand(tname, visited + (name,), depth + 1)
                        else:
                            notes.append(f"Nested profile id {cand.target_profile_id} unavailable or disabled")
                        continue
                    model_obj = getattr(cand, "model", None)
                    provider = getattr(cand, "provider", None)
                    if model_obj is None or provider is None:
                        continue
                    model_obj = await db.get(DiscoveredModel, model_obj.id)
                    provider = await db.get(Provider, provider.id)
                    if model_obj is None or provider is None:
                        continue
                    await append_pool(provider, model_obj, credential_id=cand.credential_id, group_name=cand.credential_group)
                return

            if name.startswith(("fusion/", "judge/", "smart/")):
                notes.append(f"{name}: composite target — preview shows model pool conditions; runtime winner is not invented")
                target_name = name.split("/", 1)[1]
            else:
                target_name = name
            try:
                pairs = await RoutingEngine._get_candidate_credentials_for_model(
                    db, target_name, explain_unavailable=True, request=req, router_key=router_key, preview=True)
            except Exception as exc:
                msg = getattr(exc, "message", None) or str(exc)
                notes.append(f"No candidates: {msg}" if msg else "No candidates")
                return
            for cred, model_obj in pairs:
                prov = model_obj.provider or await db.get(Provider, model_obj.provider_id)
                await append_pool(prov, model_obj, credential_id=cred.id)

        if key_allowed:
            await expand(model, (), 0)

        avail_count = sum(1 for c in candidates if c.get("available"))
        return {
            "model": model, "endpoint": endpoint, "stream": stream, "tools": tools, "vision": vision, "reasoning": reasoning,
            "snapshot_at": datetime.now(timezone.utc).isoformat(),
            "candidates": candidates, "notes": notes,
            "summary": {"total": len(candidates), "available": avail_count},
            "note": ("Snapshot of current eligibility; request-specific quota reservations, pool rotation and live load may change selection."
                     if candidates else "No candidates found (unknown model, disabled profile or access restriction)."),
            "key_allowed": key_allowed, "key_denied_reason": key_denied_reason,
        }
