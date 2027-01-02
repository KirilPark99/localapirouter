"""Explicit, admin-triggered capability probes for one profile-model pair."""
import json
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession

from app.adapters.factory import get_adapter
from app.core.circuit_breaker import circuit_breaker
from app.core.crypto import decrypt_secret
from app.core.errors import ErrorCategory, RouterException
from app.models.entities import CredentialModelAccess, DiscoveredModel, ProviderCredential
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest, ChatMessage, ToolCall
from app.services.credential_service import CredentialService
from app.services.proxy_service import ProxyService

CHECKS = ("text", "streaming", "tools", "tool_continuation", "parallel_tools",
          "json_schema", "reasoning", "vision", "responses")
TRANSIENT = (ErrorCategory.RATE_LIMIT, ErrorCategory.TIMEOUT, ErrorCategory.NETWORK_ERROR,
             ErrorCategory.UPSTREAM_5XX, ErrorCategory.AUTH_ERROR)
_PNG_1PX = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ"
            "AAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
_REQUEST_COST = {
    "text": 1, "streaming": 1, "tools": 1, "tool_continuation": 2, "parallel_tools": 2,
    "json_schema": 1, "reasoning": 1, "vision": 1, "responses": 0,
}


def _implementation(provider, check: str) -> str:
    module_id = (provider.configuration or {}).get("module_id")
    if check == "responses":
        return "native" if module_id == "codex_cli" else "emulation"
    if provider.adapter_type in ("anthropic", "gemini", "google", "openai", "generic_openai", "openrouter"):
        return "native"
    return "native" if module_id in ("codex_cli", "grok_builder_cli", "agy_cli") else "emulation"


def _adapter_version(provider) -> str | None:
    module_id = (provider.configuration or {}).get("module_id")
    if module_id:
        manifest = Path(__file__).resolve().parents[2] / "modules" / module_id / "manifest.json"
        try:
            return json.loads(manifest.read_text()).get("version")
        except Exception:
            return None
    return "http"


def _declared(model, check: str):
    caps = model.capabilities or {}
    if check == "text":
        return caps.get("chat", True)
    return caps.get(check if check != "tool_continuation" else "tools")


