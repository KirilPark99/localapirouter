import uuid
import json
import time
import logging
from contextlib import aclosing

logger = logging.getLogger(__name__)
from typing import AsyncGenerator, ClassVar, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, Request, Response, WebSocket, WebSocketDisconnect, status
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db, AsyncSessionLocal, _safe_close_session
from app.api.deps import _check_key_ip, get_router_key_dep, get_inference_key_dep
from app.models.entities import AppSetting, RouterApiKey, DiscoveredModel, RoutingProfile, FusionProfile, JudgeProfile, Provider
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatCompletionChoice,
    ChatMessage,
    ResponsesRequest,
    UsageInfo,
)
from app.schemas.entities import ModelListResponse, ModelCard
from app.schemas.jev import JevRequest, JevResponse
from app.routing.engine import RoutingEngine
from app.fusion.engine import FusionEngine
from app.judge.engine import JudgeEngine
from app.jev.engine import JevEngine
from app.core.errors import ErrorCategory, RouterException
from app.core.config import settings
from app.services.log_service import LogService, request_log_context, request_telemetry
from app.services.audio_service import SpeechRequest
from app.services.prompts import PromptProfile, prompt_targets, target_available
from functools import wraps

router = APIRouter(prefix="/v1", tags=["OpenAI Compatible API"])


def _trace_request(handler):
    @wraps(handler)
    async def traced(*args, **kwargs):
        with request_log_context() as details:
            result = await handler(*args, **kwargs)
        if isinstance(result, StreamingResponse):
            source = result.body_iterator
            async def streamed():
                try:
                    while True:
                        with request_log_context(details):
                            try:
                                chunk = await anext(source)
                            except StopAsyncIteration:
                                return
                        yield chunk
                finally:
                    with request_log_context(details):
                        await source.aclose()
            result.body_iterator = streamed()
        return result
    return traced

async def _metadata_cards(db):
    models = (await db.scalars(select(DiscoveredModel).where(
        DiscoveredModel.enabled == True, DiscoveredModel.available == True,
        DiscoveredModel.is_visible == True, DiscoveredModel.provider.has(Provider.enabled == True),
    ))).all()
    cards = [ModelCard(id=m.canonical_slug, root=m.provider_model_id,
        context_length=m.context_length, max_tokens=m.max_output_tokens,
        reasoning_effort=m.reasoning_effort, temperature=m.temperature, model_type=m.model_type) for m in models]
    for kind, entity in (("route", RoutingProfile), ("fusion", FusionProfile), ("judge", JudgeProfile)):
        for profile in (await db.scalars(select(entity).where(entity.enabled == True))).all():
            identifier = f"{kind}/{profile.slug}"
            cards.append(ModelCard(id=identifier, root=identifier, context_length=getattr(profile, "context_length", None)))
    catalog = {card.id: card for card in cards}
    for alias, target in (await prompt_targets(db)).items():
        parent = catalog.get(target)
        if parent and parent.model_type == "openai":
            catalog[alias] = parent.model_copy(update={"id": alias, "root": alias, "parent": target})
    return list(catalog.values())


def _metadata_allowed(router_key, model_id):
    if router_key is None:
        return True
    try:
        RoutingEngine._check_permissions(router_key, model_id)
        return True
    except RouterException as exc:
        if exc.status_code != 403:
            raise
        return False


@router.get("/usage")
async def get_usage(
    start: Optional[str] = None,
    end: Optional[str] = None,
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
    db: AsyncSession = Depends(get_db),
):
    if router_key is None:
        raise HTTPException(status_code=401, detail="Router API key is required")
    from app.services.usage_service import usage_summary
    try:
        return await usage_summary(db, router_key.id, start, end)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.get("/models", response_model=ModelListResponse)
async def list_models(db: AsyncSession = Depends(get_db), router_key: Optional[RouterApiKey] = Depends(get_router_key_dep)):
    return ModelListResponse(data=[card for card in await _metadata_cards(db) if _metadata_allowed(router_key, card.parent or card.id)])


@router.get("/models/{model_id:path}", response_model=ModelCard)
async def retrieve_model(model_id: str, db: AsyncSession = Depends(get_db), router_key: Optional[RouterApiKey] = Depends(get_router_key_dep)):
    cards = await _metadata_cards(db)
    wanted = await _normalize_profile_id(model_id.strip(), db)
    card = next((card for card in cards if card.id == wanted or card.root == wanted), None)
    # Exact IDs (including native tags) win before Ollama's compatibility suffix.
    if card is None and wanted.endswith(":latest"):
        wanted = await _normalize_profile_id(wanted.removesuffix(":latest"), db)
        card = next((card for card in cards if card.id == wanted or card.root == wanted), None)
    if card is None:
        return JSONResponse(status_code=404, content={"error": {"message": "Model not found", "type": "invalid_request_error", "code": "model_not_found"}})
    permission_id = wanted if wanted == card.root else card.id
    if not _metadata_allowed(router_key, card.parent or permission_id):
        return JSONResponse(status_code=403, content={"error": {"message": "Forbidden", "type": "auth_error"}})
    return card


async def _resolve_is_fusion(model_str: str, db: Optional[AsyncSession] = None) -> tuple[bool, str]:
    """Returns (is_fusion, normalized_model_str). Handles explicit 'fusion/slug' and bare slug."""
    if model_str.startswith("fusion/"):
        return True, model_str
    if model_str.startswith("route/") or model_str.startswith("judge/") or model_str.startswith("smart/"):
        return False, model_str

    from app.services.fusion_service import FusionService
    session = db if db is not None else AsyncSessionLocal()
    try:
        f_prof = await FusionService.get_profile_by_slug(session, model_str)
        if f_prof and f_prof.enabled:
            return True, f"fusion/{f_prof.slug}"
    except Exception:
        pass
    finally:
        if db is None:
            await _safe_close_session(session)
    return False, model_str

async def _resolve_is_judge(model_str: str, db: Optional[AsyncSession] = None) -> tuple[bool, str]:
    """Returns (is_judge, normalized_model_str). Handles explicit 'judge/slug', 'smart/slug', and bare slug."""
    if model_str.startswith("judge/"):
        return True, model_str
    if model_str.startswith("smart/"):
        return True, f"judge/{model_str.removeprefix('smart/')}"
    if model_str.startswith("fusion/") or model_str.startswith("route/"):
        return False, model_str

    from app.services.judge_service import JudgeService
    session = db if db is not None else AsyncSessionLocal()
    try:
        j_prof = await JudgeService.get_profile_by_slug(session, model_str)
        if j_prof and j_prof.enabled:
            return True, f"judge/{j_prof.slug}"
    except Exception:
        pass
    finally:
        if db is None:
            await _safe_close_session(session)
    return False, model_str

async def _normalize_profile_id(model_id, db):
    fusion, model_id = await _resolve_is_fusion(model_id, db)
    if fusion:
        return model_id
    judge, model_id = await _resolve_is_judge(model_id, db)
    if judge or model_id.startswith("route/"):
        return model_id
    profile = await db.scalar(select(RoutingProfile).where(RoutingProfile.slug == model_id, RoutingProfile.enabled == True))
    return f"route/{profile.slug}" if profile else model_id


