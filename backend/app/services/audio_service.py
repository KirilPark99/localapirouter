"""File-based STT routing; reuse credential selection, admission and HTTP pools."""
import asyncio
import json
import time
import io
import shutil
import wave
from dataclasses import dataclass
import httpx
from typing import ClassVar, Literal

from pydantic import BaseModel, Field, model_validator

from app.adapters.factory import get_adapter
from app.adapters.openai import GenericOpenAIAdapter
from app.core.admission import admission
from app.core.circuit_breaker import circuit_breaker
from app.core.crypto import decrypt_secret
from app.core.errors import ErrorCategory, RouterException, parse_retry_after
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest, ChatMessage
from app.schemas.audio import (SpeechRequest, SPEECH_ENDPOINT, MAX_SPEECH_BYTES, SPEECH_MEDIA_TYPES,
                               is_speech_model, speech_metadata)
from app.services.log_service import LogService
from app.services.proxy_service import ProxyService
from app.services.quota_service import QuotaService

# ponytail: fixed free-tier-safe upload ceiling; raise with plan-aware limits if needed.
MAX_AUDIO_BYTES = 25_000_000
AUDIO_EXTENSIONS = {'flac', 'mp3', 'mp4', 'mpeg', 'mpga', 'm4a', 'ogg', 'wav', 'webm'}
AUDIO_ENDPOINT = '/audio/transcriptions'


def is_transcription_model(model_id, endpoints=()):
    native = model_id.rsplit('/', 1)[-1].lower().split(':', 1)[0]
    return native == 'whisper' or native == 'whisper-1' or native.startswith(('whisper-', 'distil-whisper-')) or any(
        endpoint.rstrip('/').endswith(AUDIO_ENDPOINT) for endpoint in endpoints or ())


def audio_metadata(capabilities):
    return {**(capabilities or {}), 'chat': False, 'streaming': False, 'tools': False,
            'audio_input': True, 'audio_output': False, 'transcription': True}


class TranscriptionRequest(BaseModel):
    is_audio_transcription: ClassVar[bool] = True
    model: str = Field(min_length=1, max_length=150)
    language: str | None = Field(default=None, pattern=r'^[a-z]{2}$')
    prompt: str | None = Field(default=None, max_length=4096)
    response_format: Literal['json', 'verbose_json', 'text'] = 'json'
    temperature: float = Field(default=0, ge=0, le=1, allow_inf_nan=False)
    timestamp_granularities: list[Literal['word', 'segment']] = Field(default_factory=list, max_length=2)

    @model_validator(mode='after')
    def validate_timestamps(self):
        if self.timestamp_granularities and self.response_format != 'verbose_json':
            raise ValueError('timestamp_granularities[] requires response_format=verbose_json')
        if not self.model.strip():
            raise ValueError('model must not be blank')
        self.model = self.model.strip()
        return self


@dataclass
class SpeechAudio:
    content: bytes
    media_type: str
    usage: dict | None = None


async def post_speech(adapter, client, url, *, headers, body, params=None):
    """One bounded submission; never retry an ambiguous paid generation."""
    try:
        async with client.stream('POST', url, headers=headers, json=body, params=params, follow_redirects=False) as response:
            data = bytearray()
            ceiling = (MAX_SPEECH_BYTES * 4 // 3 + 65536) if response.status_code == 200 else 65536
            async for chunk in response.aiter_bytes():
                data.extend(chunk)
                if len(data) > ceiling:
                    raise RouterException('Speech response exceeds size limit', ErrorCategory.UPSTREAM_5XX, replay_safe=False)
            # aiter_bytes already decompresses; forwarding Content-Encoding decodes the same bytes twice.
            headers = {k: v for k, v in response.headers.items() if k.lower() not in ('content-encoding', 'content-length')}
            result = httpx.Response(response.status_code, headers=headers, content=bytes(data), request=response.request)
    except RouterException:
        raise
    except Exception as exc:
        error = adapter.normalize_error(exception=exc)
        error.replay_safe = isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout, httpx.PoolTimeout))
        raise error from exc
    if result.status_code != 200:
        retry_after = parse_retry_after(result.headers.get('Retry-After'))
        error = adapter.normalize_error(status_code=result.status_code, response_body=result.text, retry_after=retry_after)
        error.replay_safe = result.status_code in (401, 403, 404, 429)
        raise error
    return result