class ModelProbeService:
    @staticmethod
    def _request(model_id: str, **extra) -> ChatCompletionRequest:
        fields = {"model": model_id, "messages": [ChatMessage(role="user", content="Capability probe. Answer briefly.")]}
        fields.update(extra)
        return ChatCompletionRequest(**fields)

    @staticmethod
    async def get_matrix(db: AsyncSession, model_id: int) -> dict | None:
        model = await db.get(DiscoveredModel, model_id)
        if model is None:
            return None
        rows = (await db.scalars(select(CredentialModelAccess).where(
            CredentialModelAccess.model_id == model_id))).all()
        by_cred = {r.credential_id: r for r in rows}
        q = select(ProviderCredential).where(ProviderCredential.enabled == True)  # noqa: E712
        q = q.where(ProviderCredential.provider_id == model.provider_id)
        creds = list((await db.scalars(q)).all())
        matrix = []
        for cred in creds:
            row = by_cred.get(cred.id)
            matrix.append({
                "credential_id": cred.id, "credential_name": cred.name, "enabled": cred.enabled,
                "allowed": row.allowed if row is not None else None,
                "source": row.source if row is not None else None,
                "access_checked_at": row.checked_at.isoformat() if row is not None and row.checked_at else None,
                "probes": (row.probes or {}) if row is not None else {},
            })
        return {"model_id": model_id, "matrix": matrix}

    @classmethod
    async def probe(cls, db: AsyncSession, model_id: int, credential_id: int,
                    checks: list[str], timeout: float = 30.0) -> dict:
        checks = list(dict.fromkeys(c for c in checks if c in CHECKS))
        if not checks:
            raise ValueError("No supported checks selected")
        model = await db.get(DiscoveredModel, model_id)
        cred = await db.get(ProviderCredential, credential_id, options=(
            selectinload(ProviderCredential.provider), selectinload(ProviderCredential.proxy)), populate_existing=True)
        if model is None or cred is None or model.provider_id != cred.provider_id:
            raise ValueError("Model and credential must belong to the same provider")
        if not cred.enabled or not model.enabled or not cred.provider.enabled:
            raise ValueError("Model and credential must be enabled")
        provider = cred.provider
        adapter = get_adapter(provider.adapter_type)
        kwargs = dict(
            base_url=provider.base_url,
            api_key=decrypt_secret(cred.encrypted_api_key),
            model_id=model.provider_model_id,
            extra_headers=provider.extra_headers,
            configuration=CredentialService.module_runtime_configuration(provider, cred),
            proxy_url=ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None,
        )
        now = lambda: datetime.now(timezone.utc).isoformat()
        results = {}
        for check in checks:
            entry = {
                "status": "indeterminate", "implementation": _implementation(provider, check),
                "adapter_version": _adapter_version(provider), "checked_at": now(),
                "declared": _declared(model, check),
                "protocol": "/responses" if check == "responses" else "/chat/completions",
            }
            if circuit_breaker.availability_error(credential_id, model.provider_model_id) is not None:
                entry["reason"] = "profile_cooldown"
                results[check] = entry
                continue
            try:
                endpoints = model.supported_endpoints or ["/chat/completions"]
                if check == "responses":
                    # This check is local (zero billable calls), not a successful generation.
                    from app.services.native_responses_service import _is_native_pair
                    entry["declared"] = _is_native_pair(provider, model)
                    entry["reason"] = "declared_only" if entry["declared"] else "module_has_no_native_responses"
                    if not entry["declared"]:
                        entry["status"] = "unsupported"
                elif "/chat/completions" not in endpoints:
                    entry.update(status="unsupported", reason="endpoint_not_supported")
                elif check == "text":
                    req = cls._request(model.provider_model_id)
                    response = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    content = (response.choices[0].message.content or "").strip() if response.choices else ""
                    entry["status"] = "confirmed" if content else "indeterminate"
                elif check == "streaming":
                    req = cls._request(model.provider_model_id, stream=True)
                    content_seen = False
                    async for chunk in RoutingEngine._dispatch_stream(
                            adapter, cred, provider, model, request=req, retry_count=0,
                            idle_timeout=timeout, timeout=timeout, **kwargs):
                        if '"content"' in chunk and "delta" in chunk:
                            content_seen = True
                    entry["status"] = "confirmed" if content_seen else "indeterminate"
                elif check == "tools":
                    req = cls._request(model.provider_model_id, tools=[{
                        "type": "function",
                        "function": {"name": "probe_lookup", "description": "Look up a synthetic value",
                                     "parameters": {"type": "object", "properties": {"q": {"type": "string"}},
                                                    "required": ["q"], "additionalProperties": False}},
                    }], tool_choice="required")
                    response = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    calls = response.choices[0].message.tool_calls if response.choices else None
                    if calls:
                        call = calls[0]
                        name = getattr(getattr(call, "function", None), "name", None)
                        args = getattr(getattr(call, "function", None), "arguments", None)
                        try:
                            parsed = json.loads(args) if isinstance(args, str) else None
                        except ValueError:
                            parsed = None
                        entry["status"] = "confirmed" if name == "probe_lookup" and isinstance(parsed, dict) else "unsupported"
                        entry["reason"] = "tool_call_confirmed" if entry["status"] == "confirmed" else "invalid_tool_call"
                    else:
                        entry.update(status="unsupported", reason="text_instead_of_tool_call")
                elif check in ("tool_continuation", "parallel_tools"):
                    parallel = check == "parallel_tools"
                    tools = [{
                        "type": "function",
                        "function": {"name": n, "description": f"Return synthetic value for {n}",
                                     "parameters": {"type": "object", "properties": {"x": {"type": "integer"}},
                                                    "required": ["x"]}},
                    } for n in (("probe_a", "probe_b") if parallel else ("probe_lookup",))]
                    prompt = ("Call probe_a and probe_b with x=1 and x=2. Use both tools."
                              if parallel else "Look up key 'test' using the tool.")
                    req = cls._request(model.provider_model_id, tools=tools,
                                       parallel_tool_calls=True if parallel else None,
                                       messages=[ChatMessage(role="user", content=prompt)])
                    r1 = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    calls = r1.choices[0].message.tool_calls if r1.choices else None
                    if not calls:
                        entry.update(status="unsupported", reason="text_instead_of_tool_call")
                    elif parallel and len(calls) < 2:
                        entry.update(status="indeterminate", reason="model_emitted_fewer_than_two_calls")
                    else:
                        chosen = calls[:2] if parallel else calls[:1]
                        synthetic = {c.id: ('{"value":"B","n":2}' if i == 1 else '{"value":"A","n":1}')
                                     for i, c in enumerate(chosen)}
                        ordered = list(reversed(chosen))
                        history = [
                            *req.messages,
                            ChatMessage(role="assistant", content=r1.choices[0].message.content or "",
                                        tool_calls=[ToolCall(**cls._tool_dict(c)) for c in chosen]),
                            *[ChatMessage(role="tool", tool_call_id=c.id, content=synthetic[c.id]) for c in ordered],
                        ]
                        req2 = cls._request(model.provider_model_id, messages=history, tools=tools)
                        r2 = await RoutingEngine._dispatch_chat(
                            adapter, cred, provider, model, request=req2, retry_count=0, timeout=timeout, **kwargs)
                        ok = bool(r2.choices and ((r2.choices[0].message.content or "").strip()
                                                 or r2.choices[0].message.tool_calls))
                        entry.update(status="confirmed" if ok else "indeterminate",
                                     reason="continuation_by_tool_call_id_ok" if ok else "empty_continuation")
                elif check == "json_schema":
                    req = cls._request(model.provider_model_id, response_format={
                        "type": "json_schema", "json_schema": {
                            "name": "probe", "strict": True,
                            "schema": {"type": "object", "properties": {"ok": {"type": "boolean"}},
                                       "required": ["ok"], "additionalProperties": False}}})
                    response = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    content = response.choices[0].message.content if response.choices else None
                    try:
                        parsed = json.loads(content) if isinstance(content, str) else None
                    except ValueError:
                        parsed = None
                    entry["status"] = "confirmed" if isinstance(parsed, dict) and isinstance(parsed.get("ok"), bool) else "unsupported"
                elif check == "reasoning":
                    req = cls._request(model.provider_model_id, reasoning_effort="low")
                    response = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    message = response.choices[0].message if response.choices else None
                    usage = response.usage
                    details = getattr(usage, "completion_tokens_details", None) if usage else None
                    reasoning_tokens = getattr(details, "reasoning_tokens", None) if details else None
                    if (message and (getattr(message, "reasoning_content", None) or getattr(message, "reasoning", None))
                            or isinstance(reasoning_tokens, int) and reasoning_tokens > 0):
                        entry["status"] = "confirmed"
                    else:
                        entry["status"] = "indeterminate"
                elif check == "vision":
                    req = cls._request(model.provider_model_id, messages=[ChatMessage(
                        role="user", content=[{"type": "text", "text": "Reply with the word ok."},
                                              {"type": "image_url", "image_url": {"url": _PNG_1PX}}])])
                    response = await RoutingEngine._dispatch_chat(
                        adapter, cred, provider, model, request=req, retry_count=0, timeout=timeout, **kwargs)
                    content = (response.choices[0].message.content or "").strip() if response.choices else ""
                    entry["status"] = "confirmed" if content else "indeterminate"
            except RouterException as exc:
                msg = (exc.message or "").lower()
                local_capability_refusal = (exc.category == ErrorCategory.INVALID_REQUEST
                                            and any(w in msg for w in ("image", "vision", "media", "multimodal", "tool", "unsupported", "schema")))
                entry["status"] = "unsupported" if local_capability_refusal else (
                    "indeterminate" if exc.category in TRANSIENT or exc.category == ErrorCategory.RATE_LIMIT else "unsupported")
                entry["reason"] = exc.reason or exc.category.value
            except Exception:
                entry["status"] = "indeterminate"
            results[check] = entry
        row = await db.get(CredentialModelAccess, (credential_id, model_id))
        if row is None:
            row = CredentialModelAccess(credential_id=credential_id, model_id=model_id,
                                        allowed=None, source="probe")
            db.add(row)
        probes = dict(row.probes or {})
        probes.update(results)
        row.probes = probes
        row.checked_at = datetime.now(timezone.utc)
        await db.commit()
        return {"model_id": model_id, "credential_id": credential_id,
                "planned_requests": sum(_REQUEST_COST.get(c, 1) for c in checks), "results": results}

    @staticmethod
    def _tool_dict(call):
        fn = getattr(call, "function", None)
        return {"id": getattr(call, "id", None), "type": "function",
                "function": {"name": getattr(fn, "name", ""), "arguments": getattr(fn, "arguments", "{}") or "{}"}}
