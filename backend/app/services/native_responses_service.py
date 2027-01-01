"""Native /v1/responses execution: real Responses wire upstream, policies/quota/log preserved."""
import asyncio
import json
import time
from contextlib import aclosing
from typing import Optional

from fastapi import HTTPException

from app.core.admission import admission
from app.core.crypto import decrypt_secret
from app.core.database import AsyncSessionLocal, _safe_close_session
from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error
from app.modules.responses import messages_to_input
from app.routing.engine import RoutingEngine
from app.models.entities import RouterApiKey
from app.schemas.chat import ChatCompletionRequest, ChatMessage, FunctionCall, ResponsesRequest, ToolCall
from app.security.registry import GuardrailRegistry
from app.services.api_key_service import ApiKeyService
from app.services.credential_service import CredentialService
from app.services.log_service import LogService, request_log_context
from app.services.proxy_service import ProxyService
from app.services.quota_service import QuotaService


def _messages_from_items(items) -> list[ChatMessage]:
    messages = []
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("Responses input items must be objects")
        kind = item.get("type", "message")
        if kind == "function_call":
            messages.append(ChatMessage(role="assistant", tool_calls=[ToolCall(
                id=item["call_id"],
                function=FunctionCall(name=item["name"], arguments=item.get("arguments", "{}")))]))
        elif kind == "function_call_output":
            out = item.get("output", "")
            messages.append(ChatMessage(role="tool", tool_call_id=item["call_id"],
                                        content=out if isinstance(out, str) else json.dumps(out)))
        elif kind == "message":
            role = item.get("role", "user")
            content = item.get("content")
            if isinstance(content, list):
                content = [
                    {"type": "image_url", "image_url": {"url": p["image_url"]}}
                    if p.get("type") == "input_image" else {"type": "text", "text": p.get("text", "")}
                    for p in content if isinstance(p, dict)
                ]
            messages.append(ChatMessage(role=role, content=content))
        elif kind == "reasoning":
            messages.append(ChatMessage(role="assistant", reasoning_details=[item]))
        else:
            raise ValueError(f"Unsupported input item type for safety policy: {kind}")
    return messages