async def _prepare_chat_payload(payload, request, response, db, router_key, *, compress=True):
    """Shared request boundary for Chat, Responses, Messages and decisions."""
    import hashlib
    from app.security.registry import GuardrailRegistry, may_bypass_guardrails, parse_disabled_guardrails
    from app.compression.pipeline import CompressionPipelineService
    session = db if db is not None else AsyncSessionLocal()
    payload = payload.model_copy(deep=True)
    headers = dict(request.headers)
    telemetry = request_telemetry.get()
    if telemetry is not None:
        telemetry["requested_parameters"] = LogService.request_parameters(payload)
    try:
        alias = payload.model.strip()
        prompt = None
        if alias.startswith("prompt/"):
            saved = await session.scalar(select(AppSetting.value_json).where(AppSetting.key == alias))
            if saved is None:
                raise RouterException("Prompt profile not found", ErrorCategory.MODEL_NOT_FOUND)
            prompt = PromptProfile.model_validate(saved)
            payload.model = prompt.target
        else:
            payload.model = await _normalize_profile_id(alias, session)
        fusion, judge = payload.model.startswith("fusion/"), payload.model.startswith("judge/")
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, payload.model)
        if prompt:
            if not await target_available(session, prompt.target):
                raise RouterException("Prompt target unavailable", ErrorCategory.MODEL_NOT_FOUND)
            prompt.apply(payload.messages)
        sec_cfg = await GuardrailRegistry.get_security_config(session)

        async def guard():
            result = await GuardrailRegistry.run_pre_call_hooks(
                payload=payload, headers=headers, model_id=payload.model, db=session, router_key=router_key,
            )
            if result.block:
                return JSONResponse(status_code=400, content={"error": {
                    "message": result.block_reason or "Request blocked by security guardrails",
                    "type": "guardrail_violation", "code": "prompt_injection_blocked",
                }})
            if result.warnings:
                response.headers["X-Guardrail-Warning"] = ",".join(sorted(set(result.warnings)))
            if result.modified_payload is not None:
                return result.modified_payload
            return payload

        checked = await guard()
        if isinstance(checked, Response):
            return checked
        payload = checked
        payload, context = await RoutingEngine.prepare_effective_request(session, payload, router_key)
        context = dict(context)
        if prompt:
            context["prompt_profile"] = alias
        context["is_fusion"], context["is_judge"] = fusion, judge
        context["skip_response_cache"] = context.get("skip_response_cache", False) or router_key is None
        safe_policy = {k: v for k, v in sec_cfg.items() if k.startswith(("injection_", "mask_", "custom_")) or k in (
            "credential_masking_enabled", "max_injection_scan_bytes",
        )}
        context["guardrail_overrides"] = (parse_disabled_guardrails(headers, getattr(payload, "metadata", None))
            if may_bypass_guardrails(router_key) else [])
        context["security_policy"] = hashlib.sha256(json.dumps(safe_policy, sort_keys=True, default=str).encode()).hexdigest()
        context["authorization"] = {k: getattr(router_key, k, None) for k in (
            "permissions", "allowed_models", "allowed_routes", "allowed_fusions", "allowed_judges",
        )} if router_key is not None else {"principal": "uncached"}
        if compress:
            global_cfg = await CompressionPipelineService.get_global_settings(session)
            try:
                payload.messages, summary = await CompressionPipelineService.optimize_messages(
                    db=session, messages=payload.messages, model_id=context.get("resolved_model_id") or payload.model,
                    request_headers=headers, supports_vision=context.get("supports_vision"),
                    provider_name=context.get("provider_identity"), tools=payload.tools,
                    prompt_cache_key=payload.prompt_cache_key, supports_prompt_cache=context.get("supports_prompt_cache"),
                )
            except Exception as exc:
                if not global_cfg.fail_open:
                    raise HTTPException(status_code=503, detail="Required compression failed") from exc
                logger.warning("Optional compression failed: %s", type(exc).__name__)
                summary = {"compressed": False, "error": "compression_failed"}
            if telemetry is not None:
                if getattr(global_cfg, "enable_telemetry", True):
                    keys = ("compressed", "disabled", "bypass", "below_threshold", "no_active_stages", "error",
                            "tokens_before", "tokens_after", "tokens_saved", "savings_percent", "duration_ms")
                    compression = {key: summary[key] for key in keys if key in summary}
                    if not summary.get("compressed") and not summary.get("error"):
                        compression["tokens_saved"] = 0
                    if "tokens" in summary:
                        compression["tokens_before"] = compression["tokens_after"] = summary["tokens"]
                    compression["token_count_is_estimate"] = True
                    stage_keys = ("stage_id", "stage_name", "tokens_before", "tokens_after", "duration_ms", "advanced")
                    compression["breakdown"] = [{key: stage[key] for key in stage_keys if key in stage}
                        for stage in summary.get("breakdown", [])]
                    telemetry["compression"] = compression
                else:
                    telemetry["compression"] = {"telemetry_disabled": True}
            if summary.get("compressed"):
                for field in ("before", "after", "saved"):
                    response.headers[f"X-Tokens-{field.title()}"] = str(summary[f"tokens_{field}"])
                response.headers["X-Compression-Savings"] = f"{summary['savings_percent']}%"
            # Transformations may expose patterns that were obfuscated on input.
            checked = await guard()
            if isinstance(checked, Response):
                return checked
            payload = checked
        if router_key is not None and not hasattr(request.state, "key_reservation"):
            from app.compression.tokenizer import count_messages_tokens
            from app.services.api_key_service import ApiKeyService
            quota_model = (payload.model if payload.model.startswith(('route/', 'fusion/', 'judge/')) else
                           context.get('resolved_model_slug') or payload.model)
            output = await ApiKeyService.reserve_inference(session, router_key, request, quota_model,
                count_messages_tokens(payload.messages), payload.get_effective_max_tokens())
            if output is not None and payload.get_effective_max_tokens() is None:
                payload = payload.model_copy(update={"max_tokens": output})
        return payload, context
    except (HTTPException, RouterException):
        raise
    except Exception as exc:
        logger.error("Request preprocessing failed: %s", type(exc).__name__)
        raise HTTPException(status_code=503, detail="Request safety preprocessing is unavailable") from exc
    finally:
        if db is None:
            await _safe_close_session(session)


async def _secure_outbound(content, request, db, router_key, model_id):
    from app.security.registry import GuardrailRegistry
    # Meter actual structured usage; never count SSE chunks as tokens.
    if isinstance(content, str):
        values = []
        for line in content.splitlines():
            if line.startswith("data:") and line[5:].strip() != "[DONE]":
                try:
                    values.append(json.loads(line[5:]))
                except ValueError:
                    pass
    else:
        values = [content.model_dump() if hasattr(content, "model_dump") else content]
    for value in values:
        usage = value.get("usage") if isinstance(value, dict) else None
        if isinstance(usage, dict) and isinstance(usage.get("total_tokens"), int):
            request.state.key_actual_tokens = usage["total_tokens"]
    session = db if db is not None else AsyncSessionLocal()
    try:
        result = await GuardrailRegistry.run_post_call_hooks(
            content=content, headers=dict(request.headers), model_id=model_id, db=session, router_key=router_key,
        )
        if result.block:
            raise HTTPException(status_code=503, detail="Response blocked by safety policy")
        return result.modified_content if result.modified_content is not None else content
    except (HTTPException, RouterException):
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Response safety processing failed") from exc
    finally:
        if db is None:
            await _safe_close_session(session)


@router.post("/audio/speech")
@_trace_request
async def audio_speech(payload: SpeechRequest, request: Request, response: Response,
                       db: AsyncSession = Depends(get_db),
                       router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep)):
    from app.services.audio_service import AudioService
    from app.security.registry import GuardrailRegistry
    from app.core.errors import ErrorCategory
    req_id = f"req_{uuid.uuid4().hex[:16]}"
    try:
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, payload.model)
        messages = ([ChatMessage(role='system', content=payload.instructions)] if payload.instructions else []) + [
            ChatMessage(role='user', content=payload.input)]
        guidance = ChatCompletionRequest(model=payload.model, messages=messages)
        guard = await GuardrailRegistry.run_pre_call_hooks(payload=guidance, headers=dict(request.headers),
            model_id=payload.model, db=db, router_key=router_key)
        if guard.block:
            raise RouterException('Speech input blocked by safety policy', ErrorCategory.INVALID_REQUEST)
        if guard.modified_payload is not None:
            checked = guard.modified_payload.messages
            try:
                payload = SpeechRequest.model_validate({**payload.model_dump(), 'input': checked[-1].content,
                    'instructions': checked[0].content if payload.instructions else None})
            except (ValueError, IndexError) as exc:
                raise HTTPException(status_code=422, detail='Speech input is invalid after safety processing') from exc
        if router_key is not None:
            from app.core.admission import admission
            request.state.key_reservation = admission.reserve('router-key', router_key.id, rpm=router_key.rate_limit_rpm)
        result = await AudioService.speech(db, payload, router_key=router_key, request_id=req_id)
        if isinstance(result.usage, dict) and type(result.usage.get('total_tokens')) is int:
            request.state.key_actual_tokens = result.usage['total_tokens']
        checked_audio = await _secure_outbound(result.content, request, db, router_key, payload.model)
        if checked_audio != result.content:
            raise HTTPException(status_code=503, detail='Speech cannot be safely modified by text output policy')
        headers = {'X-Request-Id': req_id, 'Cache-Control': 'no-store'}
        if guard.warnings:
            headers['X-Guardrail-Warning'] = ','.join(sorted(set(guard.warnings)))
        return Response(content=result.content, media_type=result.media_type, headers=headers)
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(req_id),
                            headers={'X-Request-Id': req_id, **exc.retry_headers})


@router.post("/audio/transcriptions")
@_trace_request
async def audio_transcriptions(request: Request, response: Response, db: AsyncSession = Depends(get_db),
                               router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep)):
    from pathlib import PurePosixPath
    from starlette.datastructures import UploadFile
    from starlette.formparsers import MultiPartException
    from starlette.exceptions import HTTPException as StarletteHTTPException
    from pydantic import ValidationError
    from app.services.audio_service import AudioService, TranscriptionRequest, AUDIO_EXTENSIONS, MAX_AUDIO_BYTES
    from app.core.errors import ErrorCategory
    from app.security.registry import GuardrailRegistry
    from app.core.admission import admission
    req_id = f"req_{uuid.uuid4().hex[:16]}"
    response.headers['X-Request-Id'] = req_id
    received, upload_limited = 0, False
    async def bounded_receive():
        nonlocal received, upload_limited
        message = await request.receive()
        received += len(message.get('body', b''))
        if received > MAX_AUDIO_BYTES + 64 * 1024:
            upload_limited = True
            # MultiPartParser closes spooled files on this exception.
            raise MultiPartException('Audio multipart upload exceeds limit')
        return message
    upload_request = Request(request.scope, receive=bounded_receive)
    try:
        async with upload_request.form(max_files=1, max_fields=12, max_part_size=8192) as form:
            allowed = {'file', 'model', 'language', 'prompt', 'response_format', 'temperature', 'timestamp_granularities[]'}
            if any(key not in allowed for key in form) or any(len(form.getlist(key)) > 1 for key in form if key != 'timestamp_granularities[]'):
                raise RouterException('Unsupported or duplicate transcription fields', ErrorCategory.INVALID_REQUEST)
            upload = form.get('file')
            if not isinstance(upload, UploadFile):
                raise RouterException('A multipart audio file is required', ErrorCategory.INVALID_REQUEST)
            filename = PurePosixPath((upload.filename or '').replace('\\', '/')).name
            if filename.rsplit('.', 1)[-1].lower() not in AUDIO_EXTENSIONS:
                raise RouterException('Unsupported audio file extension', ErrorCategory.INVALID_REQUEST)
            if upload.size is not None and upload.size > MAX_AUDIO_BYTES:
                raise RouterException('Audio file exceeds 25 MB upload limit', ErrorCategory.INVALID_REQUEST, status_code=413)
            audio = await upload.read(MAX_AUDIO_BYTES + 1)
            if not audio or len(audio) > MAX_AUDIO_BYTES:
                raise RouterException('Audio file is empty or exceeds 25 MB upload limit', ErrorCategory.INVALID_REQUEST,
                                      status_code=413 if audio else 400)
            values = {key: value for key, value in form.items() if key not in ('file', 'timestamp_granularities[]')}
            payload = TranscriptionRequest.model_validate({**values, 'timestamp_granularities': form.getlist('timestamp_granularities[]')})
            if router_key is not None:
                RoutingEngine._check_permissions(router_key, payload.model)
            # Audio stays binary; scan only optional textual guidance, not base64 or filenames.
            guidance = ChatCompletionRequest(model=payload.model, messages=[ChatMessage(role='user', content=payload.prompt or '')])
            guard = await GuardrailRegistry.run_pre_call_hooks(payload=guidance, headers=dict(request.headers),
                model_id=payload.model, db=db, router_key=router_key)
            if guard.block:
                raise RouterException('Transcription guidance blocked by safety policy', ErrorCategory.INVALID_REQUEST)
            if guard.modified_payload is not None and payload.prompt is not None:
                payload.prompt = guard.modified_payload.messages[0].content
            if guard.warnings:
                response.headers['X-Guardrail-Warning'] = ','.join(sorted(set(guard.warnings)))
            if router_key is not None:
                request.state.key_reservation = admission.reserve('router-key', router_key.id, rpm=router_key.rate_limit_rpm)
            result = await AudioService.transcribe(db, payload, audio, filename, upload.content_type,
                                                  router_key=router_key, request_id=req_id)
            result = await _secure_outbound(result, request, db, router_key, payload.model)
            if isinstance(result, str):
                return Response(content=result, media_type='text/plain', headers=dict(response.headers))
            return JSONResponse(content=result, headers=dict(response.headers))
    except StarletteHTTPException as exc:
        if not upload_limited:
            raise
        error = RouterException('Audio upload exceeds 25 MB limit', ErrorCategory.INVALID_REQUEST, status_code=413)
        return JSONResponse(status_code=413, content=error.to_openai_dict(req_id), headers={'X-Request-Id': req_id})
    except ValidationError:
        # Do not echo guidance or audio metadata in schema error payloads.
        error = RouterException('Invalid transcription parameters', ErrorCategory.INVALID_REQUEST, status_code=422)
        return JSONResponse(status_code=422, content=error.to_openai_dict(req_id), headers={'X-Request-Id': req_id})
    except RouterException as exc:
        headers = {'X-Request-Id': req_id}
        headers.update(exc.retry_headers)
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(req_id), headers=headers)


