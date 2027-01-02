import asyncio
from contextlib import aclosing
import hashlib
import json
import math
import random
import time
import uuid
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple, Set
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload
from app.core.database import AsyncSessionLocal, _safe_close_session
from app.models.entities import (
    Provider,
    ProviderCredential,
    DiscoveredModel,
    RoutingProfile,
    RoutingCandidate,
    RouterApiKey,
)
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatCompletionChoice,
    ChatMessage,
    UsageInfo,
)
from app.core.errors import RouterException, ErrorCategory
from app.core.config import settings
from app.core.circuit_breaker import circuit_breaker, CredentialStatus
from app.core.crypto import decrypt_secret
from app.adapters.factory import get_adapter
from app.services.proxy_service import ProxyService
from app.services.credential_service import CredentialService
from app.services.routing_service import RoutingService
from app.services.log_service import LogService
from app.services.log_service import _active_dispatch


class _StreamUsage:
    """Client/log fallback only. Quotas still use confirmed upstream usage."""
    def __init__(self, request):
        self.prompt = max(1, sum(len(m.content or '') for m in request.messages) // 3)
        self.characters = 0
        self.reported = None
        self.done = False

    def add(self, delta):
        if self.reported is not None:
            return
        for key in ('content', 'reasoning_content', 'reasoning'):
            value = delta.get(key)
            if isinstance(value, str):
                self.characters += len(value)
        for call in delta.get('tool_calls') or []:
            self.add_function(call.get('function'))
        if delta.get('function_call'):
            self.add_function(delta['function_call'])

    def add_function(self, fn):
        if fn:
            self.characters += sum(len(fn[key]) for key in ('name', 'arguments') if isinstance(fn.get(key), str))

    @property
    def completion(self):
        if self.reported is not None:
            return self.reported
        # ponytail: same character estimate as the prompt; never count SSE frames as tokens.
        return max(1, self.characters // 3)

    def fallback(self, req_id, model):
        usage = dict(prompt_tokens=self.prompt, completion_tokens=self.completion,
                     total_tokens=self.prompt + self.completion)
        data = dict(id=req_id, object='chat.completion.chunk', created=int(time.time()),
                    model=model, choices=[], usage=usage)
        return f'data: {json.dumps(data)}\n\n'


class RoutingEngine:
    _round_robin_indices: Dict[str, int] = {}
    # ponytail: one cursor per worker, like the circuit breaker; share storage if workers scale out.
    _profile_positions: dict[tuple, tuple] = {}

    @staticmethod
    def _uses_profile_chain(provider):
        return (getattr(provider, 'adapter_type', None) == 'custom_module'
                and (getattr(provider, 'configuration', None) or {}).get('module_id') in {
                    'codex_cli', 'agy_cli', 'grok_builder_cli', 'chatgpt_web', 'qoder',
                })

    @classmethod
    def _profile_chain(cls, scope, items, rank):
        """Stay on the current profile; only consuming a fallback advances the cursor."""
        cursor = cls._profile_positions.get(scope, ())
        # Keep the position even when the current profile is filtered out by cooldown.
        ordered = sorted(items, key=lambda item: (rank(item) < cursor, rank(item)))
        for item in ordered:
            # An older in-flight request must not rewind a concurrent failover.
            if cls._profile_positions.get(scope, ()) == cursor:
                cursor = cls._profile_positions[scope] = rank(item)
            yield item

    @staticmethod
    def _credential_rank(cred):
        return cred.priority, -cred.weight, cred.id

    @staticmethod
    def _apply_session_affinity(cands, request, router_key=None, *, protocol='chat'):
        explicit = getattr(request, 'prompt_cache_key', None) if request is not None else None
        if not explicit or len(cands) < 2:
            return cands
        from app.routing.cache_affinity import session_affinity
        provider = cands[0][0].provider
        model_id = cands[0][1].provider_model_id
        creds = session_affinity.resolve(
            router_key_id=getattr(router_key, 'id', None), provider_id=provider.id,
            model_id=model_id, protocol=protocol, session_key=explicit,
            candidates=[pair[0] for pair in cands])
        rank = {id(c): i for i, c in enumerate(creds)}
        return sorted(cands, key=lambda pair: rank.get(id(pair[0]), len(rank)))

    @staticmethod
    def _bind_session_affinity(cred, model_obj, request, router_key, protocol='chat'):
        explicit = getattr(request, 'prompt_cache_key', None) if request is not None else None
        if not explicit:
            return
        from app.routing.cache_affinity import session_affinity
        session_affinity.bind(
            router_key_id=getattr(router_key, 'id', None), provider_id=cred.provider_id,
            model_id=model_obj.provider_model_id, protocol=protocol, session_key=explicit,
            credential_id=cred.id)

    @classmethod
    def _direct_attempts(cls, candidates, request=None, router_key=None):
        provider = candidates[0][0].provider
        if cls._uses_profile_chain(provider) and all(model.provider_id == provider.id for _, model in candidates):
            return cls._profile_chain((provider.id, None), candidates, lambda pair: cls._credential_rank(pair[0]))
        bound = cls._apply_session_affinity(candidates, request, router_key)
        has_session = bool(getattr(request, 'prompt_cache_key', None)) if request is not None else False
        if request is not None and len(bound) > 1 and not (has_session and bound[0][0].id != candidates[0][0].id):
            from app.routing.cache_affinity import apply_prompt_cache_affinity
            bound, _ = apply_prompt_cache_affinity(bound, request)
        return bound

    @classmethod
    def _pool_attempts(cls, provider, creds, credential_id, group, request=None, router_key=None, model_obj=None):
        if credential_id is None and cls._uses_profile_chain(provider):
            return cls._profile_chain((provider.id, group), creds, cls._credential_rank)
        if request is not None and getattr(request, 'prompt_cache_key', None) and len(creds) > 1:
            from app.routing.cache_affinity import session_affinity
            creds = session_affinity.resolve(
                router_key_id=getattr(router_key, 'id', None), provider_id=provider.id,
                model_id=getattr(model_obj, 'provider_model_id', '') or '', protocol='chat',
                session_key=request.prompt_cache_key, candidates=creds)
        return iter(creds)

    _last_choice_reasons: list = []
    _adaptive_samples: dict = {}  # (cred_id, model_key, proto) -> [(t, failed, ttft_ms)]
    _ADAPTIVE_WINDOW_S = 1800.0

    @classmethod
    def _adaptive_quality(cls, cred_id, model_key, proto) -> tuple:
        now = time.monotonic()
        samples = [(t, f, tt) for (t, f, tt) in cls._adaptive_samples.get((cred_id, model_key, proto), [])
                   if now - t <= cls._ADAPTIVE_WINDOW_S]
        cls._adaptive_samples[(cred_id, model_key, proto)] = samples[-50:]
        if len(samples) < 3:
            # Insufficient comparable sample: never penalize with invented zero error/TTFT.
            return (0.0, 0.0)
        failed = sum(1 for _, f, _ in samples if f)
        ttf_ts = [tt for _, f, tt in samples if not f and tt is not None]
        ttft_med = sorted(ttf_ts)[len(ttf_ts) // 2] if ttf_ts else None
        # Normalize TTFT softly against a 10s reference; weight is secondary to load/error rate.
        ttft_norm = min(1.0, (ttft_med or 0.0) / 10000.0) if ttft_med is not None else 0.5
        return (round(failed / len(samples), 3), round(ttft_norm, 3))

    @classmethod
    def _record_adaptive_outcome(cls, cred_id, model_key, proto, failed: bool, ttft_ms=None):
        cls._adaptive_samples.setdefault((cred_id, model_key, proto), []).append(
            (time.monotonic(), bool(failed), ttft_ms if isinstance(ttft_ms, (int, float)) else None))
        if len(cls._adaptive_samples) > 5000:
            cls._adaptive_samples.clear()

    @classmethod
    def _route_credentials(cls, profile, candidate, creds, request=None, router_key=None):
        if cls._uses_profile_chain(candidate.provider):
            return cls._pool_attempts(candidate.provider, creds, candidate.credential_id, candidate.credential_group,
                                      request, router_key, candidate.model)
        if request is not None and getattr(request, 'prompt_cache_key', None) and len(creds) > 1 and not profile.randomize_keys:
            return [pair[0] for pair in cls._apply_session_affinity(
                [(c, candidate.model) for c in creds], request, router_key)]
        if len(creds) > 1:
            if request is not None and getattr(profile, 'strategy', 'priority') == 'cache-optimized':
                from app.routing.cache_affinity import apply_prompt_cache_affinity
                pairs, _ = apply_prompt_cache_affinity([(cred, candidate.model) for cred in creds], request)
                return [cred for cred, _ in pairs]
            if getattr(profile, 'strategy', 'priority') == 'adaptive':
                from app.core.admission import admission
                model_key = (candidate.model.provider_model_id if candidate.model is not None else None)
                proto = 'stream' if (request is not None and getattr(request, 'stream', False)) else 'chat'

                def score(cred):
                    active, recent = admission.load('credential', cred.id)
                    err_rate, ttft_norm = cls._adaptive_quality(cred.id, model_key, proto)
                    return (getattr(cred, 'priority', 0), active, err_rate, recent, ttft_norm, cred.id)
                ordered = sorted(creds, key=score)
                cls._last_choice_reasons.append({
                    'strategy': 'adaptive', 'chosen_credential_id': ordered[0].id if ordered else None,
                    'reason': 'priority_then_least_loaded', 'candidates': [
                        {'credential_id': c.id, 'active': admission.load('credential', c.id)[0]}
                        for c in ordered[:8]],
                })
                return ordered
            if profile.randomize_keys:
                creds = list(creds)
                random.shuffle(creds)
        return creds

    @classmethod
    async def _judge_credential(cls, db, profile):
        provider = profile.judge_provider
        cid, group = profile.judge_credential_id, profile.judge_credential_group
        creds = await cls._candidate_credentials(db, provider, profile.judge_model,
                                                 credential_id=cid, credential_group=group)
        return next(cls._pool_attempts(provider, creds, cid, group), None)

    @staticmethod
    def _eligible(provider, model_obj, cred):
        return bool(provider and provider.enabled and model_obj and model_obj.enabled
                    and model_obj.available and model_obj.provider_id == provider.id
                    and cred and cred.enabled and cred.provider_id == provider.id
                    and circuit_breaker.proxy_available(getattr(cred, 'proxy_id', None),
                                                       getattr(cred, 'id', None), getattr(provider, 'id', None))
                    and circuit_breaker.is_available(cred.id, model_obj.provider_model_id)[0])

    @classmethod
    async def _candidate_credentials(cls, db, provider, model_obj, *, credential_id=None, credential_group=None,
                                     explain_unavailable=False, request=None):
        if not provider or not model_obj or not provider.enabled or not model_obj.enabled or not model_obj.available:
            return []
        query = select(ProviderCredential).options(selectinload(ProviderCredential.proxy), selectinload(ProviderCredential.provider)).where(
            ProviderCredential.provider_id == provider.id)
        if credential_id is not None:
            query = query.where(ProviderCredential.id == credential_id)
        if credential_group:
            query = query.where(ProviderCredential.group_name == credential_group)
        query = query.order_by(ProviderCredential.priority.asc(), ProviderCredential.weight.desc(), ProviderCredential.id.asc())
        credentials = list((await db.execute(query)).scalars().all())
        available = [c for c in credentials if cls._eligible(provider, model_obj, c)]
        if available:
            from app.services.model_discovery_service import ModelDiscoveryService
            available = await ModelDiscoveryService.filter_model_profiles(db, model_obj, available, request=request)
        if not available:
            cls._raise_terminal_freebuff_block(provider, [c for c in credentials if c.enabled])
            if explain_unavailable:
                raise cls._unavailable_pool(credentials, model_obj.provider_model_id)
        return available

    @staticmethod
    def _unavailable_pool(credentials, model_id):
        enabled = [cred for cred in credentials if cred.enabled]
        proxy_err = next((pe for pe in (
            circuit_breaker.proxy_error(getattr(c, 'proxy_id', None), getattr(c, 'id', None), getattr(c, 'provider_id', None))
            for c in enabled) if pe is not None), None)
        if proxy_err is not None and all(circuit_breaker.proxy_error(getattr(c, 'proxy_id', None), getattr(c, 'id', None), getattr(c, 'provider_id', None)) is not None for c in enabled):
            return proxy_err
        if not enabled:
            return RouterException('No enabled credentials are configured for this candidate',
                                   ErrorCategory.MODEL_NOT_FOUND, status_code=503)
        blocked = [circuit_breaker.availability_error(cred.id, model_id) for cred in enabled]
        # Prefer a recoverable pool member over permanently invalid keys; never invent an auth failure.
        for category in (ErrorCategory.RATE_LIMIT, ErrorCategory.UPSTREAM_5XX, ErrorCategory.TIMEOUT,
                         ErrorCategory.AUTH_ERROR, ErrorCategory.MODEL_NOT_FOUND):
            matches = [error for error in blocked if error is not None and error.category == category]
            if matches:
                return min(matches, key=lambda error: error.retry_after if error.retry_after is not None else float('inf'))
        return RouterException('No available credentials for this candidate', ErrorCategory.MODEL_NOT_FOUND, status_code=503)

    @staticmethod
    def _record_dispatch_failure(cred, model_obj, error):
        quota = {key: getattr(error, key) for key in ('quota_scope', 'quota_project', 'quota_limits')
                 if getattr(error, key, None) is not None}
        circuit_breaker.record_failure(cred.id, error.category, error.retry_after, error.message,
                                       model_obj.provider_model_id, **quota)

    @classmethod
    async def _persist_dispatch_failure(cls, cred, model_obj, error):
        proxy_id = getattr(cred, 'proxy_id', None)
        if getattr(error, 'reason', None) == 'PROXY_ERROR' and proxy_id is not None:
            # A broken transport route is not an invalid upstream credential; scope to route first.
            circuit_breaker.record_proxy_failure(proxy_id, error.retry_after or 60.0,
                                                 credential_id=getattr(cred, 'id', None),
                                                 provider_id=getattr(cred, 'provider_id', None),
                                                 reason=error.reason)
        else:
            cls._record_dispatch_failure(cred, model_obj, error)
        await circuit_breaker.flush()
        if getattr(error, 'reason', None) == 'MODEL_RESTRICTED':
            try:
                from app.services.model_discovery_service import ModelDiscoveryService
                await ModelDiscoveryService.restrict_model_profile(cred.id, model_obj.provider_model_id)
            except Exception:
                logger.exception("Could not record restricted model profile")

    @staticmethod
    def _route_timeout(req_id):
        return RouterException('Routing profile deadline exhausted; no further fallback was dispatched',
                               ErrorCategory.TIMEOUT, status_code=504, request_id=req_id)

    @staticmethod
    def _raise_terminal_freebuff_block(provider, credentials):
        if not credentials or getattr(provider, 'adapter_type', None) != 'custom_module' or (getattr(provider, 'configuration', None) or {}).get('module_id') != 'freebuff':
            return
        states = [circuit_breaker.get_status(c.id) for c in credentials]
        messages = {f'Freebuff blocked access for this account or region: {reason}'
                    for reason in ('banned', 'country_blocked', 'region_locked', 'access_blocked')}
        if all(s['status'] == CredentialStatus.INVALID and s.get('last_error') in messages for s in states):
            # Preserve only already-sanitized module refusals; never echo arbitrary cached provider text.
            message = states[0]['last_error'] if len({s['last_error'] for s in states}) == 1 else 'Freebuff blocked access for this account or region'
            raise RouterException(message, ErrorCategory.AUTH_ERROR, status_code=403,
                                  upstream_status=403, replay_safe=False)

    @staticmethod
    def _reserve_credential(cred, request, model_obj):
        from app.core.admission import admission
        from app.compression.tokenizer import count_messages_tokens
        prompt_tokens = count_messages_tokens(request.messages)
        output_tokens = request.get_effective_max_tokens()
        if cred.tpm_limit is not None and output_tokens is None:
            output_tokens = model_obj.max_output_tokens
            if output_tokens is None:
                # Bound unknown provider output instead of reserving only the prompt.
                output_tokens = cred.tpm_limit - prompt_tokens
            if output_tokens <= 0:
                raise RouterException('Local TPM budget cannot cover an output token', ErrorCategory.RATE_LIMIT,
                    status_code=429, retry_after=60, raw_error={'local_admission': True})
            request = request.model_copy(update={'max_tokens': output_tokens})
        reservation = admission.reserve('credential', cred.id, rpm=cred.rpm_limit, tpm=cred.tpm_limit,
            concurrency=cred.max_concurrency, tokens=prompt_tokens + (output_tokens or 0))
        return reservation, request

    @classmethod
    async def _reserve_with_queue(cls, cred, request, model_obj, wait_seconds):
        """Short FIFO wait only for local concurrency saturation; everything else fails immediately."""
        from app.core.admission import admission
        deadline = time.monotonic() + wait_seconds
        with admission.queue_slot(cred.id) as allowed:
            if not allowed:
                return cls._reserve_credential(cred, request, model_obj)
            while True:
                try:
                    return cls._reserve_credential(cred, request, model_obj)
                except RouterException as exc:
                    message = (exc.message or "").lower()
                    if (exc.raw_error or {}).get("local_admission") is not True or "concurrency" not in message:
                        raise
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise
                    await asyncio.sleep(min(0.05, remaining))

    @staticmethod
    def _admission_queue_seconds() -> float:
        import os
        try:
            return max(0.0, min(5.0, float(os.getenv("MYAIROUTER_ADMISSION_QUEUE_SECONDS", "0") or 0)))
        except ValueError:
            return 0.0

    @classmethod
    async def _reserve_dispatch(cls, cred, provider, model_obj, request, wait_seconds: float = 0.0):
        from app.services.audio_service import is_speech_model, is_transcription_model
        if getattr(model_obj, 'model_type', None) == 'tts' or is_speech_model(
                model_obj.provider_model_id, getattr(model_obj, 'supported_endpoints', ())):
            raise RouterException('TTS models require /v1/audio/speech, not chat/completions',
                                  ErrorCategory.INVALID_REQUEST, status_code=400)
        if getattr(model_obj, 'model_type', None) == 'audio' or is_transcription_model(
                model_obj.provider_model_id, getattr(model_obj, 'supported_endpoints', ())):
            raise RouterException('Audio models require /v1/audio/transcriptions with a file, not chat/completions',
                                  ErrorCategory.INVALID_REQUEST, status_code=400)
        # Reject native history before charging quota or dispatching to a lossy adapter.
        wire = getattr(provider, 'adapter_type', '')
        module = (getattr(provider, 'configuration', None) or {}).get('module_id')
        from urllib.parse import urlparse
        from app.schemas.chat import openrouter_reasoning_details
        if wire in ('openai', 'generic_openai', 'openrouter') and urlparse(getattr(provider, 'base_url', '') or '').hostname in ('openrouter.ai', 'api.kilo.ai'):
            try:
                request = request.model_copy(update={'messages': [message.model_copy(update={
                    'reasoning_details': openrouter_reasoning_details(message.reasoning_details),
                }) if message.reasoning_details else message for message in request.messages]})
            except ValueError as exc:
                raise RouterException(str(exc), ErrorCategory.INVALID_REQUEST, status_code=400) from exc
        supported = ({'thinking', 'redacted_thinking'} if wire == 'anthropic' else
                     {'reasoning'} if wire == 'custom_module' and module in ('codex_cli', 'grok_builder_cli') else set())
        if any(detail.get('type') in {'reasoning', 'thinking', 'redacted_thinking'} - supported
               for message in request.messages for detail in message.reasoning_details or []):
            raise RouterException('Selected adapter cannot preserve native reasoning history',
                                  ErrorCategory.INVALID_REQUEST, status_code=400)
        if wire != 'anthropic' and (any(message.is_error is not None or message.cache_control is not None
                or isinstance(message.content, list) and any(part.get('cache_control') is not None for part in message.content)
                or any((call.extra_content or {}).get('anthropic') for call in message.tool_calls or [])
                for message in request.messages) or any(tool.get('cache_control') is not None for tool in request.tools or [])):
            raise RouterException('Selected adapter cannot preserve Anthropic history/cache metadata',
                                  ErrorCategory.INVALID_REQUEST, status_code=400)
        from app.services.quota_service import QuotaService
        from app.services.log_service import request_telemetry
        queue_waited_ms = None
        queue_outcome = None
        if wait_seconds > 0:
            q_t0 = time.perf_counter()
            try:
                reservation, request = await cls._reserve_with_queue(cred, request, model_obj, wait_seconds)
                queue_waited_ms = round((time.perf_counter() - q_t0) * 1000, 2)
                queue_outcome = "granted"
            except BaseException as q_exc:
                queue_waited_ms = round((time.perf_counter() - q_t0) * 1000, 2)
                queue_outcome = "cancelled" if isinstance(q_exc, asyncio.CancelledError) else (
                    "timeout" if isinstance(q_exc, (TimeoutError, asyncio.TimeoutError)) else "refused")
                details = request_telemetry.get()
                if details is not None:
                    details["admission_queue"] = {"credential_id": getattr(cred, 'id', None),
                                                  "wait_ms": queue_waited_ms, "outcome": queue_outcome}
                raise
            details = request_telemetry.get()
            if details is not None and queue_waited_ms is not None:
                details["admission_queue"] = {"credential_id": getattr(cred, 'id', None),
                                              "wait_ms": queue_waited_ms, "outcome": queue_outcome}
        # Quota reservation is only taken AFTER a local concurrency slot is actually available.
        try:
            quota, request = await QuotaService.reserve_dispatch(provider, model_obj, request, credential=cred)
        except BaseException:
            if wait_seconds > 0:
                reservation.finish(0)
            raise
        try:
            if wait_seconds <= 0:
                reservation, request = cls._reserve_credential(cred, request, model_obj)
            return reservation, request, quota
        except BaseException:
            if quota is not None:
                await quota.finish(dispatched=False)
            raise

    @staticmethod
    def _dispatch_timeout(timeout):
        timeout = settings.DEFAULT_TIMEOUT_SECONDS if timeout is None else timeout
        if (not isinstance(timeout, (int, float)) or isinstance(timeout, bool)
                or not math.isfinite(timeout) or timeout <= 0):
            raise RouterException('Dispatch timeout must be positive and finite', ErrorCategory.INVALID_REQUEST)
        return timeout

    @classmethod
    def _dispatch_deadline(cls, timeout):
        return time.monotonic() + cls._dispatch_timeout(timeout)

    @staticmethod
    async def _pause_retry(error, attempt, deadline):
        delay = min(2.0, 0.25 * 2**attempt) * random.uniform(0.5, 1.0)
        retry_after = error.retry_after
        if (isinstance(retry_after, (int, float)) and not isinstance(retry_after, bool)
                and math.isfinite(retry_after) and retry_after > 0):
            delay = max(delay, retry_after)
        if delay >= deadline - time.monotonic():
            return False
        await asyncio.sleep(delay)
        return time.monotonic() < deadline

    @classmethod
    async def _dispatch_chat(cls, adapter, cred, provider, model_obj, *, retry_count=0, **kwargs):
        if not isinstance(retry_count, int) or isinstance(retry_count, bool) or not 0 <= retry_count <= 10:
            raise RouterException('retry_count must be between 0 and 10', ErrorCategory.INVALID_REQUEST)
        router_key = kwargs.pop('router_key', None)
        deadline = cls._dispatch_deadline(kwargs.get('timeout'))
        request = kwargs['request']
        for attempt in range(retry_count + 1):
            if time.monotonic() >= deadline:
                raise cls._route_timeout(None)
            if not cls._eligible(provider, model_obj, cred):
                raise (circuit_breaker.availability_error(cred.id, model_obj.provider_model_id)
                       or RouterException('Credential/provider/model unavailable', ErrorCategory.MODEL_NOT_FOUND, status_code=503))
            queue_wait = min(cls._admission_queue_seconds(), max(0.0, deadline - time.monotonic()))
            reservation, kwargs['request'], quota = (
                await cls._reserve_dispatch(cred, provider, model_obj, kwargs['request'], wait_seconds=queue_wait)
                if queue_wait > 0 else
                await cls._reserve_dispatch(cred, provider, model_obj, kwargs['request']))
            dispatch = LogService.start_dispatch(provider, model_obj, kwargs['request'], stream=False, credential=cred)
            dispatch_started = time.perf_counter()
            actual_usage, dispatched = None, False
            try:
                if time.monotonic() >= deadline:
                    raise cls._route_timeout(None)
                _dtok = _active_dispatch.set(dispatch)
                try:
                    async with asyncio.timeout(max(0, deadline - time.monotonic())):
                        dispatched = True
                        response = await adapter.chat_completions(**kwargs)
                        LogService.mark_dispatch(dispatch, 'terminal')
                finally:
                    try:
                        _active_dispatch.reset(_dtok)
                    except ValueError:
                        _active_dispatch.set(None)
                if getattr(kwargs['request'], '_upstream_submission_started', False):
                    object.__setattr__(request, '_upstream_submission_started', True)
                actual_usage = response.usage.model_dump(exclude_unset=True) if response.usage else None
                LogService.dispatch_usage(dispatch, actual_usage)
                _lat_ms = (time.perf_counter() - dispatch_started) * 1000
                LogService.finish_dispatch(dispatch, 'SUCCESS', _lat_ms)
                if request is not None and getattr(request, 'stream', False) or True:
                    cls._record_adaptive_outcome(cred.id, model_obj.provider_model_id, 'chat', False, None)
                reservation.finish(response.usage.total_tokens if response.usage else None)
                circuit_breaker.record_success(cred.id, model_obj.provider_model_id)
                cls._bind_session_affinity(cred, model_obj, request, router_key, 'chat')
                await circuit_breaker.flush()
                return response
            except Exception as e:
                error = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                LogService.finish_dispatch(dispatch, 'FAILED', (time.perf_counter() - dispatch_started) * 1000, error)
                if dispatched and error.category in (ErrorCategory.UPSTREAM_5XX, ErrorCategory.NETWORK_ERROR, ErrorCategory.RATE_LIMIT):
                    cls._record_adaptive_outcome(cred.id, model_obj.provider_model_id, 'chat', True)
                if getattr(kwargs['request'], '_upstream_submission_started', False):
                    error.replay_safe = False
                if not dispatched or attempt >= retry_count or not error.is_retryable or error.category == ErrorCategory.RATE_LIMIT:
                    if dispatched:
                        await cls._persist_dispatch_failure(cred, model_obj, error)
                    raise error
            finally:
                reservation.finish()
                if quota is not None:
                    await quota.finish(actual_usage, success=dispatch is not None and dispatch.get('status') == 'SUCCESS', dispatched=dispatched)
                if dispatch is not None and dispatch.get('status') == 'RUNNING':
                    LogService.finish_dispatch(dispatch, 'CANCELLED', (time.perf_counter() - dispatch_started) * 1000)
            if not await cls._pause_retry(error, attempt, deadline):
                await cls._persist_dispatch_failure(cred, model_obj, error)
                raise error

    @classmethod
    async def _dispatch_stream(cls, adapter, cred, provider, model_obj, *, retry_count=0, idle_timeout=None,
                               stream_usage=None, **kwargs):
        if not isinstance(retry_count, int) or isinstance(retry_count, bool) or not 0 <= retry_count <= 10:
            raise RouterException('retry_count must be between 0 and 10', ErrorCategory.INVALID_REQUEST)
        router_key = kwargs.pop('router_key', None)
        deadline = cls._dispatch_deadline(kwargs.get('timeout'))
        idle_timeout = cls._dispatch_timeout(kwargs.get('timeout') if idle_timeout is None else idle_timeout)
        kwargs['timeout'] = idle_timeout
        for attempt in range(retry_count + 1):
            if time.monotonic() >= deadline:
                raise cls._route_timeout(None)
            if not cls._eligible(provider, model_obj, cred):
                raise (circuit_breaker.availability_error(cred.id, model_obj.provider_model_id)
                       or RouterException('Credential/provider/model unavailable', ErrorCategory.MODEL_NOT_FOUND, status_code=503))
            queue_wait = min(cls._admission_queue_seconds(), max(0.0, deadline - time.monotonic()))
            reservation, kwargs['request'], quota = (
                await cls._reserve_dispatch(cred, provider, model_obj, kwargs['request'], wait_seconds=queue_wait)
                if queue_wait > 0 else
                await cls._reserve_dispatch(cred, provider, model_obj, kwargs['request']))
            started = terminal = progress_started = False
            dispatch = LogService.start_dispatch(provider, model_obj, kwargs['request'], stream=True, credential=cred)
            dispatch_started = time.perf_counter()
            actual_tokens = None
            actual_usage, dispatched = None, False
            try:
                if time.monotonic() >= deadline:
                    raise cls._route_timeout(None)
                _dtok = _active_dispatch.set(dispatch)
                try:
                    async with aclosing(adapter.stream_chat(**kwargs)) as source:
                        while True:
                            try:
                                if time.monotonic() >= deadline:
                                    raise TimeoutError
                                async with asyncio.timeout(max(0, deadline - time.monotonic())):
                                    dispatched = True
                                    chunk = await anext(source)
                                    LogService.mark_dispatch(dispatch, 'first_chunk')
                            except StopAsyncIteration:
                                break
                            if time.monotonic() >= deadline:
                                raise TimeoutError
                            done = False
                            for frame in chunk.replace('\r\n', '\n').split('\n\n'):
                                data_lines = [line[5:].lstrip(' ') for line in frame.split('\n') if line.startswith('data:')]
                                if not data_lines:
                                    continue
                                payload = '\n'.join(data_lines).strip()
                                if payload == '[DONE]':
                                    terminal = True
                                    done = True
                                    LogService.mark_dispatch(dispatch, 'terminal')
                                    if stream_usage is not None:
                                        stream_usage.done = True
                                    LogService.finish_dispatch(dispatch, 'SUCCESS', (time.perf_counter() - dispatch_started) * 1000)
                                    continue
                                try:
                                    data = json.loads(payload)
                                except ValueError:
                                    raise RouterException('Invalid upstream SSE JSON', ErrorCategory.UPSTREAM_5XX)
                                if data.get('error'):
                                    from app.core.errors import normalize_upstream_error
                                    err = data['error']
                                    code = err.get('code') if isinstance(err, dict) else None
                                    raise normalize_upstream_error(status_code=code if isinstance(code, int) else 502, response_body=data)
                                if data.get('usage'):
                                    usage = data['usage']
                                    actual_usage = usage
                                    if stream_usage is not None:
                                        stream_usage.prompt = usage.get('prompt_tokens', stream_usage.prompt)
                                        stream_usage.reported = usage.get('completion_tokens', stream_usage.completion)
                                    LogService.dispatch_usage(dispatch, usage)
                                    actual_tokens = usage.get('total_tokens', usage.get('prompt_tokens', 0) + usage.get('completion_tokens', 0))
                                for choice in data.get('choices', []):
                                    delta = choice.get('delta') or {}
                                    if stream_usage is not None:
                                        stream_usage.add(delta)
                                    progress = (any(delta.get(key) for key in ('content', 'reasoning_content', 'reasoning'))
                                        or any(any(detail.get(key) for key in ('text', 'thinking', 'summary', 'data', 'signature', 'encrypted_content'))
                                               for detail in delta.get('reasoning_details') or [])
                                        or any(any((call.get('function') or {}).get(key) for key in ('name', 'arguments'))
                                               for call in delta.get('tool_calls') or [])
                                        or any((delta.get('function_call') or {}).get(key) for key in ('name', 'arguments')))
                                    if progress or (not terminal and choice.get('finish_reason')):
                                        progress_started = True
                                        deadline = time.monotonic() + idle_timeout
                                    if progress:
                                        kind = ('reasoning' if (delta.get('reasoning_content') or delta.get('reasoning') or delta.get('reasoning_details'))
                                                else 'tool' if (delta.get('tool_calls') or delta.get('function_call')) else 'text')
                                        LogService.mark_dispatch(dispatch, 'content', kind)
                                    if choice.get('finish_reason'):
                                        terminal = True
                                        LogService.mark_dispatch(dispatch, 'terminal')
                            started = True
                            yielded_at = time.monotonic()
                            yield chunk
                            if progress_started:
                                deadline += time.monotonic() - yielded_at
                            if done:
                                break
                finally:
                    try:
                        _active_dispatch.reset(_dtok)
                    except ValueError:
                        _active_dispatch.set(None)
                if not terminal:
                    raise RouterException('Upstream stream ended without a terminal event', ErrorCategory.UPSTREAM_5XX, replay_safe=False)
                circuit_breaker.record_success(cred.id, model_obj.provider_model_id)
                cls._bind_session_affinity(cred, model_obj, kwargs['request'], router_key, 'chat')
                await circuit_breaker.flush()
                _ttft = dispatch.get('ttft_ms') if dispatch else None
                LogService.finish_dispatch(dispatch, 'SUCCESS', (time.perf_counter() - dispatch_started) * 1000)
                cls._record_adaptive_outcome(cred.id, model_obj.provider_model_id, 'chat', False, _ttft)
                return
            except Exception as e:
                error = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                if isinstance(e, TimeoutError) and progress_started and time.monotonic() >= deadline:
                    error = RouterException('Upstream stream idle timeout: no generation progress', ErrorCategory.TIMEOUT, status_code=504)
                LogService.finish_dispatch(dispatch, 'FAILED', (time.perf_counter() - dispatch_started) * 1000, error)
                if started or getattr(kwargs['request'], '_upstream_submission_started', False):
                    error.replay_safe = False
                if (started or (dispatch and (dispatch.get('stream_events') or {}).get('sent'))) and not isinstance(e, asyncio.CancelledError) and error.category in (ErrorCategory.UPSTREAM_5XX, ErrorCategory.NETWORK_ERROR, ErrorCategory.RATE_LIMIT):
                    cls._record_adaptive_outcome(cred.id, model_obj.provider_model_id, 'chat', True, (dispatch or {}).get('ttft_ms'))
                if not dispatched or started or attempt >= retry_count or not error.is_retryable or error.category == ErrorCategory.RATE_LIMIT:
                    if dispatched:
                        await cls._persist_dispatch_failure(cred, model_obj, error)
                    raise error
            finally:
                reservation.finish(actual_tokens)
                if quota is not None:
                    await quota.finish(actual_usage, success=terminal, dispatched=dispatched)
                if dispatch is not None and dispatch.get('status') == 'RUNNING':
                    LogService.finish_dispatch(dispatch, 'CANCELLED', (time.perf_counter() - dispatch_started) * 1000)
            if not await cls._pause_retry(error, attempt, deadline):
                await cls._persist_dispatch_failure(cred, model_obj, error)
                raise error

    @classmethod
    def _order_candidates(cls, profile, candidates, request):
        if (len(candidates) > 1 and cls._uses_profile_chain(getattr(candidates[0], 'provider', None))
                and all(c.provider_id == candidates[0].provider_id and c.model is not None
                        and c.model.provider_model_id == candidates[0].model.provider_model_id for c in candidates)):
            return cls._profile_chain(('route', profile.id), candidates, lambda c: (c.priority_order, c.id))
        candidates = sorted(candidates, key=lambda c: c.priority_order)
        if getattr(profile, 'randomize_candidates', False):
            random.shuffle(candidates)
        elif profile.strategy == 'round_robin' and candidates:
            key = str(profile.id)
            idx = cls._round_robin_indices.get(key, 0) % len(candidates)
            cls._round_robin_indices[key] = (idx + 1) % len(candidates)
            candidates = candidates[idx:] + candidates[:idx]
        elif profile.strategy == 'cache-optimized' and len(candidates) > 1:
            from app.routing.cache_affinity import apply_prompt_cache_affinity
            candidates, _ = apply_prompt_cache_affinity(candidates, request)
        return candidates

    @classmethod
    async def route_chat_completions(
        cls,
        db: AsyncSession,
        request: ChatCompletionRequest,
        router_key: Optional[RouterApiKey] = None,
        request_id: Optional[str] = None,
        record_log: bool = True,
    ) -> ChatCompletionResponse:
        req_id = request_id or f"req_{uuid.uuid4().hex}"
        model_str = request.model.strip()
        t0 = time.perf_counter()

        # Check permission for model/route
        if router_key:
            cls._check_permissions(router_key, model_str)

        # 1. PRIORITY ROUTE
        if model_str.startswith("route/"):
            return await cls._handle_priority_route(db, request, model_str, router_key, req_id, t0, record_log=record_log)

        # 2. DIRECT ROUTING
        return await cls._handle_direct_route(db, request, model_str, router_key, req_id, t0, record_log=record_log)

    @classmethod
    async def route_stream_chat(
        cls,
        db: Optional[AsyncSession],
        request: ChatCompletionRequest,
        router_key: Optional[RouterApiKey] = None,
        request_id: Optional[str] = None,
        record_log: bool = True,
    ) -> AsyncGenerator[str, None]:
        req_id = request_id or f"req_{uuid.uuid4().hex}"
        model_str = request.model.strip()
        t0 = time.perf_counter()

        if router_key:
            try:
                cls._check_permissions(router_key, model_str)
            except RouterException as perm_err:
                yield f"data: {json.dumps(perm_err.to_openai_dict(request_id=req_id))}\n\n"
                yield "data: [DONE]\n\n"
                return

        async def _stream_runner(session: AsyncSession):
            try:
                if model_str.startswith("route/"):
                    async with aclosing(cls._handle_priority_stream(session, request, model_str, router_key, req_id, t0, record_log=record_log)) as source:
                        async for chunk in source:
                            yield chunk
                else:
                    async with aclosing(cls._handle_direct_stream(session, request, model_str, router_key, req_id, t0, record_log=record_log)) as source:
                        async for chunk in source:
                            yield chunk
            except asyncio.CancelledError:
                # Client disconnected or cancelled request gracefully
                return
            except RouterException as re:
                yield f"data: {json.dumps(re.to_openai_dict(request_id=req_id))}\n\n"
                yield "data: [DONE]\n\n"
            except Exception as e:
                err_dict = {
                    "error": {
                        "message": str(e),
                        "type": "router_stream_error",
                        "code": "upstream_error",
                        "request_id": req_id,
                    }
                }
                yield f"data: {json.dumps(err_dict)}\n\n"
                yield "data: [DONE]\n\n"

        if db is not None:
            async with aclosing(_stream_runner(db)) as source:
                async for chunk in source:
                    yield chunk
        else:
            fresh_db = AsyncSessionLocal()
            try:
                async with aclosing(_stream_runner(fresh_db)) as source:
                    async for chunk in source:
                        yield chunk
            finally:
                await _safe_close_session(fresh_db)

    @classmethod
    def _check_permissions(cls, router_key: RouterApiKey, model_str: str):
        has_all = "*" in router_key.permissions
        if model_str.startswith("route/"):
            if not has_all and "routes" not in router_key.permissions:
                raise RouterException("This API key lacks permission to access routing profiles", ErrorCategory.AUTH_ERROR, status_code=403)
            slug = model_str.removeprefix("route/")
            allowed = router_key.allowed_routes if router_key.allowed_routes is not None else ["*"]
            if "*" not in allowed and slug not in allowed:
                raise RouterException(f"Route '{slug}' is not in allowed routes for this API key", ErrorCategory.AUTH_ERROR, status_code=403)
        elif model_str.startswith("fusion/"):
            if not has_all and "fusion" not in router_key.permissions:
                raise RouterException("This API key lacks permission to access fusion profiles", ErrorCategory.AUTH_ERROR, status_code=403)
            slug = model_str.removeprefix("fusion/")
            allowed = router_key.allowed_fusions if router_key.allowed_fusions is not None else ["*"]
            if "*" not in allowed and slug not in allowed:
                raise RouterException(f"Fusion profile '{slug}' is not in allowed fusions for this key", ErrorCategory.AUTH_ERROR, status_code=403)
        elif model_str.startswith("judge/") or model_str.startswith("smart/"):
            if not has_all and "judge" not in router_key.permissions and "judges" not in router_key.permissions and "routes" not in router_key.permissions:
                raise RouterException("This API key lacks permission to access judge profiles", ErrorCategory.AUTH_ERROR, status_code=403)
            slug = model_str.split("/", 1)[1]
            allowed_judges = getattr(router_key, "allowed_judges", None)
            if allowed_judges is None:
                allowed_judges = ["*"]
            if "*" not in allowed_judges and slug not in allowed_judges:
                raise RouterException(f"Judge profile '{slug}' is not in allowed judges for this key", ErrorCategory.AUTH_ERROR, status_code=403)
        else:
            if not has_all and "direct" not in router_key.permissions:
                raise RouterException("This API key lacks permission for direct model access", ErrorCategory.AUTH_ERROR, status_code=403)
            allowed = router_key.allowed_models if router_key.allowed_models is not None else ["*"]
            if "*" not in allowed and model_str not in allowed:
                raise RouterException(f"Model '{model_str}' is not in allowed models for this API key", ErrorCategory.AUTH_ERROR, status_code=403)

    @staticmethod
    def _client_parameter_fields(request: ChatCompletionRequest) -> Set[str]:
        return getattr(request, "_routing_client_fields", {
            field for field in ("temperature", "reasoning_effort", "reasoning", "thinking")
            if getattr(request, field, None) is not None
        })

    @staticmethod
    def _apply_thinking_effort(request: ChatCompletionRequest, eff_thinking: Optional[str]) -> ChatCompletionRequest:
        client_fields = RoutingEngine._client_parameter_fields(request)
        if not eff_thinking or client_fields.intersection(("reasoning_effort", "reasoning", "thinking")):
            return request
        cand_request = request.model_copy()
        object.__setattr__(cand_request, "_routing_client_fields", client_fields)
        cand_request.thinking = None
        cand_request.reasoning = None
        if eff_thinking in ("off", "none"):
            cand_request.reasoning_effort = "none"
            cand_request.thinking = {"type": "disabled"}
        elif eff_thinking == "auto":
            cand_request.reasoning_effort = "auto"
        else:
            cand_request.reasoning_effort = eff_thinking
            if eff_thinking.isdigit():
                cand_request.thinking = {"type": "enabled", "budget_tokens": int(eff_thinking)}
            else:
                budget_map = {
                    "low": 1024,
                    "medium": 4096,
                    "high": 16384,
                    "minimal": 1024,
                    "maximum": 32768,
                    "thorough": 16384,
                }
                budget = budget_map.get(eff_thinking.lower(), 4096)
                cand_request.thinking = {"type": "enabled", "budget_tokens": budget}
        return cand_request

    @classmethod
    def _apply_model_defaults(
        cls,
        request: ChatCompletionRequest,
        model_obj: Optional[Any] = None,
        eff_thinking: Optional[str] = None,
        candidate_temperature: Optional[float] = None,
        profile_temperature: Optional[float] = None,
    ) -> ChatCompletionRequest:
        cand_request = cls._apply_thinking_effort(request, eff_thinking)
        req_temp = getattr(cand_request, "temperature", None) if not isinstance(cand_request, dict) else cand_request.get("temperature")
        eff_temp = None
        if req_temp is not None and "temperature" in cls._client_parameter_fields(request):
            eff_temp = req_temp
        elif candidate_temperature is not None:
            eff_temp = candidate_temperature
        elif profile_temperature is not None:
            eff_temp = profile_temperature
        elif req_temp is not None:
            eff_temp = req_temp
        elif model_obj is not None and getattr(model_obj, "temperature", None) is not None:
            eff_temp = getattr(model_obj, "temperature", None)

        if eff_temp is not None:
            if hasattr(cand_request, "temperature"):
                if cand_request.temperature != float(eff_temp):
                    if cand_request is request and hasattr(cand_request, "model_copy"):
                        cand_request = cand_request.model_copy()
                        object.__setattr__(cand_request, "_routing_client_fields", cls._client_parameter_fields(request))
                    cand_request.temperature = float(eff_temp)
            elif isinstance(cand_request, dict):
                cand_request["temperature"] = float(eff_temp)

        return cand_request

    @classmethod
    async def prepare_effective_request(
        cls, db: AsyncSession, request: ChatCompletionRequest,
        router_key: Optional[RouterApiKey] = None,
    ) -> Tuple[ChatCompletionRequest, Dict[str, Any]]:
        """Resolve only unambiguous cache contexts; actual routing validates misses.

        The returned request retains its route alias for dispatch. Defaults share
        the upstream helper; ambiguous groups/fallbacks/dynamic routes skip cache.
        Configuration values are hashed, never exposed in the context.
        """
        model_str = request.model.strip()
        if router_key is not None:
            cls._check_permissions(router_key, model_str)
        context = {"skip_response_cache": True, "supports_vision": None,
                   "config_fingerprint": ""}
        profile = candidate = None
        if model_str.startswith(("fusion/", "judge/", "smart/")):
            return request, context
        if model_str.startswith("route/"):
            profile = await RoutingService.get_profile_by_slug(db, model_str)
            if not profile or not profile.enabled:
                return request, context
            candidates = [c for c in profile.candidates if c.is_active]
            if len(candidates) != 1:
                return request, context
            candidate = candidates[0]
            if (candidate.candidate_type == "profile" or candidate.target_profile_id is not None
                    or not candidate.credential_id):
                return request, context
            provider, model_obj = candidate.provider, candidate.model
            cred = candidate.credential
            if not cred or not cred.enabled:
                return request, context
        else:
            pairs = await cls._get_candidate_credentials_for_model(db, model_str)
            if len(pairs) != 1:
                # Multiple credentials may share one resolved upstream identity.
                if pairs and len({(m.provider_id, m.id) for _, m in pairs}) == 1:
                    identity_cred, identity_model = pairs[0]
                    context.update(resolved_model_id=identity_model.provider_model_id,
                        resolved_model_slug=identity_model.canonical_slug,
                        provider_identity=(identity_cred.provider.configuration or {}).get('module_id') or identity_cred.provider.adapter_type,
                        supports_prompt_cache=(identity_model.capabilities or {}).get('prompt_caching'))
                return request, context
            cred, model_obj = pairs[0]
            provider = cred.provider
        if (not provider or not getattr(provider, "enabled", False) or not model_obj
                or not getattr(model_obj, "enabled", False) or not getattr(model_obj, "available", False)):
            return request, context
        eff_thinking = (getattr(candidate, "thinking_effort", None)
                        or getattr(profile, "thinking_effort", None)
                        or request.get_effective_reasoning_effort()
                        or getattr(model_obj, "reasoning_effort", None))
        effective = cls._apply_model_defaults(
            request, model_obj, eff_thinking,
            candidate_temperature=getattr(candidate, "temperature", None),
            profile_temperature=getattr(profile, "temperature", None),
        )
        # Explicit allowlist: never serialize credential secrets or whole ORM rows.
        fields = ("id", "updated_at", "temperature", "reasoning_effort", "thinking_effort",
                  "strategy", "randomize_candidates", "credential_id", "credential_group",
                  "provider_model_id", "canonical_slug", "capabilities", "context_length",
                  "max_output_tokens", "timeout_seconds", "fallback_conditions", "input_price_per_1m", "output_price_per_1m")
        config = [{field: getattr(obj, field, None) for field in fields}
                  for obj in (profile, candidate, model_obj, cred)]
        config.append({"adapter_type": provider.adapter_type,
                       "base_url": provider.base_url,
                       "updated_at": getattr(provider, "updated_at", None),
                       "configuration": provider.adapter_configuration,
                       "headers": provider.extra_headers,
                       "credential_metadata": getattr(cred, "metadata_json", {})})
        fingerprint = hashlib.sha256(json.dumps(config, sort_keys=True, default=str,
                                                ensure_ascii=False).encode()).hexdigest()
        capabilities = getattr(model_obj, "capabilities", {}) or {}
        if (provider.configuration or {}).get('module_id') == 'freebuff':
            effective.reject_unknown_parameters('Freebuff')  # Refuse before response-cache lookup too.
        vision = capabilities.get("vision")
        context.update(skip_response_cache=False, supports_vision=vision if isinstance(vision, bool) else None,
                       config_fingerprint=fingerprint,
                       resolved_model_id=model_obj.provider_model_id,
                       resolved_model_slug=model_obj.canonical_slug,
                       provider_identity=(provider.configuration or {}).get('module_id') or provider.adapter_type,
                       supports_prompt_cache=capabilities.get('prompt_caching'),
                       provider_name=getattr(provider, "name", None),
                       input_price_per_1m=getattr(model_obj, "input_price_per_1m", None),
                       output_price_per_1m=getattr(model_obj, "output_price_per_1m", None))
        return effective, context

    @classmethod
    async def _handle_direct_route(
        cls,
        db: AsyncSession,
        request: ChatCompletionRequest,
        model_str: str,
        router_key: Optional[RouterApiKey],
        req_id: str,
        t0: float,
        record_log: bool = True,
    ) -> ChatCompletionResponse:
        candidates = await cls._get_candidate_credentials_for_model(db, model_str, explain_unavailable=True)
        if not candidates:
            await cls._raise_no_candidates(db, model_str, req_id)

        attempts_trace = []
        last_exception = None

        for attempt_idx, (cred, model_obj) in enumerate(cls._direct_attempts(candidates, request, router_key), start=1):
            provider = cred.provider
            api_key = decrypt_secret(cred.encrypted_api_key)
            proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
            adapter = get_adapter(provider.adapter_type)

            eff_thinking = (
                request.get_effective_reasoning_effort() if hasattr(request, "get_effective_reasoning_effort") else request.reasoning_effort
            ) or getattr(model_obj, "reasoning_effort", None)
            cand_request = cls._apply_model_defaults(request, model_obj, eff_thinking)

            cand_t0 = time.perf_counter()
            try:
                response = await cls._dispatch_chat(adapter, cred, provider, model_obj, router_key=router_key,
                    base_url=provider.base_url,
                    api_key=api_key,
                    model_id=model_obj.provider_model_id,
                    request=cand_request,
                    extra_headers=provider.extra_headers,
                    configuration=CredentialService.module_runtime_configuration(provider, cred, router_key),
                    proxy_url=proxy_url,
                    timeout=settings.DEFAULT_TIMEOUT_SECONDS,
                )
                cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)

                attempts_trace.append({
                    "attempt_number": attempt_idx,
                    "provider_name": provider.name,
                    "credential_name": cred.name,
                    "model_name": model_obj.display_name or model_obj.provider_model_id,
                    "status": "SUCCESS",
                    "http_status": 200,
                    "latency_ms": cand_latency,
                })

                total_latency = round((time.perf_counter() - t0) * 1000, 2)
                p_tokens = response.usage.prompt_tokens if response.usage else 0
                c_tokens = response.usage.completion_tokens if response.usage else 0

                if record_log:
                    await LogService.record_request_log(
                        db=db,
                        request_id=req_id,
                        requested_model=model_str,
                        mode="DIRECT",
                        status="FALLBACK_SUCCESS" if attempt_idx > 1 else "SUCCESS",
                        status_code=200,
                        latency_ms=total_latency,
                        router_key_id=router_key.id if router_key else None,
                        resolved_provider_id=provider.id,
                        resolved_credential_id=cred.id,
                        upstream_model=model_obj.provider_model_id,
                        input_tokens=p_tokens,
                        output_tokens=c_tokens,
                        input_price_per_1m=model_obj.input_price_per_1m or 0.0,
                        output_price_per_1m=model_obj.output_price_per_1m or 0.0,
                        attempts=attempts_trace if len(candidates) > 1 else None,
                    )
                return response
            except Exception as e:
                cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)
                re = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                last_exception = re

                attempts_trace.append({
                    "attempt_number": attempt_idx,
                    "provider_name": provider.name,
                    "credential_name": cred.name,
                    "model_name": model_obj.display_name or model_obj.provider_model_id,
                    "status": "FAILED",
                    "http_status": re.status_code,
                    "error_category": re.category.value,
                    "error_message": re.message,
                    "latency_ms": cand_latency,
                })

                # If the error is client-side / prompt-specific, fallback won't help
                is_eligible = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                if not is_eligible:
                    total_latency = round((time.perf_counter() - t0) * 1000, 2)
                    if record_log:
                        await LogService.record_request_log(
                            db=db,
                            request_id=req_id,
                            requested_model=model_str,
                            mode="DIRECT",
                            status="FAILED",
                            status_code=re.status_code,
                            latency_ms=total_latency,
                            router_key_id=router_key.id if router_key else None,
                            resolved_provider_id=provider.id,
                            resolved_credential_id=cred.id,
                            upstream_model=model_obj.provider_model_id,
                            error_category=re.category.value,
                            error_message=re.message,
                            attempts=attempts_trace if len(candidates) > 1 else None,
                        )
                    re.request_id = req_id
                    raise re

                # If eligible, try next available candidate credential
                continue

        # All candidate credentials failed
        total_latency = round((time.perf_counter() - t0) * 1000, 2)
        if record_log:
            await LogService.record_request_log(
                db=db,
                request_id=req_id,
                requested_model=model_str,
                mode="DIRECT",
                status="FAILED",
                status_code=last_exception.status_code if last_exception else 502,
                latency_ms=total_latency,
                router_key_id=router_key.id if router_key else None,
                error_category=last_exception.category.value if last_exception else "UPSTREAM_5XX",
                error_message=f"All {len(candidates)} credentials failed for '{model_str}'. Last: {last_exception.message if last_exception else 'Unknown'}",
                attempts=attempts_trace,
            )
        if last_exception:
            last_exception.request_id = req_id
            raise last_exception
        raise RouterException(f"All credentials failed for model '{model_str}'", ErrorCategory.UPSTREAM_5XX, request_id=req_id)

    @classmethod
    async def _handle_direct_stream(
        cls,
        db: AsyncSession,
        request: ChatCompletionRequest,
        model_str: str,
        router_key: Optional[RouterApiKey],
        req_id: str,
        t0: float,
        record_log: bool = True,
    ) -> AsyncGenerator[str, None]:
        candidates = await cls._get_candidate_credentials_for_model(db, model_str, explain_unavailable=True)
        if not candidates:
            await cls._raise_no_candidates(db, model_str, req_id)

        last_exception = None
        attempts_trace = []
        for attempt_idx, (cred, model_obj) in enumerate(cls._direct_attempts(candidates, request, router_key), start=1):
            provider = cred.provider
            api_key = decrypt_secret(cred.encrypted_api_key)
            proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
            adapter = get_adapter(provider.adapter_type)

            stream_started = False
            cand_t0 = time.perf_counter()
            tokens = _StreamUsage(request)

            eff_thinking = (
                request.get_effective_reasoning_effort() if hasattr(request, "get_effective_reasoning_effort") else request.reasoning_effort
            ) or getattr(model_obj, "reasoning_effort", None)
            cand_request = cls._apply_model_defaults(request, model_obj, eff_thinking)

            try:
                async with aclosing(cls._dispatch_stream(adapter, cred, provider, model_obj, router_key=router_key, stream_usage=tokens,
                    base_url=provider.base_url,
                    api_key=api_key,
                    model_id=model_obj.provider_model_id,
                    request=cand_request,
                    extra_headers=provider.extra_headers,
                    configuration=CredentialService.module_runtime_configuration(provider, cred, router_key),
                    proxy_url=proxy_url,
                    timeout=settings.DEFAULT_TIMEOUT_SECONDS,
                )) as source:
                    async for chunk in source:
                        stream_started = True
                        if tokens.done and tokens.reported is None:
                            yield tokens.fallback(req_id, model_str)
                        yield chunk

                if stream_started and not tokens.done and tokens.reported is None:
                    yield tokens.fallback(req_id, model_str)
                    yield "data: [DONE]\n\n"

                cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)

                attempts_trace.append({
                    "attempt_number": attempt_idx,
                    "provider_name": provider.name,
                    "credential_name": cred.name,
                    "model_name": model_obj.display_name or model_obj.provider_model_id,
                    "status": "SUCCESS",
                    "http_status": 200,
                    "latency_ms": cand_latency,
                })

                if record_log:
                    total_latency = round((time.perf_counter() - t0) * 1000, 2)
                    try:
                        async with AsyncSessionLocal() as log_db:
                            await LogService.record_request_log(
                                db=log_db,
                                request_id=req_id,
                                requested_model=model_str,
                                mode="DIRECT",
                                status="FALLBACK_SUCCESS" if attempt_idx > 1 else "SUCCESS",
                                status_code=200,
                                latency_ms=total_latency,
                                router_key_id=router_key.id if router_key else None,
                                resolved_provider_id=provider.id,
                                resolved_credential_id=cred.id,
                                upstream_model=model_obj.provider_model_id,
                                input_tokens=tokens.prompt,
                                output_tokens=tokens.completion,
                                input_price_per_1m=model_obj.input_price_per_1m or 0.0,
                                output_price_per_1m=model_obj.output_price_per_1m or 0.0,
                                metadata_json={"stream": True},
                                attempts=attempts_trace if len(candidates) > 1 else None,
                            )
                    except Exception:
                        pass
                return
            except Exception as e:
                cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)
                re = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                last_exception = re

                attempts_trace.append({
                    "attempt_number": attempt_idx,
                    "provider_name": provider.name,
                    "credential_name": cred.name,
                    "model_name": model_obj.display_name or model_obj.provider_model_id,
                    "status": "FAILED",
                    "http_status": re.status_code,
                    "error_category": re.category.value,
                    "error_message": re.message,
                    "latency_ms": cand_latency,
                })

                if stream_started:
                    if record_log:
                        total_latency = round((time.perf_counter() - t0) * 1000, 2)
                        try:
                            async with AsyncSessionLocal() as log_db:
                                await LogService.record_request_log(
                                    db=log_db,
                                    request_id=req_id,
                                    requested_model=model_str,
                                    mode="DIRECT",
                                    status="FAILED",
                                    status_code=re.status_code,
                                    latency_ms=total_latency,
                                    router_key_id=router_key.id if router_key else None,
                                    resolved_provider_id=provider.id,
                                    resolved_credential_id=cred.id,
                                    upstream_model=model_obj.provider_model_id,
                                    error_category=re.category.value,
                                    error_message=re.message,
                                    metadata_json={"stream": True},
                                    attempts=attempts_trace if len(candidates) > 1 else None,
                                )
                        except Exception:
                            pass
                    re.request_id = req_id
                    raise re

                is_eligible = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                if not is_eligible:
                    if record_log:
                        total_latency = round((time.perf_counter() - t0) * 1000, 2)
                        try:
                            async with AsyncSessionLocal() as log_db:
                                await LogService.record_request_log(
                                    db=log_db,
                                    request_id=req_id,
                                    requested_model=model_str,
                                    mode="DIRECT",
                                    status="FAILED",
                                    status_code=re.status_code,
                                    latency_ms=total_latency,
                                    router_key_id=router_key.id if router_key else None,
                                    resolved_provider_id=provider.id,
                                    resolved_credential_id=cred.id,
                                    upstream_model=model_obj.provider_model_id,
                                    error_category=re.category.value,
                                    error_message=re.message,
                                    metadata_json={"stream": True},
                                    attempts=attempts_trace if len(candidates) > 1 else None,
                                )
                        except Exception:
                            pass
                    re.request_id = req_id
                    raise re
                continue

        if record_log:
            total_latency = round((time.perf_counter() - t0) * 1000, 2)
            try:
                async with AsyncSessionLocal() as log_db:
                    await LogService.record_request_log(
                        db=log_db,
                        request_id=req_id,
                        requested_model=model_str,
                        mode="DIRECT",
                        status="FAILED",
                        status_code=last_exception.status_code if last_exception else 502,
                        latency_ms=total_latency,
                        router_key_id=router_key.id if router_key else None,
                        error_category=last_exception.category.value if last_exception else "UPSTREAM_5XX",
                        error_message=f"All {len(candidates)} credentials failed streaming for '{model_str}'. Last: {last_exception.message if last_exception else 'Unknown'}",
                        metadata_json={"stream": True},
                        attempts=attempts_trace,
                    )
            except Exception:
                pass

        if last_exception:
            last_exception.request_id = req_id
            raise last_exception
        raise RouterException(f"All credentials failed streaming for model '{model_str}'", ErrorCategory.UPSTREAM_5XX, request_id=req_id)

    @classmethod
    async def _handle_priority_route(
        cls,
        db: AsyncSession,
        request: ChatCompletionRequest,
        model_str: str,
        router_key: Optional[RouterApiKey],
        req_id: str,
        t0: float,
        visited_profile_ids: Optional[Set[int]] = None,
        parent_attempts_trace: Optional[List[Dict[str, Any]]] = None,
        root_model_str: Optional[str] = None,
        record_log: bool = True,
        route_deadline: Optional[float] = None,
    ) -> ChatCompletionResponse:
        profile = await RoutingService.get_profile_by_slug(db, model_str)
        if not profile or not profile.enabled:
            raise RouterException(f"Routing profile '{model_str}' not found or disabled", ErrorCategory.MODEL_NOT_FOUND, request_id=req_id)

        candidates = [c for c in profile.candidates if c.is_active]
        if not candidates:
            raise RouterException(f"Routing profile '{model_str}' has no active candidates", ErrorCategory.MODEL_NOT_FOUND, request_id=req_id)

        active_visited = set(visited_profile_ids or set())
        is_sub_route = bool(visited_profile_ids) or not record_log
        effective_root_model = root_model_str or model_str
        active_visited.add(profile.id)

        attempts_trace = parent_attempts_trace if parent_attempts_trace is not None else []
        last_exception = None
        deadline = cls._dispatch_deadline(profile.timeout_seconds)
        if route_deadline is not None:
            deadline = min(deadline, route_deadline)

        for candidate in cls._order_candidates(profile, candidates, request):
            if time.monotonic() >= deadline:
                last_exception = cls._route_timeout(req_id)
                break
            # Handle NESTED ROUTING PROFILE Candidate
            if candidate.candidate_type == "profile" or candidate.target_profile_id is not None:
                attempt_idx = len(attempts_trace) + 1
                target_p = candidate.target_profile
                if not target_p and candidate.target_profile_id:
                    target_p = (await db.execute(select(RoutingProfile).where(RoutingProfile.id == candidate.target_profile_id))).scalar_one_or_none()

                if not target_p or not target_p.enabled:
                    attempts_trace.append({
                        "attempt_number": attempt_idx,
                        "provider_name": "SubRoute",
                        "credential_name": "Profile",
                        "model_name": target_p.name if target_p else f"Profile #{candidate.target_profile_id}",
                        "status": "SKIPPED",
                        "error_category": "MODEL_NOT_FOUND",
                        "error_message": "Nested routing profile not found or disabled",
                        "latency_ms": 0.0,
                    })
                    continue

                if target_p.id in active_visited:
                    attempts_trace.append({
                        "attempt_number": attempt_idx,
                        "provider_name": "SubRoute",
                        "credential_name": "Profile",
                        "model_name": target_p.name,
                        "status": "SKIPPED",
                        "error_category": "CIRCULAR_DEPENDENCY",
                        "error_message": "Circular nested profile reference prevented",
                        "latency_ms": 0.0,
                    })
                    continue

                sub_t0 = time.perf_counter()
                initial_attempts_len = len(attempts_trace)
                try:
                    sub_req = cls._apply_model_defaults(
                        request,
                        eff_thinking=(getattr(candidate, "thinking_effort", None)
                                      or getattr(profile, "thinking_effort", None)),
                        candidate_temperature=getattr(candidate, "temperature", None),
                        profile_temperature=getattr(profile, "temperature", None),
                    )
                    sub_response = await cls._handle_priority_route(
                        db=db,
                        request=sub_req,
                        model_str=f"route/{target_p.slug}",
                        router_key=router_key,
                        req_id=req_id,
                        t0=t0,
                        visited_profile_ids=active_visited,
                        parent_attempts_trace=attempts_trace,
                        root_model_str=effective_root_model,
                        record_log=record_log,
                        route_deadline=deadline,
                    )
                    return sub_response
                except Exception as e:
                    sub_lat = round((time.perf_counter() - sub_t0) * 1000, 2)
                    re = e if isinstance(e, RouterException) else RouterException(str(e), ErrorCategory.UPSTREAM_5XX)
                    last_exception = re
                    if len(attempts_trace) == initial_attempts_len:
                        attempts_trace.append({
                            "attempt_number": len(attempts_trace) + 1,
                            "provider_name": "SubRoute",
                            "credential_name": target_p.name,
                            "model_name": f"route/{target_p.slug}",
                            "status": "FAILED",
                            "http_status": re.status_code,
                            "error_category": re.category.value if hasattr(re.category, "value") else str(re.category),
                            "error_message": re.message,
                            "latency_ms": sub_lat,
                        })
                    is_cat_fallback = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                    in_profile_conds = (
                        profile.fallback_conditions is None
                        or (re.category.value in profile.fallback_conditions)
                    )
                    if not (is_cat_fallback and in_profile_conds):
                        raise re
                    continue

            # Handle STANDARD MODEL Candidate
            provider = candidate.provider
            model_obj = candidate.model
            if (
                not provider
                or not provider.enabled
                or not model_obj
                or not model_obj.enabled
                or not model_obj.available
            ):
                attempts_trace.append({
                    "attempt_number": len(attempts_trace) + 1,
                    "provider_name": provider.name if provider else "Unknown",
                    "credential_name": "None",
                    "model_name": (model_obj.display_name or model_obj.provider_model_id) if model_obj else "Unknown",
                    "status": "SKIPPED",
                    "error_category": "DISABLED",
                    "error_message": "Provider or model is disabled/unavailable",
                    "latency_ms": 0.0,
                })
                continue

            # Get credentials to attempt for this candidate:
            # If candidate.credential_id is set -> try only that specific credential.
            # If candidate.credential_id is None -> Full Fallback across all active credentials of this provider!
            try:
                creds_to_try = await cls._candidate_credentials(db, provider, model_obj, request=request,
                    credential_id=candidate.credential_id, credential_group=candidate.credential_group,
                    explain_unavailable=True)
            except RouterException as error:
                if not error.replay_safe:
                    raise
                if last_exception is None or error.category != ErrorCategory.MODEL_NOT_FOUND:
                    last_exception = error
                attempts_trace.append({
                    'attempt_number': len(attempts_trace) + 1,
                    'provider_name': provider.name, 'credential_name': 'None',
                    'model_name': model_obj.display_name or model_obj.provider_model_id,
                    'status': 'SKIPPED', 'http_status': error.status_code,
                    'error_category': error.category.value, 'error_message': error.message,
                    'latency_ms': 0.0,
                })
                continue

            cand_model_name = f"[{profile.name}] {model_obj.display_name or model_obj.provider_model_id}" if is_sub_route else (model_obj.display_name or model_obj.provider_model_id)

            if not creds_to_try:
                last_exception = RouterException('No eligible credentials for this candidate',
                                                 ErrorCategory.MODEL_NOT_FOUND, status_code=503)
                attempts_trace.append({
                    'attempt_number': len(attempts_trace) + 1,
                    'provider_name': provider.name, 'credential_name': 'None',
                    'model_name': cand_model_name, 'status': 'SKIPPED', 'http_status': 503,
                    'error_category': last_exception.category.value,
                    'error_message': last_exception.message, 'latency_ms': 0.0,
                })
                continue

            # Iterate over credentials for this candidate (supporting full fallback across all keys)
            for cred in cls._route_credentials(profile, candidate, creds_to_try, request, router_key):
                if time.monotonic() >= deadline:
                    last_exception = cls._route_timeout(req_id)
                    break
                # Circuit breaker check
                is_avail, reason = circuit_breaker.is_available(cred.id, model_obj.provider_model_id)
                if not is_avail:
                    last_exception = circuit_breaker.availability_error(cred.id, model_obj.provider_model_id) or last_exception
                    raw_status = circuit_breaker.get_status(cred.id, model_obj.provider_model_id).get("status")
                    cred_status = raw_status.value if hasattr(raw_status, "value") else str(raw_status)
                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "SKIPPED",
                        "error_category": cred_status,
                        "error_message": reason,
                        "latency_ms": 0.0,
                    })
                    continue

                # Attempt upstream call with healthy minimum timeout for LLMs
                cand_t0 = time.perf_counter()
                api_key = decrypt_secret(cred.encrypted_api_key)
                proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
                adapter = get_adapter(provider.adapter_type)
                candidate_timeout = deadline - time.monotonic()
                if candidate_timeout <= 0:
                    last_exception = cls._route_timeout(req_id)
                    break

                # Apply candidate/profile thinking effort override
                eff_thinking = (
                    getattr(candidate, "thinking_effort", None)
                    or getattr(profile, "thinking_effort", None)
                    or (request.get_effective_reasoning_effort() if hasattr(request, "get_effective_reasoning_effort") else request.reasoning_effort)
                    or getattr(model_obj, "reasoning_effort", None)
                )
                cand_request = cls._apply_model_defaults(
                    request,
                    model_obj,
                    eff_thinking,
                    candidate_temperature=getattr(candidate, "temperature", None),
                    profile_temperature=getattr(profile, "temperature", None),
                )

                try:
                    response = await cls._dispatch_chat(adapter, cred, provider, model_obj, router_key=router_key, retry_count=profile.retry_count,
                        base_url=provider.base_url,
                        api_key=api_key,
                        model_id=model_obj.provider_model_id,
                        request=cand_request,
                        extra_headers=provider.extra_headers,
                        configuration=CredentialService.module_runtime_configuration(provider, cred, router_key),
                        proxy_url=proxy_url,
                        timeout=candidate_timeout,
                    )
                    cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)

                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "SUCCESS",
                        "http_status": 200,
                        "latency_ms": cand_latency,
                    })

                    total_latency = round((time.perf_counter() - t0) * 1000, 2)
                    p_tokens = response.usage.prompt_tokens if response.usage else 0
                    c_tokens = response.usage.completion_tokens if response.usage else 0

                    if record_log:
                        await LogService.record_request_log(
                            db=db,
                            request_id=req_id,
                            requested_model=effective_root_model,
                            mode="PRIORITY",
                            status="FALLBACK_SUCCESS" if len(attempts_trace) > 1 else "SUCCESS",
                            status_code=200,
                            latency_ms=total_latency,
                            router_key_id=router_key.id if router_key else None,
                            resolved_provider_id=provider.id,
                            resolved_credential_id=cred.id,
                            upstream_model=model_obj.provider_model_id,
                            input_tokens=p_tokens,
                            output_tokens=c_tokens,
                            input_price_per_1m=model_obj.input_price_per_1m or 0.0,
                            output_price_per_1m=model_obj.output_price_per_1m or 0.0,
                            attempts=attempts_trace,
                    )
                    return response
                except Exception as e:
                    cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)
                    re = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                    last_exception = re

                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "FAILED",
                        "http_status": re.status_code,
                        "error_category": re.category.value if hasattr(re.category, "value") else str(re.category),
                        "error_message": re.message,
                        "latency_ms": cand_latency,
                    })


                    # More candidates do not override the configured fallback policy.
                    is_cat_fallback = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                    in_profile_conds = (
                        profile.fallback_conditions is None
                        or (re.category.value in profile.fallback_conditions)
                    )

                    if not (is_cat_fallback and in_profile_conds):
                        if not is_sub_route:
                            total_latency = round((time.perf_counter() - t0) * 1000, 2)
                            await LogService.record_request_log(
                                db=db,
                                request_id=req_id,
                                requested_model=effective_root_model,
                                mode="PRIORITY",
                                status="FAILED",
                                status_code=re.status_code,
                                latency_ms=total_latency,
                                router_key_id=router_key.id if router_key else None,
                                resolved_provider_id=provider.id,
                                resolved_credential_id=cred.id,
                                upstream_model=model_obj.provider_model_id,
                                error_category=re.category.value if hasattr(re.category, "value") else str(re.category),
                                error_message=re.message,
                                attempts=attempts_trace,
                            )
                        re.request_id = req_id
                        raise re

        # All candidates failed
        if not is_sub_route:
            total_latency = round((time.perf_counter() - t0) * 1000, 2)
            await LogService.record_request_log(
                db=db,
                request_id=req_id,
                requested_model=effective_root_model,
                mode="PRIORITY",
                status="FAILED",
                status_code=last_exception.status_code if last_exception else 502,
                latency_ms=total_latency,
                router_key_id=router_key.id if router_key else None,
                error_category=last_exception.category.value if (last_exception and hasattr(last_exception.category, "value")) else ("UPSTREAM_5XX" if not last_exception else str(last_exception.category)),
                error_message=f"All {len(candidates)} candidates in route failed. Last: {last_exception.message if last_exception else 'No eligible candidate'}",
                attempts=attempts_trace,
            )

        if last_exception:
            last_exception.request_id = req_id
            raise last_exception
        raise RouterException(
            f"All candidates in '{model_str}' failed. Last error: {last_exception.message if last_exception else 'Unknown'}",
            ErrorCategory.UPSTREAM_5XX,
            status_code=502,
            request_id=req_id,
        )

    @classmethod
    async def _handle_priority_stream(
        cls,
        db: AsyncSession,
        request: ChatCompletionRequest,
        model_str: str,
        router_key: Optional[RouterApiKey],
        req_id: str,
        t0: float,
        visited_profile_ids: Optional[Set[int]] = None,
        parent_attempts_trace: Optional[List[Dict[str, Any]]] = None,
        root_model_str: Optional[str] = None,
        record_log: bool = True,
        route_deadline: Optional[float] = None,
    ) -> AsyncGenerator[str, None]:
        profile = await RoutingService.get_profile_by_slug(db, model_str)
        if not profile or not profile.enabled:
            raise RouterException(f"Routing profile '{model_str}' not found or disabled", ErrorCategory.MODEL_NOT_FOUND, request_id=req_id)

        candidates = [c for c in profile.candidates if c.is_active]
        if not candidates:
            raise RouterException(f"Routing profile '{model_str}' has no active candidates", ErrorCategory.MODEL_NOT_FOUND, request_id=req_id)

        is_sub_route = bool(visited_profile_ids) or not record_log
        effective_root_model = root_model_str or model_str
        active_visited = set(visited_profile_ids or set())
        active_visited.add(profile.id)

        last_exception = None
        attempts_trace = parent_attempts_trace if parent_attempts_trace is not None else []
        deadline = cls._dispatch_deadline(profile.timeout_seconds)
        if route_deadline is not None:
            deadline = min(deadline, route_deadline)
        for candidate in cls._order_candidates(profile, candidates, request):
            if time.monotonic() >= deadline:
                last_exception = cls._route_timeout(req_id)
                break
            # Handle NESTED ROUTING PROFILE Candidate
            if candidate.candidate_type == "profile" or candidate.target_profile_id is not None:
                attempt_idx = len(attempts_trace) + 1
                target_p = candidate.target_profile
                if not target_p and candidate.target_profile_id:
                    target_p = (await db.execute(select(RoutingProfile).where(RoutingProfile.id == candidate.target_profile_id))).scalar_one_or_none()
                if not target_p or not target_p.enabled:
                    attempts_trace.append({
                        "attempt_number": attempt_idx,
                        "provider_name": "SubRoute",
                        "credential_name": "Profile",
                        "model_name": target_p.name if target_p else f"Profile #{candidate.target_profile_id}",
                        "status": "SKIPPED",
                        "error_category": "MODEL_NOT_FOUND",
                        "error_message": "Nested routing profile not found or disabled",
                        "latency_ms": 0.0,
                    })
                    continue

                if target_p.id in active_visited:
                    attempts_trace.append({
                        "attempt_number": attempt_idx,
                        "provider_name": "SubRoute",
                        "credential_name": "Profile",
                        "model_name": target_p.name,
                        "status": "SKIPPED",
                        "error_category": "CIRCULAR_DEPENDENCY",
                        "error_message": "Circular nested profile reference prevented",
                        "latency_ms": 0.0,
                    })
                    continue

                stream_started = False
                sub_t0 = time.perf_counter()
                initial_attempts_len = len(attempts_trace)
                try:
                    sub_req = cls._apply_model_defaults(
                        request,
                        eff_thinking=(getattr(candidate, "thinking_effort", None)
                                      or getattr(profile, "thinking_effort", None)),
                        candidate_temperature=getattr(candidate, "temperature", None),
                        profile_temperature=getattr(profile, "temperature", None),
                    )
                    async with aclosing(cls._handle_priority_stream(
                        db=db,
                        request=sub_req,
                        model_str=f"route/{target_p.slug}",
                        router_key=router_key,
                        req_id=req_id,
                        t0=t0,
                        visited_profile_ids=active_visited,
                        parent_attempts_trace=attempts_trace,
                        root_model_str=effective_root_model,
                        record_log=record_log,
                        route_deadline=deadline,
                    )) as source:
                        async for chunk in source:
                            stream_started = True
                            yield chunk
                    return
                except Exception as e:
                    if stream_started:
                        raise
                    sub_lat = round((time.perf_counter() - sub_t0) * 1000, 2)
                    re = e if isinstance(e, RouterException) else RouterException(str(e), ErrorCategory.UPSTREAM_5XX)
                    last_exception = re
                    if len(attempts_trace) == initial_attempts_len:
                        attempts_trace.append({
                            "attempt_number": len(attempts_trace) + 1,
                            "provider_name": "SubRoute",
                            "credential_name": target_p.name,
                            "model_name": f"route/{target_p.slug}",
                            "status": "FAILED",
                            "http_status": re.status_code,
                            "error_category": re.category.value if hasattr(re.category, "value") else str(re.category),
                            "error_message": re.message,
                            "latency_ms": sub_lat,
                        })
                    is_cat_fallback = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                    in_profile_conds = (
                        profile.fallback_conditions is None
                        or (re.category.value in profile.fallback_conditions)
                    )
                    if not (is_cat_fallback and in_profile_conds):
                        raise re
                    continue

            # Handle STANDARD MODEL Candidate
            provider = candidate.provider
            model_obj = candidate.model
            if (
                not provider
                or not provider.enabled
                or not model_obj
                or not model_obj.enabled
                or not model_obj.available
            ):
                attempts_trace.append({
                    "attempt_number": len(attempts_trace) + 1,
                    "provider_name": provider.name if provider else "Unknown",
                    "credential_name": "None",
                    "model_name": (model_obj.display_name or model_obj.provider_model_id) if model_obj else "Unknown",
                    "status": "SKIPPED",
                    "error_category": "DISABLED",
                    "error_message": "Provider or model is disabled/unavailable",
                    "latency_ms": 0.0,
                })
                continue

            # Get credentials to attempt for this candidate:
            try:
                creds_to_try = await cls._candidate_credentials(db, provider, model_obj, request=request,
                    credential_id=candidate.credential_id, credential_group=candidate.credential_group,
                    explain_unavailable=True)
            except RouterException as error:
                if not error.replay_safe:
                    raise
                if last_exception is None or error.category != ErrorCategory.MODEL_NOT_FOUND:
                    last_exception = error
                attempts_trace.append({
                    'attempt_number': len(attempts_trace) + 1,
                    'provider_name': provider.name, 'credential_name': 'None',
                    'model_name': model_obj.display_name or model_obj.provider_model_id,
                    'status': 'SKIPPED', 'http_status': error.status_code,
                    'error_category': error.category.value, 'error_message': error.message,
                    'latency_ms': 0.0,
                })
                continue

            cand_model_name = f"[{profile.name}] {model_obj.display_name or model_obj.provider_model_id}" if is_sub_route else (model_obj.display_name or model_obj.provider_model_id)

            if not creds_to_try:
                last_exception = RouterException('No eligible credentials for this candidate',
                                                 ErrorCategory.MODEL_NOT_FOUND, status_code=503)
                attempts_trace.append({
                    'attempt_number': len(attempts_trace) + 1,
                    'provider_name': provider.name, 'credential_name': 'None',
                    'model_name': cand_model_name, 'status': 'SKIPPED', 'http_status': 503,
                    'error_category': last_exception.category.value,
                    'error_message': last_exception.message, 'latency_ms': 0.0,
                })
                continue

            for cred in cls._route_credentials(profile, candidate, creds_to_try, request, router_key):
                if time.monotonic() >= deadline:
                    last_exception = cls._route_timeout(req_id)
                    break
                is_avail, reason = circuit_breaker.is_available(cred.id, model_obj.provider_model_id)
                if not is_avail:
                    last_exception = circuit_breaker.availability_error(cred.id, model_obj.provider_model_id) or last_exception
                    raw_status = circuit_breaker.get_status(cred.id, model_obj.provider_model_id).get("status")
                    cred_status = raw_status.value if hasattr(raw_status, "value") else str(raw_status)
                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "SKIPPED",
                        "error_category": cred_status,
                        "error_message": reason,
                        "latency_ms": 0.0,
                    })
                    continue

                api_key = decrypt_secret(cred.encrypted_api_key)
                proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
                adapter = get_adapter(provider.adapter_type)
                candidate_timeout = deadline - time.monotonic()
                if candidate_timeout <= 0:
                    last_exception = cls._route_timeout(req_id)
                    break

                # Apply candidate/profile thinking effort override
                eff_thinking = (
                    getattr(candidate, "thinking_effort", None)
                    or getattr(profile, "thinking_effort", None)
                    or (request.get_effective_reasoning_effort() if hasattr(request, "get_effective_reasoning_effort") else request.reasoning_effort)
                    or getattr(model_obj, "reasoning_effort", None)
                )
                cand_request = cls._apply_model_defaults(
                    request,
                    model_obj,
                    eff_thinking,
                    candidate_temperature=getattr(candidate, "temperature", None),
                    profile_temperature=getattr(profile, "temperature", None),
                )

                cand_t0 = time.perf_counter()
                tokens = _StreamUsage(request)
                stream_started = False

                try:
                    async with aclosing(cls._dispatch_stream(adapter, cred, provider, model_obj, router_key=router_key, stream_usage=tokens,
                        retry_count=profile.retry_count, idle_timeout=profile.timeout_seconds,
                        base_url=provider.base_url,
                        api_key=api_key,
                        model_id=model_obj.provider_model_id,
                        request=cand_request,
                        extra_headers=provider.extra_headers,
                        configuration=CredentialService.module_runtime_configuration(provider, cred, router_key),
                        proxy_url=proxy_url,
                        timeout=candidate_timeout,
                    )) as source:
                        async for chunk in source:
                            stream_started = True
                            if tokens.done and tokens.reported is None:
                                yield tokens.fallback(req_id, model_str)
                            yield chunk

                    if stream_started and not tokens.done and tokens.reported is None:
                        yield tokens.fallback(req_id, model_str)
                        yield "data: [DONE]\n\n"

                    cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)

                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "SUCCESS",
                        "http_status": 200,
                        "latency_ms": cand_latency,
                    })

                    if not is_sub_route:
                        total_latency = round((time.perf_counter() - t0) * 1000, 2)
                        try:
                            async with AsyncSessionLocal() as log_db:
                                await LogService.record_request_log(
                                    db=log_db,
                                    request_id=req_id,
                                    requested_model=effective_root_model,
                                    mode="PRIORITY",
                                    status="FALLBACK_SUCCESS" if len(attempts_trace) > 1 else "SUCCESS",
                                    status_code=200,
                                    latency_ms=total_latency,
                                    router_key_id=router_key.id if router_key else None,
                                    resolved_provider_id=provider.id,
                                    resolved_credential_id=cred.id,
                                    upstream_model=model_obj.provider_model_id,
                                    input_tokens=tokens.prompt,
                                    output_tokens=tokens.completion,
                                    input_price_per_1m=model_obj.input_price_per_1m or 0.0,
                                    output_price_per_1m=model_obj.output_price_per_1m or 0.0,
                                    metadata_json={"stream": True},
                                    attempts=attempts_trace,
                                )
                        except Exception:
                            pass
                    return
                except Exception as e:
                    cand_latency = round((time.perf_counter() - cand_t0) * 1000, 2)
                    re = e if isinstance(e, RouterException) else adapter.normalize_error(exception=e)
                    last_exception = re

                    attempts_trace.append({
                        "attempt_number": len(attempts_trace) + 1,
                        "provider_name": provider.name,
                        "credential_name": cred.name,
                        "model_name": cand_model_name,
                        "status": "FAILED",
                        "http_status": re.status_code,
                        "error_category": re.category.value if hasattr(re.category, "value") else str(re.category),
                        "error_message": re.message,
                        "latency_ms": cand_latency,
                    })


                    # Check if fallback is eligible:
                    is_cat_fallback = re.is_fallback_eligible or (re.replay_safe and re.category == ErrorCategory.AUTH_ERROR)
                    in_profile_conds = (
                        profile.fallback_conditions is None
                        or (re.category.value in profile.fallback_conditions)
                    )

                    if stream_started or not (is_cat_fallback and in_profile_conds):
                        if not is_sub_route:
                            total_latency = round((time.perf_counter() - t0) * 1000, 2)
                            try:
                                async with AsyncSessionLocal() as log_db:
                                    await LogService.record_request_log(
                                        db=log_db,
                                        request_id=req_id,
                                        requested_model=effective_root_model,
                                        mode="PRIORITY",
                                        status="FAILED",
                                        status_code=re.status_code,
                                        latency_ms=total_latency,
                                        router_key_id=router_key.id if router_key else None,
                                        resolved_provider_id=provider.id,
                                        resolved_credential_id=cred.id,
                                        upstream_model=model_obj.provider_model_id,
                                        error_category=re.category.value if hasattr(re.category, "value") else str(re.category),
                                        error_message=re.message,
                                        metadata_json={"stream": True},
                                        attempts=attempts_trace,
                                    )
                            except Exception:
                                pass
                        re.request_id = req_id
                        raise re
                    continue

        if not is_sub_route:
            total_latency = round((time.perf_counter() - t0) * 1000, 2)
            try:
                async with AsyncSessionLocal() as log_db:
                    await LogService.record_request_log(
                        db=log_db,
                        request_id=req_id,
                        requested_model=effective_root_model,
                        mode="PRIORITY",
                        status="FAILED",
                        status_code=last_exception.status_code if last_exception else 502,
                        latency_ms=total_latency,
                        router_key_id=router_key.id if router_key else None,
                        error_category=last_exception.category.value if (last_exception and hasattr(last_exception.category, "value")) else ("UPSTREAM_5XX" if not last_exception else str(last_exception.category)),
                        error_message=f"All candidates in '{model_str}' failed streaming. Last: {last_exception.message if last_exception else 'Unknown'}",
                        metadata_json={"stream": True},
                        attempts=attempts_trace,
                    )
            except Exception:
                pass

        if last_exception:
            last_exception.request_id = req_id
            raise last_exception
        raise RouterException(f"All candidates in '{model_str}' failed streaming", ErrorCategory.UPSTREAM_5XX, request_id=req_id)

    @classmethod
    async def _get_candidate_credentials_for_model(
        cls, db: AsyncSession, model_str: str, *, explain_unavailable: bool = False,
        request: Optional[ChatCompletionRequest] = None, router_key=None, preview: bool = False
    ) -> List[Tuple[ProviderCredential, DiscoveredModel]]:
        """
        Resolves candidate credentials for direct model routing.
        Rules:
        1. Exact Canonical Slug Match (e.g. 'google/gemini-3.8-flash', 'openrouter/google/gemini-3.8-flash'):
           Only matches models where canonical_slug == model_str AND enabled == True.
           Credentials must strictly belong to that model's provider.
        2. Unprefixed / Raw Model ID Match (e.g. 'gemini-3.8-flash', 'gpt-4o'):
           Matches models where provider_model_id == model_str AND enabled == True.
           If multiple providers offer this model, selects ONLY the native primary provider
           (e.g., 'google' for gemini, 'openai' for gpt/o1/o3, 'anthropic' for claude),
           never mixing credentials from different providers into a direct call.
        3. Only active credentials belonging to that single chosen provider are used.
        """
        clean_model = model_str.strip()

        # Step 1: Check exact match by canonical_slug (e.g. 'google/gemini-3.8-flash')
        query = select(DiscoveredModel).where(
            DiscoveredModel.canonical_slug == clean_model,
            DiscoveredModel.enabled == True,
            DiscoveredModel.available == True,
            DiscoveredModel.provider.has(Provider.enabled == True),
        ).options(
            selectinload(DiscoveredModel.provider),
            selectinload(DiscoveredModel.credential).selectinload(ProviderCredential.proxy),
        )
        result = await db.execute(query)
        matching_models = list(result.scalars().all())

        # Step 2: If no canonical match, check by provider_model_id (e.g. 'gemini-3.8-flash')
        if not matching_models:
            query = select(DiscoveredModel).where(
                DiscoveredModel.provider_model_id == clean_model,
                DiscoveredModel.enabled == True,
                DiscoveredModel.available == True,
                DiscoveredModel.provider.has(Provider.enabled == True),
            ).options(
                selectinload(DiscoveredModel.provider),
                selectinload(DiscoveredModel.credential).selectinload(ProviderCredential.proxy),
            )
            result = await db.execute(query)
            matching_models = list(result.scalars().all())

        if not matching_models:
            return []

        # Step 3: Choose SINGLE primary provider to avoid mixing providers in direct routing
        providers_by_id = {m.provider_id: m.provider for m in matching_models}
        if len(providers_by_id) == 1:
            chosen_provider_id = list(providers_by_id.keys())[0]
        else:
            # Determine native provider by model name heuristic
            low_model = clean_model.lower()
            native_slug = None
            if "gemini" in low_model or "gemma" in low_model:
                native_slug = "google"
            elif "gpt" in low_model or low_model.startswith("o1") or low_model.startswith("o3"):
                native_slug = "openai"
            elif "claude" in low_model:
                native_slug = "anthropic"
            elif "mistral" in low_model or "codestral" in low_model:
                native_slug = "mistral"
            elif "grok" in low_model:
                native_slug = "xai"
            elif "deepseek" in low_model:
                native_slug = "deepseek"
            elif "qwen" in low_model:
                native_slug = "alibaba"
            elif "minimax" in low_model:
                native_slug = "minimax"

            chosen_provider_id = None
            if native_slug:
                for pid, p in providers_by_id.items():
                    if p.slug == native_slug:
                        chosen_provider_id = pid
                        break

            # If no native match or native not found, pick first non-aggregator provider (avoid openrouter/kilo)
            if not chosen_provider_id:
                for pid, p in providers_by_id.items():
                    if p.slug not in ("openrouter", "kilo-ai"):
                        chosen_provider_id = pid
                        break

            # Fallback to first matched provider
            if not chosen_provider_id:
                chosen_provider_id = list(providers_by_id.keys())[0]

        # Filter matching_models to only the chosen provider
        matching_models = [m for m in matching_models if m.provider_id == chosen_provider_id]
        if not matching_models:
            return []

        target_model = matching_models[0]
        provider = target_model.provider

        # Zen's free tier requires the native client; keep the public model name and actual execution profile separate.
        if provider.adapter_type == "generic_openai" and (provider.base_url or "").rstrip("/") in (
                "https://opencode.ai/zen/v1", "https://opencode.ai:443/zen/v1"):
            from app.modules.base import ModuleManifest
            from app.modules.loader import MODULES_DIR, ModuleLoader
            module = ModuleLoader.get_module("lingling")
            manifest = module.manifest if module else ModuleManifest.model_validate_json(
                (MODULES_DIR / "lingling" / "manifest.json").read_text())
            if target_model.provider_model_id in {m.id for m in manifest.default_models}:
                if ModuleLoader.get_adapter("lingling") is None:
                    raise RouterException("Free OpenCode Zen models require the loaded Lingling module", ErrorCategory.MODEL_NOT_FOUND, status_code=503)
                native_models = (await db.execute(select(DiscoveredModel).where(
                    DiscoveredModel.provider_model_id == target_model.provider_model_id,
                    DiscoveredModel.enabled == True, DiscoveredModel.available == True,
                    DiscoveredModel.provider.has(Provider.enabled == True),
                    DiscoveredModel.provider.has(Provider.adapter_type == "custom_module"),
                    DiscoveredModel.provider.has(Provider.configuration["module_id"].as_string() == "lingling"),
                ).options(selectinload(DiscoveredModel.provider)).order_by(DiscoveredModel.credential_id.asc()))).scalars().all()
                native_pairs = {}
                for model_obj in native_models:
                    for cred in await cls._candidate_credentials(db, model_obj.provider, model_obj,
                            credential_id=model_obj.credential_id):
                        native_pairs[cred.id] = (cred, model_obj)
                if native_pairs:
                    return list(native_pairs.values())
                raise RouterException("Free OpenCode Zen models require an enabled, healthy Lingling profile; generic HTTP is unsupported",
                    ErrorCategory.MODEL_NOT_FOUND, status_code=503)

        # Step 4: Find all enabled credentials for this specific primary provider
        p_creds_res = await db.execute(
            select(ProviderCredential).where(
                ProviderCredential.provider_id == provider.id,
                ProviderCredential.enabled == True,  # noqa: E712
            ).order_by(
                ProviderCredential.priority.asc(),
                ProviderCredential.weight.desc(),
                ProviderCredential.id.asc(),
            ).options(selectinload(ProviderCredential.proxy))
        )
        p_creds = p_creds_res.scalars().all()

        if preview:
            # Pure read-only snapshot: all valid model profiles in deterministic priority order,
            # availability checked by caller without filtering out unavailable ones.
            from app.services.model_discovery_service import ModelDiscoveryService
            ordered = sorted(p_creds, key=lambda c: (c.priority, c.id))
            allowed = await ModelDiscoveryService.filter_model_profiles(db, target_model, ordered, request=request)
            return [(c, target_model) for c in ordered if c in allowed]
        # Soft affinity only for explicit client session keys; full-history turns may move on cooldown.
        explicit_session = request.prompt_cache_key if request is not None else None
        if explicit_session:
            from app.routing.cache_affinity import session_affinity
            p_creds = session_affinity.resolve(
                router_key_id=getattr(router_key, 'id', None), provider_id=provider.id,
                model_id=target_model.provider_model_id, protocol='chat', session_key=explicit_session,
                candidates=p_creds)
        # Step 4 must not randomize away an explicit session affinity.
        affinity_applied = bool(explicit_session and len(p_creds) > 1)

        valid_pairs: List[Tuple[ProviderCredential, DiscoveredModel]] = []
        if p_creds:
            for c in p_creds:
                valid_pairs.append((c, target_model))
        elif target_model.credential and target_model.credential.enabled:
            valid_pairs.append((target_model.credential, target_model))

        if valid_pairs:
            from app.services.model_discovery_service import ModelDiscoveryService
            allowed = await ModelDiscoveryService.filter_model_profiles(db, target_model, [p[0] for p in valid_pairs], request=request)
            allowed_ids = {c.id for c in allowed}
            valid_pairs = [pair for pair in valid_pairs if pair[0].id in allowed_ids]

        if not valid_pairs:
            if explain_unavailable:
                raise cls._unavailable_pool(list(p_creds), target_model.provider_model_id)
            return []

        # Step 5: Separate into available (non-cooldown) and cooldown/unavailable pairs
        available_pairs = [pair for pair in valid_pairs if cls._eligible(provider, pair[1], pair[0])]
        if not available_pairs:
            cls._raise_terminal_freebuff_block(provider, [pair[0] for pair in valid_pairs])
            if explain_unavailable:
                raise cls._unavailable_pool([pair[0] for pair in valid_pairs], target_model.provider_model_id)
        active_pool = available_pairs

        # Default random key selection across available credentials for this provider/model
        if len(active_pool) > 1 and not cls._uses_profile_chain(provider) and not affinity_applied:
            active_pool = list(active_pool)
            random.shuffle(active_pool)

        ordered_candidates = list(active_pool)

        return ordered_candidates

    @classmethod
    async def _select_credential_for_model(
        cls, db: AsyncSession, model_str: str
    ) -> Tuple[Optional[ProviderCredential], Optional[DiscoveredModel]]:
        candidates = await cls._get_candidate_credentials_for_model(db, model_str, explain_unavailable=True)
        if not candidates:
            return None, None
        return candidates[0]

    @classmethod
    async def _raise_no_candidates(cls, db: AsyncSession, model_str: str, req_id: str):
        clean_model = model_str.strip()
        disabled_model = (await db.execute(
            select(DiscoveredModel).where(
                (DiscoveredModel.canonical_slug == clean_model) | (DiscoveredModel.provider_model_id == clean_model),
                DiscoveredModel.enabled == False,
            )
        )).scalars().first()
        if disabled_model:
            raise RouterException(
                f"Model '{clean_model}' is disabled in the Models Catalog",
                ErrorCategory.MODEL_NOT_FOUND,
                request_id=req_id,
            )

        any_model = (await db.execute(
            select(DiscoveredModel).where(
                (DiscoveredModel.canonical_slug == clean_model) | (DiscoveredModel.provider_model_id == clean_model),
            )
        )).scalars().first()
        if any_model:
            raise RouterException(
                f"No available healthy credentials found for model '{clean_model}' (credentials may be disabled or in circuit-breaker cooldown)",
                ErrorCategory.TIMEOUT,
                request_id=req_id,
            )

        raise RouterException(
            f"Model '{clean_model}' not found in catalog. Please discover models for its provider first.",
            ErrorCategory.MODEL_NOT_FOUND,
            request_id=req_id,
        )
