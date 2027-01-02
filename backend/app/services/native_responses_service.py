"""Native /v1/responses execution: real Responses wire upstream, policies/quota/log preserved."""
import json
import time
from contextlib import aclosing
from typing import Optional

from fastapi import HTTPException

from app.compression.tokenizer import count_messages_tokens
from app.core.crypto import decrypt_secret
from app.core.database import AsyncSessionLocal, _safe_close_session, finish_db_cleanup
from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error
from app.modules.responses import messages_to_input
from app.routing.engine import RoutingEngine
from app.models.entities import RouterApiKey
from app.schemas.chat import ResponsesRequest
from app.security.registry import GuardrailRegistry, may_bypass_guardrails, parse_disabled_guardrails
from app.security.base import GuardrailContext
from app.security.credential_masker import CredentialMaskerGuardrail
from app.services.api_key_service import ApiKeyService
from app.services.credential_service import CredentialService
from app.services.log_service import LogService, request_telemetry, _active_dispatch
from app.services.proxy_service import ProxyService
from app.core.circuit_breaker import circuit_breaker


async def _post_call_response(response: dict, req_headers: dict, db, router_key, model_id: str) -> dict:
    session = db if db is not None else AsyncSessionLocal()
    try:
        result = await GuardrailRegistry.run_post_call_hooks(
            content=response, headers=req_headers, model_id=model_id, db=session, router_key=router_key)
        if result.block:
            raise HTTPException(status_code=503, detail="Response blocked by safety policy")
        return result.modified_content if result.modified_content is not None else response
    finally:
        if db is None:
            await _safe_close_session(session)


def _is_native_pair(provider, model_obj) -> bool:
    return (
        getattr(provider, "adapter_type", None) == "custom_module"
        and (provider.configuration or {}).get("module_id") == "codex_cli"
        and (model_obj.capabilities or {}).get("responses_native") is not False
    )