class EmbeddingRequest(BaseModel):
    is_embedding: ClassVar[bool] = True
    model_config = {"extra": "forbid", "strict": True}
    model: str
    input: str | list[str]
    encoding_format: str | None = None
    dimensions: int | None = None
    user: str | None = None

    @property
    def inputs(self) -> list[str]:
        return [self.input] if isinstance(self.input, str) else self.input


@router.post("/embeddings")
@_trace_request
async def create_embeddings(
    payload: EmbeddingRequest,
    request: Request,
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
    db: AsyncSession = Depends(get_db),
):
    import asyncio
    from app.compression.tokenizer import estimate_tokens
    from app.core.admission import admission
    from app.core.circuit_breaker import circuit_breaker
    from app.core.database import finish_db_cleanup
    from app.services.api_key_service import ApiKeyService
    from app.services.log_service import _active_dispatch
    from app.services.quota_service import QuotaService
    from app.adapters.factory import get_adapter
    from app.core.crypto import decrypt_secret
    from app.services.credential_service import CredentialService
    from app.services.proxy_service import ProxyService
    inputs = payload.inputs
    if (not inputs or len(inputs) > 2048 or any(not x.strip() or len(x) > 100_000 for x in inputs)
            or sum(map(len, inputs)) > 2_000_000):
        raise HTTPException(status_code=400, detail="Invalid embedding input")
    if payload.encoding_format not in (None, "float"):
        raise HTTPException(status_code=400, detail="Only float encoding_format is supported")
    if payload.dimensions is not None and not 1 <= payload.dimensions <= 8192:
        raise HTTPException(status_code=400, detail="Invalid dimensions")
    try:
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, payload.model)
        pairs = await RoutingEngine._get_candidate_credentials_for_model(
            db, payload.model, router_key=router_key, explain_unavailable=True)
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(), headers=exc.retry_headers)
    if not pairs:
        return JSONResponse(status_code=503, content=RouterException(
            "No available credentials for this model", ErrorCategory.MODEL_NOT_FOUND, status_code=503).to_openai_dict())
    cred, model_obj = pairs[0]
    if not ((model_obj.capabilities or {}).get("embeddings") is True
            or "/embeddings" in (model_obj.supported_endpoints or [])):
        raise HTTPException(status_code=400, detail="Model does not support embeddings")
    provider = cred.provider
    adapter = get_adapter(provider.adapter_type)
    if not hasattr(adapter, "embeddings"):
        raise HTTPException(status_code=400, detail="Provider adapter does not support embeddings")
    prompt = sum(estimate_tokens(item) for item in inputs)
    req_id = f"emb_{uuid.uuid4().hex[:16]}"
    t0 = time.perf_counter()
    slot = dispatch = ticket = usage = error = raw = None
    outcome, code = "CANCELLED", 499
    try:
        await ApiKeyService.reserve_inference(db, router_key, request, model_obj.canonical_slug, prompt, 0)
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(req_id), headers=exc.retry_headers)

    async def settle():
        if ticket is not None:
            await ticket.finish(usage, success=outcome == "SUCCESS", dispatched=sent)
        if outcome == "SUCCESS":
            circuit_breaker.record_success(cred.id, model_obj.provider_model_id)
            await circuit_breaker.flush()
        elif sent and error is not None:
            await RoutingEngine._persist_dispatch_failure(cred, model_obj, error)
        latency = (time.perf_counter() - t0) * 1000
        LogService.finish_dispatch(dispatch, outcome, latency, error)
        await LogService.record_request_log(
            db=db, request_id=req_id, requested_model=payload.model, mode="DIRECT", status=outcome,
            status_code=code, latency_ms=latency, router_key_id=router_key.id if router_key else None,
            resolved_provider_id=provider.id, resolved_credential_id=cred.id, upstream_model=model_obj.provider_model_id,
            input_tokens=prompt if sent and not usage else 0, error_category=error.category.value if error else None)

    try:
        slot = admission.reserve("credential", cred.id, rpm=cred.rpm_limit, tpm=cred.tpm_limit,
                                 concurrency=cred.max_concurrency, tokens=prompt)
        ticket, _ = await QuotaService.reserve_dispatch(provider, model_obj, payload, credential=cred)
        dispatch = LogService.start_dispatch(provider, model_obj, payload, stream=False, credential=cred)
        token = _active_dispatch.set(dispatch)
        try:
            async with asyncio.timeout(settings.DEFAULT_TIMEOUT_SECONDS):
                raw = await adapter.embeddings(
                    base_url=provider.base_url, api_key=decrypt_secret(cred.encrypted_api_key),
                    model_id=model_obj.provider_model_id, payload=payload.model_dump(exclude_none=True),
                    extra_headers=provider.extra_headers,
                    configuration=CredentialService.module_runtime_configuration(provider, cred, router_key),
                    proxy_url=ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None,
                    timeout=settings.DEFAULT_TIMEOUT_SECONDS)
            LogService.mark_dispatch(dispatch, "terminal")
        except TimeoutError as exc:
            raise RouterException("Embedding request timed out", ErrorCategory.TIMEOUT, status_code=504) from exc
        finally:
            _active_dispatch.reset(token)
        count = prompt
        reported = raw.get("usage") if isinstance(raw, dict) else None
        if reported is not None:
            if not isinstance(reported, dict):
                raise HTTPException(502, "Invalid embeddings usage")
            count = reported.get("prompt_tokens", reported.get("total_tokens"))
            total = reported.get("total_tokens", count)
            if type(count) is not int or not 0 <= count < 2**63 or type(total) is not int or total != count:
                raise HTTPException(502, "Invalid embeddings usage")
            request.state.key_actual_tokens = count
            usage = {"prompt_tokens": count, "completion_tokens": 0, "total_tokens": count}
            LogService.dispatch_usage(dispatch, usage)
        vectors = _embedding_vectors(raw, len(inputs), payload.dimensions)
        outcome, code = "SUCCESS", 200
        public_usage = {"prompt_tokens": count, "total_tokens": count}
        if usage is None:
            public_usage["estimated"] = True
        return {"object": "list", "data": vectors, "model": payload.model, "usage": public_usage}
    except RouterException as exc:
        error, outcome, code = exc, "FAILED", exc.status_code
        return JSONResponse(status_code=code, content=exc.to_openai_dict(req_id), headers=exc.retry_headers)
    except HTTPException as exc:
        outcome, code = "FAILED", exc.status_code
        if code == 502:
            error = RouterException(str(exc.detail), ErrorCategory.UPSTREAM_5XX, reason="UNEXPECTED_RESPONSE", replay_safe=False)
        raise
    except Exception:
        outcome, code = "FAILED", 502
        raise HTTPException(502, "Embedding request failed") from None
    finally:
        sent = bool(dispatch and (dispatch["stream_events"]["sent"] or raw is not None))
        if not sent:
            request.state.key_actual_tokens = 0
        if slot is not None:
            slot.finish(getattr(request.state, "key_actual_tokens", None))
        await finish_db_cleanup(settle())


def _embedding_vectors(raw, expected, dimensions):
    from sys import float_info
    data = raw.get("data") if isinstance(raw, dict) else None
    if not isinstance(data, list) or len(data) != expected:
        raise HTTPException(status_code=502, detail="Upstream embeddings count mismatch")
    vectors, dims, indexes = [], set(), set()
    for item in data:
        if not isinstance(item, dict) or type(item.get("index")) is not int or item["index"] in indexes:
            raise HTTPException(status_code=502, detail="Invalid embeddings index")
        vector = item.get("embedding")
        if (not isinstance(vector, list) or not vector
                or any(not isinstance(x, (int, float)) or isinstance(x, bool) or not -float_info.max <= x <= float_info.max for x in vector)):
            raise HTTPException(status_code=502, detail="Invalid embeddings vector")
        indexes.add(item["index"])
        dims.add(len(vector))
        vectors.append({"object": "embedding", "index": item["index"], "embedding": vector})
    if indexes != set(range(expected)) or len(dims) != 1 or (dimensions is not None and dimensions not in dims):
        raise HTTPException(status_code=502, detail="Invalid embeddings batch")
    vectors.sort(key=lambda item: item["index"])
    return vectors