async def _post_call_text(text: str, req_headers: dict, db, router_key, model_id: str) -> str:
    session = db if db is not None else AsyncSessionLocal()
    try:
        result = await GuardrailRegistry.run_post_call_hooks(
            content=text, headers=req_headers, model_id=model_id, db=session, router_key=router_key)
        if result.block:
            raise HTTPException(status_code=503, detail="Response blocked by safety policy")
        return result.modified_content if result.modified_content is not None else text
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
        if router_key is not None and model_str_is_composite(payload.model):
            return None
        try:
            chat_view = payload.to_chat_request()
        except (ValueError, KeyError) as exc:
            return 400, {"error": {"message": str(exc), "type": "invalid_request_error", "request_id": request_id}}
        items = payload.input if isinstance(payload.input, list) else [
            {"type": "message", "role": "user", "content": payload.input}]
        model_str = payload.model.strip()
        try:
            if router_key is not None:
                RoutingEngine._check_permissions(router_key, model_str)
        except RouterException as exc:
            return exc.status_code, exc.to_openai_dict(request_id=request_id)

        guard = await GuardrailRegistry.run_pre_call_hooks(
            payload=chat_view, headers=req_headers, model_id=model_str, db=db, router_key=router_key)
        if guard.block:
            return 400, {"error": {"message": guard.block_reason or "Blocked by safety policy",
                                   "type": "guardrail_violation", "request_id": request_id}}
        if guard.modified_payload is not None:
            chat_view = guard.modified_payload

        own_session = db is None
        session = db or AsyncSessionLocal()
        try:
            try:
                pairs = await RoutingEngine._get_candidate_credentials_for_model(
                    session, model_str, explain_unavailable=True, router_key=router_key)
            except RouterException as exc:
                return exc.status_code, exc.to_openai_dict(request_id=request_id)
            # Eligibility, model access and protocol: never silently mix non-native profiles.
            from app.services.model_discovery_service import ModelDiscoveryService
            creds = await ModelDiscoveryService.filter_model_profiles(
                session, pairs[0][1], [c for c, _ in pairs], request=chat_view) if pairs else []
            cred_ids = {c.id for c in creds}
            chosen = next(((cred, m) for cred, m in pairs if cred.id in cred_ids and _is_native_pair(cred.provider, m)), None)
            if chosen is None:
                return None
            cred, model_obj = chosen
            provider = cred.provider
            from app.adapters.module_adapter import CustomModuleAdapter
            adapter = CustomModuleAdapter()

            import copy as _copy
            native_body = payload.model_dump(
                exclude_none=True,
                exclude={"store", "background", "previous_response_id", "conversation"})
            native_items = _copy.deepcopy(items)
            if isinstance(guard.modified_payload, ChatCompletionRequest) and guard.modified_payload.messages != chat_view.messages:
                # Guardrail rewrote text — apply only onto plain message items without touching reasoning/tools.
                pass
            if isinstance(guard.modified_payload, ChatCompletionRequest) and payload.input and isinstance(payload.input, list):
                original_msgs = payload.to_chat_request().messages
                if guard.modified_payload.messages != original_msgs:
                    modified_contents = [m.content for m in guard.modified_payload.messages
                                         if isinstance(m.content, str)]
                    content_map = {}
                    for orig_m, new_c in zip([m for m in original_msgs if m.content is not None], modified_contents):
                        if isinstance(orig_m.content, str):
                            content_map[orig_m.content] = new_c
                    for item in native_items:
                        if isinstance(item, dict) and item.get("type", "message") == "message":
                            c = item.get("content")
                            if isinstance(c, str) and c in content_map:
                                item["content"] = c
            native_body["input"] = native_items
            native_body["store"] = False
            native_body["stream"] = True

            if request is not None and router_key is not None and not hasattr(request.state, "key_reservation"):
                from app.compression.tokenizer import count_messages_tokens
                prompt_tokens = count_messages_tokens(chat_view.messages)
                reservation = admission.reserve("router-key", router_key.id, rpm=router_key.rate_limit_rpm,
                                                tpm=router_key.rate_limit_tpm, tokens=prompt_tokens)
                try:
                    await ApiKeyService.admit_inference(session, router_key, requested_model=model_str)
                except BaseException:
                    reservation.finish(0)
                    raise
                request.state.key_reservation = reservation

            api_key = decrypt_secret(cred.encrypted_api_key)
            proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
            configuration = CredentialService.module_runtime_configuration(provider, cred, router_key)
            t0 = time.perf_counter()
            try:
                quota_ticket, _ = await QuotaService.reserve_dispatch(
                    provider, model_obj, chat_view, credential=cred)
            except RouterException as exc:
                return exc.status_code, exc.to_openai_dict(request_id=request_id)

            try:
                with request_log_context():
                    from app.services.log_service import _active_dispatch
                    dispatch = LogService.start_dispatch(provider, model_obj, chat_view, stream=True, credential=cred)
                    dtok = _active_dispatch.set(dispatch)
                    try:
                        source = adapter.responses_native(
                            api_key=api_key, model_id=model_obj.provider_model_id, payload=native_body,
                            extra_headers=provider.extra_headers or {}, configuration=configuration,
                            proxy_url=proxy_url, timeout=120.0)
                        if not payload.stream:
                            events, usage = [], None
                            async with aclosing(source) as stream:
                                async for event in stream:
                                    events.append(event)
                                    if event.get("type") in ("response.output_text.delta", "response.reasoning_text.delta"):
                                        LogService.mark_dispatch(dispatch, "content", "text")
                                    if event.get("type") in ("response.failed", "error"):
                                        raise _stream_error(event)
                                    usage = (event.get("response") or {}).get("usage") or usage
                            result = next((e.get("response") for e in reversed(events)
                                           if e.get("type") in ("response.completed", "response.incomplete")), None)
                            if result is None:
                                raise normalize_upstream_error(status_code=502, response_body="Responses stream ended early")
                            LogService.mark_dispatch(dispatch, "terminal")
                            dispatch["upstream_status"] = 200
                            if usage:
                                LogService.dispatch_usage(dispatch, {"prompt_tokens": usage.get("input_tokens"),
                                                                     "completion_tokens": usage.get("output_tokens")})
                            LogService.finish_dispatch(dispatch, "SUCCESS", (time.perf_counter() - t0) * 1000)
                            if quota_ticket is not None:
                                await quota_ticket.finish(_usage_tokens(usage), success=result.get("status") == "completed", dispatched=True)
                            text = result.get("output_text") or "".join(
                                p.get("text", "") for item in result.get("output") or [] if item.get("type") == "message"
                                for p in item.get("content") or [] if isinstance(p, dict))
                            safe = await _post_call_text(text, req_headers, session, router_key, model_str)
                            result = dict(result, output_text=safe)
                            await LogService.record_request_log(
                                db=session, request_id=request_id, requested_model=model_str, mode="DIRECT", status="SUCCESS",
                                status_code=200, latency_ms=(time.perf_counter() - t0) * 1000,
                                router_key_id=router_key.id if router_key is not None else None,
                                resolved_provider_id=provider.id, resolved_credential_id=cred.id,
                                upstream_model=model_obj.provider_model_id,
                                input_tokens=(usage or {}).get("input_tokens", 0),
                                output_tokens=(usage or {}).get("output_tokens", 0))
                            return result

                        stream = cls._wrap_stream(
                            source, quota_ticket, session, model_str, model_obj, provider, cred,
                            request_id, req_headers, router_key, t0, dispatch)
                        first = await anext(stream)
                        return ("stream", _PrefetchedStream(first, stream))
                    finally:
                        _active_dispatch.reset(dtok)
            except BaseException:
                if quota_ticket is not None:
                    await quota_ticket.finish(dispatched=True)
                raise
        except HTTPException as exc:
            raise
        except RouterException as exc:
            return exc.status_code, exc.to_openai_dict(request_id=request_id)
        except Exception:
            raise
        finally:
            if own_session:
                await _safe_close_session(session)

    @classmethod
    async def _wrap_stream(cls, source, quota_ticket, session, model_str, model_obj, provider, cred,
                           request_id, req_headers, router_key, t0, dispatch=None):
        sequence = 0
        usage = None
        finished = False

        def ev(kind, **fields):
            nonlocal sequence
            payload = {"type": kind, "sequence_number": sequence, **fields}
            sequence += 1
            return f"event: {kind}\ndata: {json.dumps(payload)}\n\n"

        try:
            async with aclosing(source) as upstream:
                async for event in upstream:
                    kind = event.get("type")
                    if kind == "response.output_text.delta":
                        LogService.mark_dispatch(dispatch, "content", "text")
                    if kind in ("response.reasoning_text.delta", "response.reasoning_summary_text.delta"):
                        LogService.mark_dispatch(dispatch, "content", "reasoning")
                    if kind in ("response.function_call_arguments.delta", "response.output_item.added"):
                        LogService.mark_dispatch(dispatch, "content", "tool")
                    if kind in ("response.completed", "response.incomplete", "response.failed", "error"):
                        finished = True
                        LogService.mark_dispatch(dispatch, "terminal")
                        if kind in ("response.failed", "error"):
                            err = _stream_error(event)
                            LogService.finish_dispatch(dispatch, "FAILED", (time.perf_counter() - t0) * 1000, err)
                            if quota_ticket is not None:
                                await quota_ticket.finish(dispatched=True)
                            raise err
                        response = dict(event.get("response") or {})
                        usage = response.get("usage") or usage
                        dispatch and dispatch.update(upstream_status=200)
                        if usage:
                            LogService.dispatch_usage(dispatch, {"prompt_tokens": usage.get("input_tokens"),
                                                                 "completion_tokens": usage.get("output_tokens")})
                        LogService.finish_dispatch(dispatch, "SUCCESS", (time.perf_counter() - t0) * 1000)
                        if quota_ticket is not None:
                            await quota_ticket.finish(_usage_tokens(usage), success=kind == "response.completed", dispatched=True)
                        text = response.get("output_text")
                        if isinstance(text, str):
                            response["output_text"] = await _post_call_text(text, req_headers, session, router_key, model_str)
                        fields = {k: v for k, v in event.items() if k != "type"}
                        fields["response"] = response
                        yield ev(kind, **fields)
                        break
                    if kind == "response.created" and isinstance(event.get("response"), dict):
                        event = {**event, "response": {**event["response"], "status": "in_progress"}}
                    fields = {k: v for k, v in event.items() if k != "type"}
                    yield ev(kind, **fields)
            if not finished:
                raise normalize_upstream_error(status_code=502, response_body="Responses stream ended before terminal event")
            await LogService.record_request_log(
                db=session, request_id=request_id, requested_model=model_str, mode="DIRECT", status="SUCCESS",
                status_code=200, latency_ms=(time.perf_counter() - t0) * 1000,
                router_key_id=router_key.id if router_key is not None else None,
                resolved_provider_id=provider.id, resolved_credential_id=cred.id,
                upstream_model=model_obj.provider_model_id,
                input_tokens=(usage or {}).get("input_tokens", 0), output_tokens=(usage or {}).get("output_tokens", 0))
        except asyncio.CancelledError:
            LogService.finish_dispatch(dispatch, "CANCELLED", (time.perf_counter() - t0) * 1000)
            await LogService.record_request_log(
                db=session, request_id=request_id, requested_model=model_str, mode="DIRECT", status="CANCELLED",
                status_code=499, latency_ms=(time.perf_counter() - t0) * 1000,
                router_key_id=router_key.id if router_key is not None else None,
                resolved_provider_id=provider.id, resolved_credential_id=cred.id,
                upstream_model=model_obj.provider_model_id)
            if quota_ticket is not None:
                await quota_ticket.finish(dispatched=True)
            raise
        except Exception as exc:
            LogService.finish_dispatch(dispatch, "FAILED", (time.perf_counter() - t0) * 1000, exc if isinstance(exc, RouterException) else None)
            if quota_ticket is not None:
                await quota_ticket.finish(dispatched=True)
            error = exc if isinstance(exc, RouterException) else normalize_upstream_error(exception=exc)
            await LogService.record_request_log(
                db=session, request_id=request_id, requested_model=model_str, mode="DIRECT", status="FAILED",
                status_code=error.status_code or 502, latency_ms=(time.perf_counter() - t0) * 1000,
                router_key_id=router_key.id if router_key is not None else None,
                error_category=error.category.value, error_message=error.message)
            yield ev("response.failed", response={"id": request_id, "status": "failed",
                                                  "error": {"type": "upstream_error", "message": error.message}})


def model_str_is_composite(model: str) -> bool:
    return model.startswith(("route/", "fusion/", "judge/", "prompt/", "smart/"))


async def events_iter(source):
    async for event in source:
        yield event


class _PrefetchedStream:
    def __init__(self, first, rest):
        self.first = first
        self.rest = rest

    def __aiter__(self):
        return self._gen()

    async def _gen(self):
        yield self.first
        async with aclosing(self.rest):
            async for item in self.rest:
                yield item


def _usage_tokens(usage):
    if not isinstance(usage, dict):
        return None
    return {"prompt_tokens": usage.get("input_tokens", 0) or 0,
            "completion_tokens": usage.get("output_tokens", 0) or 0}


def _stream_error(event):
    err = event.get("error") or (event.get("response") or {}).get("error") or {}
    return normalize_upstream_error(
        status_code=err.get("code") if isinstance(err.get("code"), int) else 502,
        response_body={"error": err})