class NativeResponsesService:
    @classmethod
    async def try_execute(cls, db, payload: ResponsesRequest, request, router_key: Optional[RouterApiKey],
                          request_id: str, req_headers: dict):
        """Return None to fall back to the Chat bridge when no native route is confirmed."""
        if model_str_is_composite(payload.model):
            return None
        try:
            chat_view = payload.to_chat_request().model_copy(update={"metadata": payload.metadata, "user": payload.user})
        except (ValueError, KeyError) as exc:
            return 400, {"error": {"message": str(exc), "type": "invalid_request_error", "request_id": request_id}}
        items = payload.input if isinstance(payload.input, list) else [
            {"type": "message", "role": "user", "content": payload.input}]
        model_str = payload.model.strip()
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, model_str)

        own_session = db is None
        session = db or AsyncSessionLocal()
        try:
            pairs = await RoutingEngine._get_candidate_credentials_for_model(
                session, model_str, explain_unavailable=True, router_key=router_key, request=chat_view)
            # The resolver already applied access and capability filters for each model.
            chosen = next(((c, m) for c, m in pairs if _is_native_pair(c.provider, m)), None)
            if chosen is None:
                return None
            cred, model_obj = chosen
            provider = cred.provider

            guard = await GuardrailRegistry.run_pre_call_hooks(
                payload=chat_view, headers=req_headers, model_id=model_str, db=session, router_key=router_key)
            if guard.block:
                return 400, {"error": {"message": guard.block_reason or "Blocked by safety policy",
                                       "type": "guardrail_violation", "request_id": request_id}}
            from app.adapters.module_adapter import CustomModuleAdapter
            adapter = CustomModuleAdapter()

            native_body = payload.model_dump(
                exclude_none=True,
                exclude={"store", "background", "previous_response_id", "conversation"})
            native_items = items
            if guard.modified_payload is not None and guard.modified_payload != chat_view:
                if guard.modified_payload.messages != chat_view.messages:
                    # Preserve native item IDs unless a safety hook rewrites the input.
                    native_items = messages_to_input(guard.modified_payload.messages)
                    native_body.pop("instructions", None)  # already in the checked messages
                chat_view = guard.modified_payload
                for field in ("temperature", "top_p", "reasoning", "parallel_tool_calls", "prompt_cache_key", "metadata", "user"):
                    if field in native_body:
                        native_body[field] = getattr(chat_view, field)
                if native_body.get("tools") is not None and chat_view.tools is not None:
                    native_body["tools"] = [
                        {"type": "function", **tool["function"]}
                        if index < len(native_body["tools"]) and native_body["tools"][index].get("type") == "function"
                        and "function" not in native_body["tools"][index] and "function" in tool
                        else tool for index, tool in enumerate(chat_view.tools)
                    ]
                if native_body.get("tool_choice") is not None:
                    choice = chat_view.tool_choice
                    if isinstance(choice, dict) and isinstance(native_body["tool_choice"], dict) and "name" in native_body["tool_choice"]:
                        choice = {"type": "function", **choice["function"]}
                    native_body["tool_choice"] = choice
            native_body["input"] = native_items
            # Check fields that have no equivalent in the chat view as well.
            cfg = await GuardrailRegistry.get_security_config(session)
            if cfg.get("credential_masking_enabled", False) and cfg.get("mask_inbound", True):
                trusted = may_bypass_guardrails(router_key)
                context = GuardrailContext(model_id=model_str, request_headers=req_headers,
                    disabled_guardrails=parse_disabled_guardrails(req_headers, payload.metadata) if trusted else [],
                    trusted_bypass=trusted, router_key_id=getattr(router_key, "id", None))
                masker = CredentialMaskerGuardrail(enabled=True, mask_inbound=True,
                    custom_patterns=cfg.get("custom_credential_patterns", []))
                masked = await masker.pre_call(native_body, context)
                if masked.modified_payload is not None:
                    native_body = masked.modified_payload
            native_body["model"] = model_obj.provider_model_id
            native_body["store"] = False
            native_body["stream"] = True

            output = chat_view.get_effective_max_tokens()
            if output is not None and output < 1:
                raise HTTPException(400, "max_output_tokens must be positive")
            output = await ApiKeyService.reserve_inference(session, router_key, request, model_obj.canonical_slug,
                                                         count_messages_tokens(chat_view.messages), output)
            if output is not None and chat_view.get_effective_max_tokens() is None:
                chat_view = chat_view.model_copy(update={"max_tokens": output})

            api_key = decrypt_secret(cred.encrypted_api_key)
            proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
            configuration = CredentialService.module_runtime_configuration(provider, cred, router_key)
            details = request_telemetry.get()
            if details is not None:
                details["requested_parameters"] = LogService.request_parameters(chat_view)
            mask_stream = cfg.get("credential_masking_enabled", False) and cfg.get("mask_outbound", True)
            slot, effective, ticket = await RoutingEngine._reserve_dispatch(cred, provider, model_obj, chat_view)
            if effective.get_effective_max_tokens() is not None:
                native_body["max_output_tokens"] = effective.get_effective_max_tokens()
            source = adapter.responses_native(
                api_key=api_key, model_id=model_obj.provider_model_id, payload=native_body,
                extra_headers=provider.extra_headers or {}, configuration=configuration,
                proxy_url=proxy_url, timeout=120.0)
            events = cls._events(source, slot, ticket, db, model_str, model_obj, provider, cred,
                                 request_id, req_headers, router_key, request, effective, payload.stream, mask_stream)
            if payload.stream:
                return "stream", await anext(events), events
            async with aclosing(events):
                return await anext(events)
        finally:
            if own_session:
                await _safe_close_session(session)

    @staticmethod
    async def _events(source, slot, ticket, session, model_str, model_obj, provider, cred,
                      request_id, req_headers, router_key, request, effective, stream, mask_stream):
        # Collecting JSON and forwarding SSE share a single dispatch and a single settlement.
        t0 = time.perf_counter()
        dispatch = None
        usage = error = terminal = None
        status, code = "CANCELLED", 499
        started = False
        sequence = 0
        buffered_size = 0
        text_deltas = []

        def frame(event):
            nonlocal sequence
            event = {**event, "sequence_number": sequence}
            sequence += 1
            return f"event: {event['type']}\ndata: {json.dumps(event)}\n\n"

        async def settle():
            if ticket is not None:
                await ticket.finish(usage, success=status == "SUCCESS", dispatched=started)
            if status == "SUCCESS":
                circuit_breaker.record_success(cred.id, model_obj.provider_model_id)
                await circuit_breaker.flush()
            elif error is not None and started and not isinstance(error, HTTPException):
                await RoutingEngine._persist_dispatch_failure(cred, model_obj, error)
            latency = (time.perf_counter() - t0) * 1000
            LogService.finish_dispatch(dispatch, status, latency, error)
            await LogService.record_request_log(
                db=session, request_id=request_id, requested_model=model_str, mode="DIRECT", status=status,
                status_code=code, latency_ms=latency, router_key_id=router_key.id if router_key else None,
                resolved_provider_id=provider.id, resolved_credential_id=cred.id, upstream_model=model_obj.provider_model_id,
                error_category=error.category.value if isinstance(error, RouterException) else None)

        try:
            dispatch = LogService.start_dispatch(provider, model_obj, effective, stream=stream, credential=cred)
            async with aclosing(source):
                while True:
                    token = _active_dispatch.set(dispatch)
                    try:
                        event = await anext(source, None)
                    finally:
                        _active_dispatch.reset(token)
                        started = started or bool(dispatch and dispatch["stream_events"]["sent"])
                    if event is None:
                        raise normalize_upstream_error(status_code=502, response_body="Responses stream ended before terminal event")
                    started = True
                    LogService.mark_dispatch(dispatch, "first_chunk")
                    kind = event.get("type")
                    if kind == "response.output_text.delta":
                        LogService.mark_dispatch(dispatch, "content", "text")
                        text_deltas.append(event.get("delta") or "")
                    elif kind in ("response.reasoning_text.delta", "response.reasoning_summary_text.delta"):
                        LogService.mark_dispatch(dispatch, "content", "reasoning")
                    elif kind == "response.function_call_arguments.delta" or (
                            kind == "response.output_item.added" and (event.get("item") or {}).get("type") == "function_call"):
                        LogService.mark_dispatch(dispatch, "content", "tool")
                    if kind in ("response.completed", "response.incomplete", "response.failed", "error"):
                        LogService.mark_dispatch(dispatch, "terminal")
                        response = dict(event.get("response") or {})
                        usage = response.get("usage")
                        LogService.dispatch_usage(dispatch, usage)
                        if kind in ("response.failed", "error"):
                            raise _stream_error(event)
                        text = response.get("output_text") or "".join(
                            p.get("text", "") for item in response.get("output") or [] if item.get("type") == "message"
                            for p in item.get("content") or [] if isinstance(p, dict))
                        response["output_text"] = text or "".join(text_deltas)
                        original = json.dumps(response, sort_keys=True)
                        safe = await _post_call_response(response, req_headers, session, router_key, model_str)
                        terminal = {**event, "response": safe}
                        if mask_stream or json.dumps(safe, sort_keys=True) != original:
                            terminal = {"type": kind, "response": safe}
                        break
                    # shortcut: hold up to 8 MiB until post-call checks, upgrade to incremental checks when available.
                    if stream and mask_stream:
                        buffered_size += len(json.dumps(event).encode())
                        if buffered_size > 8 * 1024 * 1024:
                            raise HTTPException(503, "Response too large for safety check")
                    elif stream:
                        yield frame(event)
            status, code = "SUCCESS", 200
        except Exception as exc:
            error = exc if isinstance(exc, (RouterException, HTTPException)) else normalize_upstream_error(exception=exc)
            started = started or getattr(error, "upstream_status", None) is not None
            if mask_stream and isinstance(error, RouterException):
                # Error bodies can echo untrusted input outside the normal post-call hook.
                error.message = "Upstream Responses request failed"
            status, code = "FAILED", error.status_code or 502
            if not stream or (not sequence and (not dispatch or not dispatch["stream_events"]["started"])):
                raise error
            terminal = {"type": "response.failed", "response": {"id": request_id, "status": "failed",
                        "error": {"type": "upstream_error", "message": getattr(error, "message", "Response blocked")}}}
        finally:
            actual = None
            if isinstance(usage, dict):
                counts = (usage.get("input_tokens"), usage.get("output_tokens"))
                if all(type(n) is int and n >= 0 for n in counts):
                    actual = request.state.key_actual_tokens = sum(counts)
            slot.finish(actual if started else 0)
            await finish_db_cleanup(settle())
        # Persist usage before exposing the terminal event: clients can close here.
        if stream:
            yield frame(terminal)
        else:
            yield terminal["response"]


def model_str_is_composite(model: str) -> bool:
    return model.startswith(("route/", "fusion/", "judge/", "prompt/", "smart/"))


def _stream_error(event):
    err = event.get("error") or (event.get("response") or {}).get("error") or {}
    return normalize_upstream_error(
        status_code=err.get("code") if isinstance(err.get("code"), int) else 502,
        response_body={"error": err})