@router.post("/chat/completions")
@_trace_request
async def chat_completions(
    payload: ChatCompletionRequest,
    request: Request,
    response: Response,
    db: Optional[AsyncSession] = Depends(lambda: None),
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
):
    req_id = f"req_{uuid.uuid4().hex[:16]}"
    request_started = time.perf_counter()
    try:
        prepared = await _prepare_chat_payload(payload, request, response, db, router_key)
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(request_id=req_id), headers=exc.retry_headers)
    if isinstance(prepared, Response):
        return prepared
    payload, cache_context = prepared
    model_str = payload.model
    is_fusion, is_judge = cache_context["is_fusion"], cache_context["is_judge"]
    from app.cache.response_cache import ResponseCacheService
    from app.modules.base import ChatStreamAccumulator
    req_headers = dict(request.headers)
    include_usage = bool(payload.stream_options and payload.stream_options.get("include_usage"))
    cache_signature = None
    cache_generation = ResponseCacheService.get_generation()
    is_cacheable = (not cache_context.get("skip_response_cache") and
                    ResponseCacheService.is_cacheable(payload, req_headers))
    telemetry = request_telemetry.get()
    if telemetry is not None:
        telemetry["response_cache"] = "MISS" if is_cacheable else "BYPASS"
    if is_cacheable:
        cache_signature = ResponseCacheService.generate_signature(
            model=model_str, messages=payload.messages, temperature=payload.temperature,
            top_p=payload.top_p, tools=payload.tools, router_key_id=router_key.id if router_key is not None else None,
            request=payload, context=cache_context,
        )
        cache_db = db if db is not None else AsyncSessionLocal()
        try:
            cached = await ResponseCacheService.get_response(cache_db, cache_signature)
        finally:
            if db is None:
                await _safe_close_session(cache_db)
        if cached:
            # Old and new cache entries both cross the current outbound boundary.
            safe = await _secure_outbound(ChatCompletionResponse.model_validate(cached), request, db, router_key, model_str)
            if telemetry is not None:
                telemetry["response_cache"] = "HIT"
                telemetry["saved_response_usage"] = {"input_tokens": safe.usage.prompt_tokens,
                    "output_tokens": safe.usage.completion_tokens} if safe.usage else None
            log_db = db if db is not None else AsyncSessionLocal()
            try:
                await LogService.record_request_log(db=log_db, request_id=req_id, requested_model=model_str,
                    mode="CACHE", status="SUCCESS", status_code=200,
                    latency_ms=(time.perf_counter() - request_started) * 1000,
                    router_key_id=router_key.id if router_key is not None else None)
            except Exception as exc:
                logger.warning("Optional cache-hit request logging failed: %s", type(exc).__name__)
            finally:
                if db is None:
                    await _safe_close_session(log_db)
            response.headers["X-Cache"] = "HIT"
            response.headers["X-Cache-Latency"] = "local"
            if not payload.stream:
                return safe
            headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
            return StreamingResponse(
                ResponseCacheService.synthesize_sse_stream(safe.model_dump(), req_id, include_usage=include_usage),
                media_type="text/event-stream", headers=headers,
            )
        response.headers["X-Cache"] = "MISS"

    async def _save_to_cache(resp_obj):
        if not is_cacheable or not cache_signature or not resp_obj.choices or any(
            ch.finish_reason not in ("stop", "tool_calls", "function_call") for ch in resp_obj.choices
        ):
            return
        cache_db = db if db is not None else AsyncSessionLocal()
        try:
            usage = resp_obj.usage
            p_tok, c_tok = (usage.prompt_tokens, usage.completion_tokens) if usage else (0, 0)
            input_price, output_price = cache_context.get("input_price_per_1m"), cache_context.get("output_price_per_1m")
            cost = ((p_tok * input_price + c_tok * output_price) / 1_000_000
                    if input_price is not None and output_price is not None else 0.0)
            await ResponseCacheService.set_response(
                cache_db, signature=cache_signature, model=model_str, response_json=resp_obj.model_dump(),
                input_tokens=p_tok, output_tokens=c_tok, estimated_cost_usd=cost,
                ttl_seconds=settings.RESPONSE_CACHE_TTL_SECONDS,
                expected_generation=cache_generation,
            )
        except Exception as exc:
            logger.warning("Optional response cache write failed: %s", type(exc).__name__)
        finally:
            if db is None:
                await _safe_close_session(cache_db)

    async def _process_outbound_response(resp_obj):
        safe = await _secure_outbound(resp_obj, request, db, router_key, model_str)
        await _save_to_cache(safe)
        return safe

    async def _wrap_streaming_with_cache(source):
        from app.security.registry import GuardrailRegistry
        stream_db = AsyncSessionLocal()
        accumulator = ChatStreamAccumulator() if is_cacheable and cache_signature else None
        done = False
        try:
            safe_source = GuardrailRegistry.wrap_stream(
                source, model=model_str, headers=req_headers, db=stream_db,
                router_key=router_key, include_usage=include_usage,
            )
            async for chunk in safe_source:
                if accumulator is not None:
                    try:
                        accumulator.feed(chunk)
                    except (ValueError, TypeError):
                        # Large or malformed streams can still be delivered; never cached.
                        accumulator = None
                # Native adapters yield framed SSE; drain cleanup/journal before the client can close.
                lines = chunk.split("\n")
                if any(line.startswith("data:") and line[5:].strip() == "[DONE]" for line in lines):
                    done = True
                    chunk = "\n".join(line for line in lines
                        if not (line.startswith("data:") and line[5:].strip() == "[DONE]"))
                    if not chunk.strip():
                        continue
                yield chunk
            if accumulator is not None:
                try:
                    assembled = accumulator.response(model_str, require_complete=True)
                except (ValueError, RouterException):
                    pass
                else:
                    await _process_outbound_response(assembled)
        except (RouterException, HTTPException) as exc:
            error = exc.to_openai_dict(req_id) if isinstance(exc, RouterException) else {"error": {
                "type": "guardrail_error", "message": "Response safety processing failed",
            }}
            yield f"data: {json.dumps(error)}\n\n"
            done = True
        finally:
            await _safe_close_session(stream_db)
        if done:
            yield "data: [DONE]\n\n"

    def _make_streaming_response(source):
        headers = {k: v for k, v in response.headers.items() if k.lower() != "content-length"}
        return StreamingResponse(_wrap_streaming_with_cache(source), media_type="text/event-stream", headers=headers)

    try:
        if is_fusion:
            if payload.stream:
                stream_gen = FusionEngine.execute_fusion_stream(
                    db=None, request=payload, router_key=router_key, request_id=req_id
                )
                return _make_streaming_response(stream_gen)
            else:
                if db is not None:
                    res = await FusionEngine.execute_fusion(
                        db=db, request=payload, router_key=router_key, request_id=req_id
                    )
                    return await _process_outbound_response(res)
                else:
                    session = AsyncSessionLocal()
                    try:
                        res = await FusionEngine.execute_fusion(
                            db=session, request=payload, router_key=router_key, request_id=req_id
                        )
                        return await _process_outbound_response(res)
                    finally:
                        await _safe_close_session(session)
        elif is_judge:
            if payload.stream:
                stream_gen = JudgeEngine.execute_judge_stream(
                    db=None, request=payload, router_key=router_key, request_id=req_id
                )
                return _make_streaming_response(stream_gen)
            else:
                if db is not None:
                    res = await JudgeEngine.execute_judge(
                        db=db, request=payload, router_key=router_key, request_id=req_id
                    )
                    return await _process_outbound_response(res)
                else:
                    session = AsyncSessionLocal()
                    try:
                        res = await JudgeEngine.execute_judge(
                            db=session, request=payload, router_key=router_key, request_id=req_id
                        )
                        return await _process_outbound_response(res)
                    finally:
                        await _safe_close_session(session)
        else:
            # Check if caller passed a JEV decision structure or model is configured as JEV
            parsed_jev_payload = None
            if payload.messages and not cache_context.get("prompt_profile"):
                last_content = payload.messages[-1].content
                if isinstance(last_content, str) and ("\"questions\"" in last_content or "'questions'" in last_content):
                    try:
                        raw_data = json.loads(last_content)
                        if isinstance(raw_data, dict) and "questions" in raw_data:
                            parsed_jev_payload = JevRequest(
                                model=model_str,
                                state=raw_data.get("state", ""),
                                questions=raw_data["questions"],
                            )
                    except Exception:
                        pass

            is_jev_model = False
            if not model_str.startswith("route/"):
                session_to_use = db if db is not None else AsyncSessionLocal()
                try:
                    m_check = (await session_to_use.execute(
                        select(DiscoveredModel.model_type).where(
                            (DiscoveredModel.canonical_slug == model_str) | (DiscoveredModel.provider_model_id == model_str)
                        )
                    )).scalars().first()
                    if m_check == "jev":
                        is_jev_model = True
                except Exception:
                    pass
                finally:
                    if db is None:
                        await _safe_close_session(session_to_use)

            if parsed_jev_payload or is_jev_model:
                jev_req = parsed_jev_payload
                if not jev_req:
                    prompt_text = "\n".join(f"{m.role}: {m.content}" for m in payload.messages if m.content)
                    jev_req = JevRequest(
                        model=model_str,
                        state=prompt_text,
                        questions={
                            "evaluation": {
                                "choice": {
                                    "criteria": {
                                        "appropriate": "The prompt is valid and actionable",
                                        "inappropriate": "The prompt cannot be processed"
                                    }
                                }
                            }
                        }
                    )

                session = db if db is not None else AsyncSessionLocal()
                try:
                    jev_res = await JevEngine.execute_decision(
                        db=session,
                        request=jev_req,
                        router_key=router_key,
                        request_id=req_id,
                        record_log=True,
                    )
                finally:
                    if db is None:
                        await _safe_close_session(session)

                content_text = json.dumps(jev_res.answers, ensure_ascii=False, indent=2)
                return await _process_outbound_response(ChatCompletionResponse(
                    id=req_id,
                    object="chat.completion",
                    created=int(time.time()),
                    model=model_str,
                    choices=[
                        ChatCompletionChoice(
                            index=0,
                            message=ChatMessage(role="assistant", content=content_text),
                            finish_reason="stop",
                        )
                    ],
                    usage=UsageInfo(
                        prompt_tokens=jev_res.usage.input_tokens,
                        completion_tokens=jev_res.usage.output_tokens,
                        total_tokens=jev_res.usage.total_tokens,
                    ),
                ))

            if payload.stream:
                stream_gen = RoutingEngine.route_stream_chat(
                    db=None, request=payload, router_key=router_key, request_id=req_id
                )
                return _make_streaming_response(stream_gen)
            else:
                if db is not None:
                    res = await RoutingEngine.route_chat_completions(
                        db=db, request=payload, router_key=router_key, request_id=req_id
                    )
                    return await _process_outbound_response(res)
                else:
                    session = AsyncSessionLocal()
                    try:
                        res = await RoutingEngine.route_chat_completions(
                            db=session, request=payload, router_key=router_key, request_id=req_id
                        )
                        return await _process_outbound_response(res)
                    finally:
                        await _safe_close_session(session)
    except RouterException as re:
        return JSONResponse(
            status_code=re.status_code,
            content=re.to_openai_dict(request_id=req_id),
            headers=re.retry_headers,
        )
    except HTTPException:
        raise
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "message": str(e),
                    "type": "router_internal_error",
                    "code": "internal_error",
                    "request_id": req_id,
                }
            },
        )