async def encode_speech(pcm, rate, payload):
    if not pcm or len(pcm) % 2 or len(pcm) > MAX_SPEECH_BYTES or not 8000 <= rate <= 192000:
        raise ValueError('Invalid PCM audio')
    if payload.response_format == 'pcm' and payload.speed == 1:
        return pcm
    out = io.BytesIO()
    with wave.open(out, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(pcm)
    if payload.response_format == 'wav' and payload.speed == 1:
        return out.getvalue()
    executable = shutil.which('ffmpeg')
    if not executable:
        raise ValueError('ffmpeg is required for this speech format or speed')
    formats = {'mp3': ('mp3', 'libmp3lame'), 'opus': ('ogg', 'libopus'), 'aac': ('adts', 'aac'),
               'flac': ('flac', 'flac'), 'wav': ('wav', 'pcm_s16le'), 'pcm': ('s16le', 'pcm_s16le')}
    fmt, codec = formats[payload.response_format]
    # atempo chains keep compatibility with FFmpeg versions limited to 0.5..2 per stage.
    speed, filters = payload.speed, []
    while speed < 0.5 or speed > 2:
        factor = 0.5 if speed < 0.5 else 2
        filters.append(f'atempo={factor}')
        speed /= factor
    filters.append(f'atempo={speed}')
    process = await asyncio.create_subprocess_exec(executable, '-hide_banner', '-loglevel', 'error', '-nostdin',
        '-f', 's16le', '-ar', str(rate), '-ac', '1', '-i', 'pipe:0', '-af', ','.join(filters),
        '-c:a', codec, '-f', fmt, '-fs', str(MAX_SPEECH_BYTES), 'pipe:1',
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    try:
        audio, _ = await asyncio.wait_for(process.communicate(pcm), 30)
        if process.returncode or not audio or len(audio) >= MAX_SPEECH_BYTES:
            raise ValueError('Speech audio conversion failed or exceeded size limit')
        return audio
    finally:
        if process.returncode is None:
            process.kill()
            await process.wait()


class AudioService:
    @staticmethod
    async def transcribe(db, payload, audio, filename, content_type, *, router_key=None, request_id):
        return await AudioService._execute(db, payload, audio, filename, content_type,
                                           router_key=router_key, request_id=request_id)

    @staticmethod
    async def speech(db, payload, *, router_key=None, request_id):
        return await AudioService._execute(db, payload, router_key=router_key, request_id=request_id)

    @staticmethod
    async def _execute(db, payload, audio=b'', filename=None, content_type=None, *, router_key=None, request_id):
        speech = isinstance(payload, SpeechRequest)
        endpoint = SPEECH_ENDPOINT if speech else AUDIO_ENDPOINT
        deadline = time.monotonic() + 120 if speech else None
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, payload.model)
        # ponytail: direct models only; profile composition belongs here when requested.
        if payload.model.startswith(('route/', 'fusion/', 'judge/', 'smart/')):
            raise RouterException('Audio generation/transcription requires a direct audio model', ErrorCategory.INVALID_REQUEST)
        candidates = await RoutingEngine._get_candidate_credentials_for_model(db, payload.model, explain_unavailable=True)
        if not candidates:
            await RoutingEngine._raise_no_candidates(db, payload.model, request_id)
        if speech:
            candidates = [(cred, model) for cred, model in candidates if model.model_type == 'tts' or
                          is_speech_model(model.provider_model_id, model.supported_endpoints)]
        else:
            candidates = [(cred, model) for cred, model in candidates if model.model_type == 'audio' or
                          is_transcription_model(model.provider_model_id, model.supported_endpoints)]
        if not candidates:
            raise RouterException('Selected model does not support ' + ('text-to-speech' if speech else 'audio transcription'), ErrorCategory.INVALID_REQUEST)
        # Canonical permission checks also prevent raw IDs bypassing an allowlist.
        if router_key is not None:
            RoutingEngine._check_permissions(router_key, candidates[0][1].canonical_slug)
            if router_key.rate_limit_tpm is not None:
                raise RouterException('Token TPM limits cannot meter audio seconds', ErrorCategory.RATE_LIMIT, status_code=429)
            from app.services.api_key_service import ApiKeyService
            await ApiKeyService.admit_inference(db, router_key, requested_model=candidates[0][1].canonical_slug)

        started = time.perf_counter()
        attempts, result, last_error = [], None, None
        resolved_cred = resolved_model = None
        for cred, model in candidates:
            provider = model.provider
            adapter = get_adapter(provider.adapter_type)
            if speech and not callable(getattr(adapter, 'synthesize_speech', None)) or not speech and not isinstance(adapter, GenericOpenAIAdapter):
                raise RouterException('Selected provider does not support this audio protocol', ErrorCategory.INVALID_REQUEST)
            if not RoutingEngine._eligible(provider, model, cred):
                continue
            proxy_url = ProxyService.build_proxy_url(cred.proxy) if cred.proxy else None
            if cred.proxy and not cred.proxy.enabled:
                raise RouterException('Selected credential proxy is disabled', ErrorCategory.INVALID_REQUEST)
            quota = reservation = dispatch = usage = None
            dispatched = credential_admission = False
            attempt_started = time.perf_counter()
            try:
                if cred.tpm_limit is not None:
                    raise RouterException('Credential token TPM limits cannot meter audio seconds', ErrorCategory.RATE_LIMIT,
                        status_code=429, raw_error={'local_admission': True, 'credential_id': cred.id})
                quota, _ = await QuotaService.reserve_dispatch(provider, model, payload, credential=cred)
                credential_admission = True
                reservation = admission.reserve('credential', cred.id, rpm=cred.rpm_limit, concurrency=cred.max_concurrency)
                credential_admission = False
                remaining = deadline - time.monotonic() if deadline else 120
                if remaining <= 0:
                    raise RouterException('Speech request deadline exceeded before dispatch', ErrorCategory.TIMEOUT, status_code=504,
                                          raw_error={'local_admission': True})
                trace_request = ChatCompletionRequest(model=payload.model, messages=[ChatMessage(role='user',
                    content=payload.input if speech else payload.prompt or '')])
                dispatch = LogService.start_dispatch(provider, model, trace_request, stream=False, credential=cred)
                if dispatch is not None:
                    dispatch['parameters'] = {'endpoint': endpoint, 'response_format': payload.response_format, **(
                        {'voice': payload.voice, 'speed': payload.speed} if speech else
                        {'language': payload.language, 'temperature': payload.temperature})}
                    dispatch['prices'] = None  # Speech/audio tariffs are not ordinary chat-token prices.
                dispatched = True
                async with asyncio.timeout(remaining):
                    kwargs = dict(base_url=provider.base_url, api_key=decrypt_secret(cred.encrypted_api_key),
                        model_id=model.provider_model_id, payload=payload, extra_headers=provider.extra_headers,
                        configuration=provider.get_merged_config() if hasattr(provider, 'get_merged_config') else provider.configuration or {},
                        proxy_url=proxy_url, timeout=remaining)
                    if speech:
                        result = await adapter.synthesize_speech(**kwargs)
                        usage = result.usage
                        LogService.dispatch_usage(dispatch, usage)
                    else:
                        result = await adapter.transcribe_audio(**kwargs, audio=audio, filename=filename, content_type=content_type)
                circuit_breaker.record_success(cred.id, model.provider_model_id)
                await circuit_breaker.flush()
                resolved_cred, resolved_model = cred, model
                LogService.finish_dispatch(dispatch, 'SUCCESS', (time.perf_counter() - attempt_started) * 1000)
                attempts.append({'attempt_number': len(attempts) + 1, 'provider_name': provider.name,
                    'credential_name': cred.name, 'model_name': model.provider_model_id, 'status': 'SUCCESS',
                    'http_status': 200, 'latency_ms': (time.perf_counter() - attempt_started) * 1000})
                break
            except Exception as exc:
                result = None
                last_error = exc if isinstance(exc, RouterException) else adapter.normalize_error(exception=exc)
                if not isinstance(exc, RouterException) and dispatched:
                    last_error.replay_safe = False
                metadata = last_error.raw_error if isinstance(last_error.raw_error, dict) else {}
                usage = metadata.get('speech_usage', usage)
                if usage is not None:
                    LogService.dispatch_usage(dispatch, usage)
                local = bool(metadata.get('local_admission')) and not dispatched
                credential_local = local and (credential_admission or metadata.get('credential_id') == cred.id)
                if not local:
                    await RoutingEngine._persist_dispatch_failure(cred, model, last_error)
                LogService.finish_dispatch(dispatch, 'FAILED', (time.perf_counter() - attempt_started) * 1000)
                attempts.append({'attempt_number': len(attempts) + 1, 'provider_name': provider.name,
                    'credential_name': cred.name, 'model_name': model.provider_model_id, 'status': 'FAILED',
                    'http_status': last_error.status_code, 'error_category': last_error.category.value,
                    'error_message': last_error.message, 'latency_ms': (time.perf_counter() - attempt_started) * 1000})
                if local and not credential_local or not (credential_local or last_error.is_fallback_eligible or
                        last_error.replay_safe and last_error.category == ErrorCategory.AUTH_ERROR):
                    break
            finally:
                if reservation is not None:
                    reservation.finish()
                if quota is not None:
                    await quota.finish(success=result is not None, dispatched=dispatched,
                                       **({'usage': usage} if speech else {}))
                if dispatch is not None and dispatch['status'] == 'RUNNING':
                    LogService.finish_dispatch(dispatch, 'CANCELLED', (time.perf_counter() - attempt_started) * 1000)

        await LogService.record_request_log(db=db, request_id=request_id, requested_model=payload.model, mode='TTS' if speech else 'AUDIO',
            status='SUCCESS' if result is not None else 'FAILED', status_code=200 if result is not None else (last_error.status_code if last_error else 503),
            latency_ms=(time.perf_counter() - started) * 1000, router_key_id=router_key.id if router_key else None,
            resolved_provider_id=resolved_model.provider_id if resolved_model else None,
            resolved_credential_id=resolved_cred.id if resolved_cred else None,
            upstream_model=resolved_model.provider_model_id if resolved_model else None, attempts=attempts,
            error_category=last_error.category.value if result is None and last_error else None,
            error_message=last_error.message if result is None and last_error else None,
            metadata_json={'endpoint': endpoint, 'audio_bytes': len(result.content) if speech and result else len(audio),
                           'response_format': payload.response_format,
                           'audio_duration_seconds': result.get('duration') if isinstance(result, dict) else None,
                           'billing_unit': 'speech_audio' if speech else 'audio_seconds', 'cost_known': False},
            response_content=json.dumps(result, ensure_ascii=False) if result is not None and not speech else None)
        if result is None:
            raise last_error or RouterException('No eligible audio credentials', ErrorCategory.MODEL_NOT_FOUND, status_code=503)
        return result