@router.post("/systemone", response_model=JevResponse)
@router.post("/decisions", response_model=JevResponse)
@_trace_request
async def systemone_decision(
    payload: JevRequest,
    request: Request,
    response: Response,
    db: Optional[AsyncSession] = Depends(lambda: None),
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
):
    req_id = f"dec_{uuid.uuid4().hex[:16]}"
    if payload.model.strip().startswith("prompt/"):
        raise HTTPException(400, "Prompt profiles require a chat request")
    envelope = ChatCompletionRequest(model=payload.model, messages=[ChatMessage(
        role="user", content=json.dumps({"state": payload.state, "questions": payload.questions}, ensure_ascii=False),
    )])
    try:
        prepared = await _prepare_chat_payload(envelope, request, response, db, router_key)
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(req_id), headers=exc.retry_headers)
    if isinstance(prepared, Response):
        return prepared
    envelope, _ = prepared
    try:
        decoded = json.loads(envelope.messages[0].content)
        payload = payload.model_copy(update={"model": envelope.model, "state": decoded["state"], "questions": decoded["questions"]})
    except (ValueError, KeyError, IndexError) as exc:
        raise HTTPException(status_code=503, detail="Decision input safety processing failed") from exc
    session = db if db is not None else AsyncSessionLocal()
    try:
        result = await JevEngine.execute_decision(
            db=session,
            request=payload,
            router_key=router_key,
            request_id=req_id,
            record_log=True,
        )
        return await _secure_outbound(result, request, session, router_key, payload.model)
    except HTTPException:
        raise
    except RouterException as re:
        return JSONResponse(
            status_code=re.status_code,
            content=re.to_openai_dict(request_id=req_id),
            headers=re.retry_headers,
        )
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "message": str(e),
                    "type": "jev_engine_error",
                    "code": "internal_error",
                    "request_id": req_id,
                }
            },
        )
    finally:
        if db is None:
            await _safe_close_session(session)

async def _native_chat_stream(source, model):
    """Use the common UTF-8/SSE collector; expose only newly assembled deltas."""
    from contextlib import aclosing
    from copy import deepcopy
    from app.modules.base import ChatStreamAccumulator
    accumulator = ChatStreamAccumulator()
    previous = {}
    async with aclosing(source):
        async for chunk in source:
            accumulator.feed(chunk)
            if accumulator.error:
                accumulator.response(model)
            state = accumulator.choices.get(0)
            if state:
                old = previous.get(0, {})
                delta = {}
                for key, field in (("content", "content"), ("reasoning", "reasoning_content")):
                    text = "".join(state[key][len(old.get(key, [])):])
                    if text:
                        delta[field] = text
                details = []
                for index, detail in state["reasoning_details"].items():
                    prior = old.get("reasoning_details", {}).get(index, {})
                    changed = {k: (v[len(prior.get(k, "")):] if k in ("thinking", "signature") else v)
                               for k, v in detail.items() if prior.get(k) != v}
                    if changed:
                        details.append({"index": index, **detail} if detail.get("type") in
                                       ("reasoning.text", "reasoning.summary") else
                                       {"type": detail.get("type"), "index": index, **changed})
                if details:
                    delta["reasoning_details"] = details
                calls = []
                for index, call in state["calls"].items():
                    prior = old.get("calls", {}).get(index, {})
                    fn, before = call["function"], prior.get("function", {})
                    change = {"index": index, "function": {k: v[len(before.get(k, "")):]
                              for k, v in fn.items() if v != before.get(k, "")}}
                    for key in ("id", "extra_content"):
                        if call.get(key) and call.get(key) != prior.get(key):
                            change[key] = call[key]
                    if change["function"] or len(change) > 2:
                        calls.append(change)
                if calls:
                    delta["tool_calls"] = calls
                if delta or state["finish"] != old.get("finish"):
                    yield {"choices": [{"delta": delta, "finish_reason": state["finish"]}]}
                previous = deepcopy(accumulator.choices)
            if accumulator.usage is not None:
                yield {"choices": [], "usage": accumulator.usage.model_dump(exclude_unset=True, exclude_none=True)}
            if accumulator.done:
                break
        accumulator.response(model, require_complete=True)


def _anthropic_stop_reason(finish):
    return {"stop": "end_turn", "length": "max_tokens", "tool_calls": "tool_use",
            "function_call": "tool_use", "content_filter": "refusal"}.get(finish, "end_turn")


def _anthropic_usage(usage):
    if usage is None:
        return None
    values = usage.model_dump(exclude_unset=True, exclude_none=True)
    details = values.get("prompt_tokens_details") or {}
    result = {target: details[source] for source, target in (
        ("cached_tokens", "cache_read_input_tokens"),
        ("cache_creation_input_tokens", "cache_creation_input_tokens")) if source in details}
    if "prompt_tokens" in values:
        result["input_tokens"] = values["prompt_tokens"] - sum(value or 0 for value in result.values())
    if "completion_tokens" in values:
        result["output_tokens"] = values["completion_tokens"]
    return result


def _anthropic_payload(resp):
    message = resp.choices[0].message
    content = [{k: v for k, v in detail.items() if k != "index"}
               for detail in message.reasoning_details or []
               if detail.get("type") in ("thinking", "redacted_thinking")]
    if message.content:
        content.append({"type": "text", "text": message.content})
    for call in message.tool_calls or []:
        arguments = json.loads(call.function.arguments)
        if not isinstance(arguments, dict):
            raise ValueError("Upstream tool input must be an object")
        content.append({"type": "tool_use", "id": call.id, "name": call.function.name, "input": arguments})
    return {"id": resp.id, "type": "message", "role": "assistant", "content": content,
            "model": resp.model, "stop_reason": _anthropic_stop_reason(resp.choices[0].finish_reason),
            "stop_sequence": None, "usage": _anthropic_usage(resp.usage)}


def _anthropic_chat_request(body):
    from app.schemas.chat import ToolCall, FunctionCall

    def string(value, label):
        if not isinstance(value, str) or not value:
            raise ValueError(f"{label} must be a non-empty string")
        return value

    def blocks(value, role):
        if isinstance(value, str):
            return [{"type": "text", "text": value}], [], [], []
        if not isinstance(value, list) or not value:
            raise ValueError("Message content must be a string or non-empty block array")
        content, calls, details, results = [], [], [], []
        for part in value:
            if not isinstance(part, dict):
                raise ValueError("Content blocks must be objects")
            kind = part.get("type")
            if kind == "text" and isinstance(part.get("text"), str):
                content.append(dict(part))
            elif kind == "image" and role == "user":
                source = part.get("source")
                if not isinstance(source, dict):
                    raise ValueError("Image source must be an object")
                if source.get("type") == "url":
                    url = string(source.get("url"), "Image URL")
                    if not url.startswith(("https://", "http://")):
                        raise ValueError("Image URL must use HTTP(S)")
                elif source.get("type") == "base64":
                    import base64
                    media = source.get("media_type")
                    if media not in ("image/jpeg", "image/png", "image/gif", "image/webp"):
                        raise ValueError("Unsupported image media type")
                    data = string(source.get("data"), "Image data")
                    base64.b64decode(data, validate=True)
                    url = f"data:{media};base64,{data}"
                else:
                    raise ValueError("Unsupported image source")
                content.append({"type": "image_url", "image_url": {"url": url},
                    **({"cache_control": part["cache_control"]} if "cache_control" in part else {})})
            elif kind == "tool_use" and role == "assistant":
                if not isinstance(part.get("input"), dict):
                    raise ValueError("Tool input must be an object")
                calls.append(ToolCall(id=string(part.get("id"), "Tool ID"), function=FunctionCall(
                    name=string(part.get("name"), "Tool name"), arguments=json.dumps(part["input"])),
                    extra_content={"anthropic": {"cache_control": part["cache_control"]}} if "cache_control" in part else None))
            elif kind == "tool_result" and role == "user":
                result_content = part.get("content", "")
                if isinstance(result_content, list):
                    result_content, _, _, nested = blocks(result_content, "user")
                    if nested:
                        raise ValueError("Nested tool results are not supported")
                elif not isinstance(result_content, str):
                    raise ValueError("Tool result content must be a string or blocks")
                # Keep explicit false distinct from absent tool-result metadata.
                if "is_error" in part and not isinstance(part["is_error"], bool):
                    raise ValueError("is_error must be boolean")
                results.append(ChatMessage(role="tool", tool_call_id=string(part.get("tool_use_id"), "Tool result ID"),
                                           content=result_content, is_error=part.get("is_error"),
                                           cache_control=part.get("cache_control")))
            elif kind == "thinking" and role == "assistant":
                if not isinstance(part.get("thinking"), str) or not isinstance(part.get("signature"), str):
                    raise ValueError("Thinking requires text and an opaque signature")
                details.append(dict(part))
            elif kind == "redacted_thinking" and role == "assistant":
                string(part.get("data"), "Redacted thinking data")
                details.append(dict(part))
            else:
                raise ValueError(f"Unsupported {role} content block: {kind}")
        return content, calls, details, results

    if not isinstance(body, dict):
        raise ValueError("Messages request must be an object")
    model = string(body.get("model"), "model")
    maximum = body.get("max_tokens")
    if type(maximum) is not int or maximum <= 0:
        raise ValueError("max_tokens must be a positive integer")
    raw_messages = body.get("messages")
    if not isinstance(raw_messages, list) or not raw_messages:
        raise ValueError("messages must be a non-empty array")
    if "stream" in body and not isinstance(body["stream"], bool):
        raise ValueError("stream must be boolean")
    messages = []
    if body.get("system"):
        content, _, _, _ = blocks(body["system"], "system")
        messages.append(ChatMessage(role="system", content=content))
    call_ids = set()
    for raw in raw_messages:
        if not isinstance(raw, dict) or raw.get("role") not in ("user", "assistant"):
            raise ValueError("Message role must be user or assistant")
        content, calls, details, results = blocks(raw.get("content"), raw["role"])
        for result in results:
            if result.tool_call_id not in call_ids:
                raise ValueError("Tool result has no preceding tool_use")
        for call in calls:
            if call.id in call_ids:
                raise ValueError("Duplicate tool_use ID")
            call_ids.add(call.id)
        messages.extend(results)
        if content or calls or details:
            messages.append(ChatMessage(role=raw["role"], content=content or None,
                                        tool_calls=calls or None, reasoning_details=details or None))
    tools = body.get("tools")
    converted = None
    names = set()
    if tools is not None:
        if not isinstance(tools, list):
            raise ValueError("tools must be an array")
        converted = []
        for tool in tools:
            if not isinstance(tool, dict) or not isinstance(tool.get("input_schema"), dict):
                raise ValueError("Tool requires an input_schema object")
            name = string(tool.get("name"), "Tool name")
            if name in names:
                raise ValueError("Duplicate tool name")
            names.add(name)
            converted.append({"type": "function", "function": {"name": name, "parameters": tool["input_schema"],
                             **({"description": tool["description"]} if "description" in tool else {})},
                             **({"cache_control": tool["cache_control"]} if "cache_control" in tool else {})})
    choice, parallel = None, None
    if "tool_choice" in body:
        raw = body["tool_choice"]
        if not isinstance(raw, dict) or raw.get("type") not in ("auto", "any", "none", "tool"):
            raise ValueError("Invalid tool_choice")
        if raw["type"] == "tool":
            name = string(raw.get("name"), "Chosen tool name")
            if name not in names:
                raise ValueError("Chosen tool is not declared")
            choice = {"type": "function", "function": {"name": name}}
        else:
            choice = {"auto": "auto", "any": "required", "none": "none"}[raw["type"]]
        if choice != "none" and not names:
            raise ValueError("tool_choice requires tools")
        if "disable_parallel_tool_use" in raw:
            if not isinstance(raw["disable_parallel_tool_use"], bool):
                raise ValueError("disable_parallel_tool_use must be boolean")
            parallel = not raw["disable_parallel_tool_use"]
    thinking = body.get("thinking")
    if thinking is not None:
        if not isinstance(thinking, dict) or thinking.get("type") not in ("enabled", "disabled", "adaptive"):
            raise ValueError("Invalid thinking configuration")
        if thinking["type"] == "enabled":
            budget = thinking.get("budget_tokens")
            if type(budget) is not int or not 1024 <= budget < maximum:
                raise ValueError("Thinking budget must be at least 1024 and below max_tokens")
        if thinking["type"] != "disabled" and choice not in (None, "auto", "none"):
            raise ValueError("Thinking does not support forced tool choice")
    for key in ("temperature", "top_p"):
        if key in body and (type(body[key]) not in (int, float) or not 0 <= body[key] <= 1):
            raise ValueError(f"{key} must be between zero and one")
    stops = body.get("stop_sequences")
    if stops is not None and (not isinstance(stops, list) or any(not isinstance(s, str) for s in stops)):
        raise ValueError("stop_sequences must be strings")
    return ChatCompletionRequest(model=model, messages=messages, max_tokens=maximum,
        stream=body.get("stream", False), stream_options={"include_usage": True},
        temperature=body.get("temperature"), top_p=body.get("top_p"), stop=stops,
        tools=converted, tool_choice=choice, parallel_tool_calls=parallel, thinking=thinking)


def _responses_reasoning_item(detail: dict, item_id: Optional[str] = None) -> dict:
    kind = detail.get("type")
    if kind == "reasoning":
        return {k: v for k, v in detail.items() if k != "index"}
    if kind not in ("reasoning.text", "reasoning.summary") or detail.get("signature") not in (None, ""):
        raise ValueError("Unsupported Responses reasoning detail type or signature")
    field = "text" if kind == "reasoning.text" else "summary"
    if set(detail) - {"type", "id", "index", "format", "signature", field}:
        raise ValueError("Unsupported Responses reasoning detail fields")
    text = detail.get(field)
    if text is not None and not isinstance(text, str):
        raise ValueError("Invalid Responses reasoning text")
    item = {"id": item_id or detail.get("id") or f"rs_{uuid.uuid4().hex[:16]}",
            "type": "reasoning", "summary": []}
    item["content" if field == "text" else "summary"] = [
        {"type": "reasoning_text" if field == "text" else "summary_text", "text": text or ""}]
    return item


def _responses_payload(response: ChatCompletionResponse, response_id: str) -> dict:
    message = response.choices[0].message if response.choices else None
    text = message.content if message else ""
    finish = response.choices[0].finish_reason if response.choices else None
    terminal = "incomplete" if finish == "length" else "completed"
    output = [_responses_reasoning_item(detail) for detail in message.reasoning_details or []] if message else []
    if message and message.reasoning_content and not output:
        output.append({"id": f"rs_{uuid.uuid4().hex[:16]}", "type": "reasoning",
                       "summary": [{"type": "summary_text", "text": message.reasoning_content}]})
    if text or not (message and (message.tool_calls or output)):
        output.append({
            "id": f"msg_{uuid.uuid4().hex[:16]}", "type": "message",
            "status": terminal, "role": "assistant",
            "content": [{"type": "output_text", "text": text or "", "annotations": []}],
        })
    for call in (message.tool_calls or []) if message else []:
        output.append({
            "id": f"fc_{uuid.uuid4().hex[:16]}", "type": "function_call",
            "status": terminal, "call_id": call.id,
            "name": call.function.name, "arguments": call.function.arguments,
            **({"extra_content": call.extra_content} if call.extra_content else {}),
        })
    usage = response.usage
    return {
        "id": response_id,
        "object": "response",
        "created_at": int(time.time()),
        "status": terminal,
        "error": None,
        "incomplete_details": {"reason": "max_output_tokens"} if finish == "length" else None,
        "model": response.model,
        "output": output,
        "output_text": text or "",
        "usage": {target: value for source, value in usage.model_dump(exclude_unset=True, exclude_none=True).items()
                  for target in [{"prompt_tokens": "input_tokens", "completion_tokens": "output_tokens",
                                  "prompt_tokens_details": "input_tokens_details",
                                  "completion_tokens_details": "output_tokens_details"}.get(source, source)]}
                  if usage is not None else None,
        "metadata": {},
    }


async def _responses_event_stream(source: AsyncGenerator[str, None], model: str, response_id: str):
    sequence_number = 0

    def event(kind, **fields):
        nonlocal sequence_number
        payload = {"type": kind, "sequence_number": sequence_number, **fields}
        sequence_number += 1
        return f"event: {kind}\ndata: {json.dumps(payload)}\n\n"

    yield event("response.created", response={"id": response_id, "object": "response", "status": "in_progress", "model": model})
    output = []
    calls = {}
    text_item = None
    text_index = None
    reasoning_items = {}
    reasoning_item = None
    usage = None
    finish = None
    from contextlib import aclosing
    stream = _native_chat_stream(source, model)
    async with aclosing(stream):
        try:
            async for data in stream:
                if data.get("usage"):
                    usage = UsageInfo(**data["usage"])
                choices = data.get("choices") or []
                if choices:
                    finish = choices[0].get("finish_reason") or finish
                delta = choices[0].get("delta") or {} if choices else {}
                details = delta.get("reasoning_details") or []
                reasoning = delta.get("reasoning_content")
                if reasoning and not details:
                    if reasoning_item is None:
                        reasoning_item = {"id": f"rs_{uuid.uuid4().hex[:16]}", "type": "reasoning", "index": -1,
                                          "summary": [{"type": "summary_text", "text": ""}]}
                    reasoning_item["summary"][0]["text"] += reasoning
                    details = [reasoning_item]
                for detail in details:
                    key = detail.get("index", 0)
                    existing = output[reasoning_items[key]] if key in reasoning_items else None
                    detail = _responses_reasoning_item(detail, existing["id"] if existing else None)
                    if key not in reasoning_items:
                        reasoning_items[key] = len(output)
                        item = {"id": detail["id"], "type": "reasoning", "summary": []}
                        output.append(item)
                        yield event("response.output_item.added", output_index=reasoning_items[key], item=item)
                    item = output[reasoning_items[key]]
                    for field, part_event, text_event, index_key in (
                        ("summary", "response.reasoning_summary_part", "response.reasoning_summary_text", "summary_index"),
                        ("content", "response.content_part", "response.reasoning_text", "content_index"),
                    ):
                        for part_index, part in enumerate(detail.get(field) or []):
                            previous = item.get(field) or []
                            old_text = previous[part_index]["text"] if part_index < len(previous) else ""
                            fields = {"output_index": reasoning_items[key], "item_id": item["id"], index_key: part_index}
                            if part_index >= len(previous):
                                yield event(part_event + ".added", **fields, part={"type": part["type"], "text": ""})
                            if not part["text"].startswith(old_text):
                                raise ValueError("Upstream reasoning text changed after streaming")
                            suffix = part["text"][len(old_text):]
                            if suffix:
                                yield event(text_event + ".delta", **fields, delta=suffix)
                    item.update({k: v for k, v in detail.items() if k != "index"})
                    for field in ("summary", "content"):
                        if field in item:
                            item[field] = [dict(part) for part in item[field] or []]
                text = delta.get("content")
                if text:
                    if text_item is None:
                        text_index = len(output)
                        text_item = {"id": f"msg_{uuid.uuid4().hex[:16]}", "type": "message", "status": "in_progress", "role": "assistant", "content": []}
                        output.append(text_item)
                        yield event("response.output_item.added", output_index=text_index, item=text_item)
                        part = {"type": "output_text", "text": "", "annotations": []}
                        yield event("response.content_part.added", item_id=text_item["id"], output_index=text_index, content_index=0, part=part)
                        text_item["content"].append(part)
                    text_item["content"][0]["text"] += text
                    yield event("response.output_text.delta", item_id=text_item["id"], output_index=text_index, content_index=0, delta=text)
                for position, call in enumerate(delta.get("tool_calls") or []):
                    index = call.get("index", position)
                    function = call.get("function") or {}
                    if index not in calls:
                        item = {"id": f"fc_{uuid.uuid4().hex[:16]}", "type": "function_call", "status": "in_progress", "call_id": "", "name": "", "arguments": ""}
                        calls[index] = {"item": item, "output_index": len(output), "added": False}
                        output.append(item)
                    state = calls[index]
                    item = state["item"]
                    if call.get("id"):
                        item["call_id"] = call["id"]
                    if call.get("extra_content"):
                        item["extra_content"] = call["extra_content"]
                    if function.get("name"):
                        item["name"] += function["name"]
                    arguments = function.get("arguments") or ""
                    item["arguments"] += arguments
                    # Wait for identity before exposing a call; early arguments remain buffered.
                    if not state["added"] and item["call_id"] and item["name"]:
                        yield event("response.output_item.added", output_index=state["output_index"], item={**item, "arguments": ""})
                        state["added"] = True
                        arguments = item["arguments"]
                    if state["added"] and arguments:
                        yield event("response.function_call_arguments.delta", item_id=item["id"], output_index=state["output_index"], delta=arguments)
        except (ValueError, TypeError, RouterException, HTTPException):
            yield event("response.failed", response={"id": response_id, "status": "failed", "error": {"type": "upstream_error", "message": "Upstream stream failed or ended before completion"}})
            return
    if any(not state["added"] for state in calls.values()):
        yield event("response.failed", response={"id": response_id, "status": "failed", "error": {"type": "upstream_error", "message": "Function call is missing call_id or name"}})
        return
    for index, item in enumerate(output):
        if item["type"] != "reasoning":
            item["status"] = "incomplete" if finish == "length" else "completed"
        if item["type"] == "reasoning":
            for field, part_event, text_event, index_key in (
                ("summary", "response.reasoning_summary_part", "response.reasoning_summary_text", "summary_index"),
                ("content", "response.content_part", "response.reasoning_text", "content_index"),
            ):
                for part_index, part in enumerate(item.get(field) or []):
                    fields = {"item_id": item["id"], "output_index": index, index_key: part_index}
                    yield event(text_event + ".done", **fields, text=part["text"])
                    yield event(part_event + ".done", **fields, part=part)
        elif item["type"] == "function_call":
            yield event("response.function_call_arguments.done", item_id=item["id"], output_index=index, name=item["name"], arguments=item["arguments"])
        else:
            part = item["content"][0]
            yield event("response.output_text.done", item_id=item["id"], output_index=index, content_index=0, text=part["text"])
            yield event("response.content_part.done", item_id=item["id"], output_index=index, content_index=0, part=part)
        yield event("response.output_item.done", output_index=index, item=item)
    completed = _responses_payload(ChatCompletionResponse(model=model, choices=[ChatCompletionChoice(message=ChatMessage(role="assistant"), finish_reason=finish)], usage=usage), response_id)
    completed["output"] = output
    completed["output_text"] = text_item["content"][0]["text"] if text_item else ""
    yield event("response.incomplete" if finish == "length" else "response.completed", response=completed)



@router.websocket("/responses")
async def responses_websocket(websocket: WebSocket):
    """Responses WebSocket: Bearer auth, per-turn key re-auth, one active turn, real mid-turn cancel."""
    import asyncio as _asyncio
    from contextlib import asynccontextmanager
    from app.services.auth_service import AuthService
    from app.services.api_key_service import ApiKeyService

    async def deny_auth():
        # RFC 6455 close codes are only sent after the handshake completes; closing pre-accept yields HTTP 403.
        await websocket.accept()
        await websocket.close(code=4401, reason="Unauthorized")

    raw = websocket.headers.get("authorization", "")
    if not raw.startswith("Bearer "):
        await deny_auth()
        return
    token = raw[7:].strip()

    async def load_key() -> Optional[RouterApiKey]:
        async with AsyncSessionLocal() as db:
            if AuthService.verify_access_token(token):
                # Admin session token: not a router API key, require a real router key on WS.
                return None
            valid, key_obj, _ = await ApiKeyService.authenticate_key(db, token)
            if not valid or key_obj is None:
                return None
            try:
                _check_key_ip(websocket, key_obj)
            except HTTPException:
                return None
            db.expunge(key_obj)
            return key_obj

    key = await load_key()
    if key is None:
        await deny_auth()
        return
    await websocket.accept()

    def failed_event(message: str, code: str = "invalid_request_error"):
        return {"type": "response.failed", "response": {
            "id": f"resp_{uuid.uuid4().hex[:12]}", "object": "response", "status": "failed",
            "error": {"code": code, "message": message, "type": "invalid_request_error"}}}

    async def run_turn(data: dict, turn_key: RouterApiKey):
        req_id = f"resp_{uuid.uuid4().hex[:16]}"
        body = data.get("response") if isinstance(data.get("response"), dict) else data
        body = {k: v for k, v in body.items() if k != "type"}
        try:
            payload = ResponsesRequest.model_validate(body)
        except ValueError:
            return failed_event("Invalid Responses request")

        session_scope = {
            "type": "http", "headers": [(b"authorization", raw.encode())],
            "method": "POST", "path": "/v1/responses", "query_string": b"", "app": websocket.scope.get("app")}
        ws_req = Request(session_scope)
        # A direct WS call does not enter FastAPI's yield dependencies.
        async with AsyncSessionLocal() as turn_session, asynccontextmanager(get_inference_key_dep)(ws_req, turn_key):
            result = await responses_api(payload, turn_key, turn_session, ws_req, Response())
            if isinstance(result, StreamingResponse):
                async with aclosing(result.body_iterator) as stream:
                    buffer = ""
                    async for chunk in stream:
                        buffer += chunk.decode() if isinstance(chunk, bytes) else chunk
                        while "\n\n" in buffer:
                            frame, buffer = buffer.split("\n\n", 1)
                            data_lines = [ln[5:].lstrip() for ln in frame.splitlines() if ln.startswith("data:")]
                            if not data_lines:
                                continue
                            joined = "\n".join(data_lines).strip()
                            if joined and joined != "[DONE]":
                                try:
                                    obj = json.loads(joined)
                                except ValueError:
                                    return failed_event("Malformed stream frame", "upstream_error")
                                if not isinstance(obj, dict):
                                    return failed_event("Malformed stream frame", "upstream_error")
                                if obj.get("object") == "response" and "type" not in obj:
                                    obj = {**obj, "type": "response.completed" if obj.get("status") == "completed" else "response.incomplete"}
                                if obj.get("type") in ("response.completed", "response.incomplete", "response.failed", "error"):
                                    return obj
                                await websocket.send_json(obj)
                    return failed_event("Stream ended before a terminal event", "upstream_error")
            else:
                body_bytes = result.body if isinstance(result, Response) else json.dumps(result).encode()
                obj = json.loads(body_bytes)
                if isinstance(result, Response) and getattr(result, "status_code", 200) >= 400:
                    err = (obj.get("error") or {}) if isinstance(obj, dict) else {}
                    return failed_event(err.get("message", "Request failed"), str(err.get("code") or "invalid_request_error"))
                elif isinstance(obj, dict) and obj.get("object") == "response":
                    return obj
                else:
                    # Normalize any bare chat completion into a Responses envelope.
                    return _responses_payload(ChatCompletionResponse.model_validate(obj), req_id)

    incoming: _asyncio.Queue = _asyncio.Queue(maxsize=32)
    disconnect = object()

    async def reader():
        try:
            while True:
                message = await websocket.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if incoming.full():
                    await websocket.close(code=4429)
                    return
                incoming.put_nowait(message.get("text"))
        except (WebSocketDisconnect, RuntimeError):
            pass
        await incoming.put(disconnect)

    reader_task = _asyncio.create_task(reader())
    turn_task = pending_read = None
    try:
        while True:
            if pending_read is None:
                pending_read = _asyncio.create_task(incoming.get())
            if turn_task is not None:
                await _asyncio.wait({pending_read, turn_task}, return_when=_asyncio.FIRST_COMPLETED)
                if turn_task.done():
                    finished, turn_task = turn_task, None
                    try:
                        terminal = finished.result()
                    except WebSocketDisconnect:
                        break
                    except Exception:
                        terminal = failed_event("Turn interrupted", "upstream_error")
                    # Release DB and key reservations before advertising the terminal frame.
                    await websocket.send_json(terminal)
                    continue
            try:
                msg = await _asyncio.wait_for(pending_read, timeout=60)
            except _asyncio.TimeoutError:
                break
            pending_read = None
            if msg is disconnect or reader_task.done():
                break
            try:
                frame = json.loads(msg)
                if not isinstance(frame, dict):
                    raise ValueError("object expected")
            except (TypeError, ValueError):
                await websocket.send_json(failed_event("Frames must be JSON objects"))
                continue
            if frame.get("type") == "response.cancel":
                if turn_task is not None:
                    turn_task.cancel()
                    await _asyncio.gather(turn_task, return_exceptions=True)
                    turn_task = None
                    await websocket.send_json({"type": "response.cancelled", "status": "cancelled"})
                continue
            if turn_task is not None:
                await websocket.send_json(failed_event("A response turn is already active on this connection", "turn_in_progress"))
                continue
            turn_key = await load_key()
            if turn_key is None:
                await websocket.close(code=4401)
                break
            turn_task = _asyncio.create_task(run_turn(frame, turn_key))
    finally:
        tasks = [t for t in (reader_task, pending_read, turn_task) if t is not None]
        for task in tasks:
            task.cancel()
        await _asyncio.gather(*tasks, return_exceptions=True)
        try:
            await websocket.close()
        except Exception:
            pass


class _NativeResponsesStream(StreamingResponse):
    def __init__(self, first, events):
        self.events = events
        self.details = request_telemetry.get()

        async def chunks():
            async with aclosing(events):
                yield first
                async for chunk in events:
                    yield chunk

        super().__init__(chunks(), media_type="text/event-stream",
                         headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    async def __call__(self, scope, receive, send):
        # The upstream has already started even if sending HTTP headers fails.
        with request_log_context(self.details):
            async with aclosing(self.events):
                await super().__call__(scope, receive, send)


@router.post("/responses")
@_trace_request
async def responses_api(
    payload: ResponsesRequest,
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
    db: AsyncSession = Depends(get_db),
    request: Request = None,
    response: Response = None,
):
    req_id = f"resp_{uuid.uuid4().hex[:16]}"
    request = request if request is not None else Request({"type": "http", "headers": []})
    response = response if response is not None else Response()
    try:
        from app.services.native_responses_service import NativeResponsesService
        native = await NativeResponsesService.try_execute(db, payload, request, router_key, req_id, dict(request.headers))
        if native is not None:
            if isinstance(native, dict) and native.get("object") == "response":
                return native
            if isinstance(native, tuple) and native[0] == "stream":
                return _NativeResponsesStream(native[1], native[2])
            status_code, content = native
            return JSONResponse(status_code=status_code, content=content)
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"error": {"message": str(exc.detail), "type": "invalid_request_error", "request_id": req_id}})
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content=exc.to_openai_dict(request_id=req_id), headers=exc.retry_headers)
    except (ValueError, KeyError) as exc:
        return JSONResponse(status_code=400, content={"error": {"message": str(exc), "type": "invalid_request_error", "request_id": req_id}})
    try:
        chat_request = payload.to_chat_request()
    except (ValueError, KeyError) as exc:
        return JSONResponse(status_code=400, content={"error": {"message": str(exc), "type": "invalid_request_error", "request_id": req_id}})
    result = await chat_completions(chat_request, request, response, db, router_key)
    if isinstance(result, StreamingResponse):
        return StreamingResponse(
            _responses_event_stream(result.body_iterator, chat_request.model, req_id),
            media_type="text/event-stream", headers=dict(result.headers),
        )
    if isinstance(result, Response):
        return result
    try:
        return _responses_payload(result, req_id)
    except ValueError as exc:
        return JSONResponse(status_code=502, content={"error": {"message": str(exc), "type": "upstream_error", "request_id": req_id}})

async def _anthropic_event_stream(source: AsyncGenerator[str, None], model: str, message_id: str):
    from contextlib import aclosing

    def event(kind, **fields):
        return f"event: {kind}\ndata: {json.dumps({'type': kind, **fields})}\n\n"

    blocks, calls = {}, {}
    finish, usage = None, None
    stream = _native_chat_stream(source, model)
    async with aclosing(stream):
        try:
            yield event("message_start", message={"id": message_id, "type": "message", "role": "assistant",
                "content": [], "model": model, "stop_reason": None, "stop_sequence": None,
                "usage": {"input_tokens": 0, "output_tokens": 0}})
            async for data in stream:
                if data.get("usage") is not None:
                    usage = UsageInfo.model_validate(data["usage"])
                choices = data.get("choices") or []
                if not choices:
                    continue
                finish = choices[0].get("finish_reason") or finish
                delta = choices[0].get("delta") or {}
                for detail in delta.get("reasoning_details") or []:
                    key = ("thinking", detail.get("index", 0))
                    if key not in blocks:
                        blocks[key] = len(blocks)
                        block = {"type": detail["type"], **({"data": detail["data"]} if detail["type"] == "redacted_thinking"
                                 else {"thinking": "", "signature": ""})}
                        yield event("content_block_start", index=blocks[key], content_block=block)
                    for field in ("thinking", "signature"):
                        if detail.get(field):
                            yield event("content_block_delta", index=blocks[key], delta={"type": field+"_delta", field: detail[field]})
                text = delta.get("content")
                if text:
                    if "text" not in blocks:
                        blocks["text"] = len(blocks)
                        yield event("content_block_start", index=blocks["text"], content_block={"type": "text", "text": ""})
                    yield event("content_block_delta", index=blocks["text"], delta={"type": "text_delta", "text": text})
                for call in delta.get("tool_calls") or []:
                    key = ("tool", call["index"])
                    state = calls.setdefault(key, {"id": "", "name": "", "arguments": ""})
                    state["id"] = call.get("id") or state["id"]
                    fn = call.get("function") or {}
                    state["name"] += fn.get("name") or ""
                    arguments = fn.get("arguments") or ""
                    state["arguments"] += arguments
                    if key not in blocks and state["id"] and state["name"]:
                        blocks[key] = len(blocks)
                        yield event("content_block_start", index=blocks[key], content_block={
                            "type": "tool_use", "id": state["id"], "name": state["name"], "input": {}})
                        arguments = state["arguments"]
                    if key in blocks and arguments:
                        yield event("content_block_delta", index=blocks[key], delta={"type": "input_json_delta", "partial_json": arguments})
            for key, call in calls.items():
                if key not in blocks or not isinstance(json.loads(call["arguments"]), dict):
                    raise ValueError("Incomplete upstream tool call")
            for index in blocks.values():
                yield event("content_block_stop", index=index)
            yield event("message_delta", delta={"stop_reason": _anthropic_stop_reason(finish), "stop_sequence": None},
                        usage=_anthropic_usage(usage) or {})
            yield event("message_stop")
        except (ValueError, TypeError, RouterException, HTTPException):
            yield event("error", error={"type": "api_error", "message": "Upstream stream failed or ended before completion"})


@router.post("/messages/count_tokens")
async def anthropic_count_tokens(
    request: Request,
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
):
    """Local tokenizer estimate only; never dispatches a generation or bills a model."""
    from app.compression.tokenizer import count_messages_tokens
    try:
        payload = await request.json()
        if not isinstance(payload, dict):
            raise ValueError("invalid body")
        chat = _anthropic_chat_request(payload)
    except (ValueError, TypeError, KeyError):
        return JSONResponse(status_code=400, content={"type": "error", "error": {
            "type": "invalid_request_error", "message": "Invalid Messages request"}})
    tokens = count_messages_tokens(chat.messages)
    if chat.tools:
        tokens += count_messages_tokens([{"role": "user", "content": json.dumps(chat.tools, ensure_ascii=False)}])
    return {"input_tokens": int(tokens), "estimated": True}


@router.post("/messages")
async def anthropic_messages_inbound(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
    router_key: Optional[RouterApiKey] = Depends(get_inference_key_dep),
):
    try:
        req = _anthropic_chat_request(await request.json())
    except (ValueError, TypeError, KeyError):
        return JSONResponse(status_code=400, content={"type": "error", "error": {
            "type": "invalid_request_error", "message": "Invalid Messages request"}})
    try:
        resp = await chat_completions(req, request, response, db, router_key)
        if isinstance(resp, StreamingResponse):
            return StreamingResponse(_anthropic_event_stream(resp.body_iterator, req.model, f"msg_{uuid.uuid4().hex[:16]}"),
                media_type="text/event-stream", headers={k: v for k, v in resp.headers.items() if k.lower() != "content-length"})
        if isinstance(resp, JSONResponse):
            data = json.loads(resp.body)
            error = data.get("error", {})
            return JSONResponse(status_code=resp.status_code, headers={k: v for k, v in resp.headers.items()
                if k.lower() != "content-length"}, content={"type": "error", "error": {
                "type": _anthropic_error_type(resp.status_code), "message": error.get("message", "Request failed")}})
        if isinstance(resp, Response):
            return resp
        return _anthropic_payload(resp)
    except HTTPException as exc:
        return JSONResponse(status_code=exc.status_code, content={"type": "error", "error": {
            "type": _anthropic_error_type(exc.status_code), "message": str(exc.detail)}})
    except RouterException as exc:
        return JSONResponse(status_code=exc.status_code, content={"type": "error", "error": {
            "type": _anthropic_error_type(exc.status_code), "message": exc.message}})
    except Exception:
        logger.exception("Native Messages response failed")
        return JSONResponse(status_code=502, content={"type": "error", "error": {
            "type": "api_error", "message": "Upstream Messages response is invalid"}})


def _anthropic_error_type(status_code):
    return {400: "invalid_request_error", 401: "authentication_error", 403: "permission_error",
            404: "not_found_error", 413: "request_too_large", 422: "invalid_request_error",
            429: "rate_limit_error", 529: "overloaded_error"}.get(status_code, "api_error")
