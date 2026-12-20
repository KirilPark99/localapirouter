"""Speech API regressions: native Google PCM and binary OpenAI, no provider calls."""
import base64
import io
from types import SimpleNamespace
from unittest.mock import AsyncMock
import wave

import httpx
import pytest
from fastapi import FastAPI

from app.api.deps import get_router_key_dep
from app.api.v1.router import router
from app.core.http_client import http_client_manager
from app.services.audio_service import AudioService


def wav_bytes():
    out = io.BytesIO()
    with wave.open(out, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(24000)
        wav.writeframes(b'\x01\x00' * 2400)
    return out.getvalue()


@pytest.mark.asyncio
async def test_speech_endpoint_auth_binary_and_validation(monkeypatch):
    app = FastAPI()
    app.include_router(router)
    audio = wav_bytes()
    speech = AsyncMock(return_value=SimpleNamespace(content=audio, media_type='audio/wav', usage=None))
    monkeypatch.setattr(AudioService, 'speech', speech, raising=False)
    payload = {'model': 'google/gemini-2.5-flash-preview-tts', 'input': 'Проверка речи.', 'response_format': 'wav'}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
        denied = await client.post('/v1/audio/speech', json=payload)
        assert denied.status_code == 401
        app.dependency_overrides[get_router_key_dep] = lambda: None
        response = await client.post('/v1/audio/speech', json=payload)
        assert response.status_code == 200
        assert response.content == audio and response.headers['content-type'] == 'audio/wav'
        assert response.headers['x-request-id'].startswith('req_')
        for values in ({'input': ''}, {'input': ' '}, {'speed': float('inf')}, {'response_format': 'exe'},
                       {'voice': ''}, {'unknown_field': True}, {'input': 'x' * 4097}):
            # JSON itself forbids infinity; send it as a number-like string to exercise schema validation.
            if values.get('speed') == float('inf'):
                values = {'speed': 'Infinity'}
            invalid = await client.post('/v1/audio/speech', json={**payload, **values})
            assert invalid.status_code == 422, invalid.text
        assert speech.await_count == 1


@pytest.mark.asyncio
async def test_google_speech_native_request_pcm_wav_and_usage(monkeypatch):
    from app.adapters.google import GoogleAIStudioAdapter
    from app.services.audio_service import SpeechRequest
    requests = []
    def upstream(request):
        import json
        body = json.loads(request.content)
        requests.append(body)
        assert request.url.path == '/v1beta/models/gemini-2.5-flash-preview-tts:generateContent'
        assert request.headers['x-goog-api-key'] == 'synthetic-key'
        assert 'key=' not in str(request.url)
        assert body['generationConfig']['responseModalities'] == ['AUDIO']
        assert body['generationConfig']['speechConfig']['voiceConfig']['prebuiltVoiceConfig']['voiceName'] == 'Kore'
        return httpx.Response(200, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [
            {'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': base64.b64encode(b'\x01\x00' * 2400).decode()}}]}}],
            'usageMetadata': {'promptTokenCount': 8, 'candidatesTokenCount': 3, 'totalTokenCount': 11,
                'promptTokensDetails': [{'modality': 'TEXT', 'tokenCount': 8}],
                'candidatesTokensDetails': [{'modality': 'AUDIO', 'tokenCount': 3}]}})
    def compressed_upstream(request):
        import gzip
        response = upstream(request)
        return httpx.Response(200, content=gzip.compress(response.content),
                              headers={'Content-Type': 'application/json', 'Content-Encoding': 'gzip'})
    async with httpx.AsyncClient(transport=httpx.MockTransport(compressed_upstream)) as client:
        monkeypatch.setattr(http_client_manager, 'get_client', AsyncMock(return_value=client))
        result = await GoogleAIStudioAdapter().synthesize_speech(base_url='https://generativelanguage.googleapis.com/v1beta/openai',
            api_key='synthetic-key', model_id='gemini-2.5-flash-preview-tts',
            payload=SpeechRequest(model='google/tts', input='Привет!', response_format='wav'), extra_headers={}, configuration={})
    with wave.open(io.BytesIO(result.content), 'rb') as wav:
        assert (wav.getnchannels(), wav.getsampwidth(), wav.getframerate(), wav.getnframes()) == (1, 2, 24000, 2400)
    assert result.media_type == 'audio/wav'
    assert result.usage['prompt_tokens'] == 8 and result.usage['completion_tokens'] == 3
    assert result.usage['completion_tokens_details']['audio_tokens'] == 3
    assert len(requests) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize('failure', ['base64', 'empty', 'truncated', 'timeout'])
async def test_google_speech_failures_are_not_replayable(monkeypatch, failure):
    from app.adapters.google import GoogleAIStudioAdapter
    from app.services.audio_service import SpeechRequest
    from app.core.errors import RouterException
    def upstream(request):
        if failure == 'timeout':
            raise httpx.ReadTimeout('possibly generated')
        return httpx.Response(200, json={'candidates': [{'finishReason': 'MAX_TOKENS' if failure == 'truncated' else 'STOP',
            'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;rate=24000',
                'data': '???' if failure == 'base64' else '' if failure == 'empty' else 'AQABAA=='}}]}}]})
    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        monkeypatch.setattr(http_client_manager, 'get_client', AsyncMock(return_value=client))
        with pytest.raises(RouterException) as caught:
            await GoogleAIStudioAdapter().synthesize_speech(base_url='', api_key='synthetic', model_id='gemini-2.5-flash-preview-tts',
                payload=SpeechRequest(model='tts', input='x', response_format='wav'), extra_headers={}, configuration={})
        assert caught.value.replay_safe is False


@pytest.mark.asyncio
async def test_openai_speech_returns_binary_not_json(monkeypatch):
    import json
    from app.adapters.openai import GenericOpenAIAdapter
    from app.services.audio_service import SpeechRequest
    data = wav_bytes()
    def upstream(request):
        assert request.url.path == '/v1/audio/speech'
        assert request.headers['authorization'] == 'Bearer synthetic'
        body = json.loads(request.content)
        assert body['model'] == 'tts-1' and body['voice'] == 'alloy' and body['response_format'] == 'wav'
        return httpx.Response(200, content=data, headers={'Content-Type': 'audio/wav'})
    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        monkeypatch.setattr(http_client_manager, 'get_client', AsyncMock(return_value=client))
        result = await GenericOpenAIAdapter().synthesize_speech(base_url='https://fixture/v1', api_key='synthetic', model_id='tts-1',
            payload=SpeechRequest(model='fixture/tts-1', input='test', response_format='wav'), extra_headers={}, configuration={})
    assert result.content == data and result.usage is None


@pytest.mark.asyncio
@pytest.mark.parametrize('cap', [{'tokens': 1000}, {'usd': 1}, {}])
async def test_speech_request_quotas_preserve_unknown_audio_prices(cap):
    from app.core.database import AsyncSessionLocal
    from app.core.errors import RouterException
    from app.models.entities import CredentialPeriodQuotaReservation
    from app.services.audio_service import SpeechRequest
    from app.services.quota_service import QuotaService
    from app.services.log_service import LogService
    from test_credential_period_quotas import create, usage, model, rule
    credential = await create(rule(requests=2, **cap))
    payload = SpeechRequest(model='fixture/model', input='hello')
    if cap:
        with pytest.raises(RouterException):
            await QuotaService.reserve_dispatch(None, model(), payload, credential=credential)
        assert (await usage(credential))[0]['used']['requests'] == 0
    else:
        ticket, _ = await QuotaService.reserve_dispatch(None, model(), payload, credential=credential)
        async with AsyncSessionLocal() as db:
            reserved = await db.get(CredentialPeriodQuotaReservation, ticket.id)
            assert LogService.cost_for_usage(reserved.prices, {'prompt_tokens': 8, 'completion_tokens': 3}) is None
        await ticket.finish({'prompt_tokens': 8, 'completion_tokens': 3}, success=True)
        used = (await usage(credential))[0]['used']
        assert used['requests'] == 1 and used['tokens'] == 11 and used['usd'] == 0


@pytest.mark.asyncio
@pytest.mark.parametrize('case', ['success', 'auth-fallback', 'read-timeout', 'admission-deadline'])
async def test_speech_dispatch_settlement_deadline_and_paid_replay(monkeypatch, case):
    import time
    from app.core.circuit_breaker import circuit_breaker
    from app.core.errors import ErrorCategory, RouterException
    from app.routing.engine import RoutingEngine
    from app.services.audio_service import SpeechRequest, SpeechAudio
    from app.services.log_service import LogService
    from app.services.quota_service import QuotaService
    from app.adapters.google import GoogleAIStudioAdapter
    from unittest.mock import Mock
    provider = SimpleNamespace(id=99001, name='synthetic', enabled=True, adapter_type='google',
        base_url='https://fixture.invalid', configuration={}, extra_headers={})
    model = SimpleNamespace(provider=provider, provider_id=99001, model_type='tts', provider_model_id='gemini-tts',
        canonical_slug='fixture/tts', supported_endpoints=['/audio/speech'])
    creds = [SimpleNamespace(id=i, name='synthetic', enabled=True, proxy=None, tpm_limit=None, rpm_limit=None,
        max_concurrency=1, encrypted_api_key='synthetic') for i in (99001, 99002)]
    monkeypatch.setattr(RoutingEngine, '_get_candidate_credentials_for_model', AsyncMock(return_value=[(c,model) for c in creds]))
    monkeypatch.setattr(RoutingEngine, '_eligible', lambda *args: True)
    monkeypatch.setattr('app.services.audio_service.decrypt_secret', lambda value: value)
    failures = Mock()
    monkeypatch.setattr(RoutingEngine, '_record_dispatch_failure', failures)
    monkeypatch.setattr(circuit_breaker, 'record_success', Mock())
    monkeypatch.setattr(LogService, 'record_request_log', AsyncMock())
    monkeypatch.setattr(LogService, 'start_dispatch', lambda *args, **kwargs: None)
    usage = {'prompt_tokens': 8, 'completion_tokens': 3, 'total_tokens': 11}
    result = SpeechAudio(wav_bytes(), 'audio/wav', usage)
    error = RouterException('synthetic failure', ErrorCategory.AUTH_ERROR if case == 'auth-fallback' else ErrorCategory.TIMEOUT,
        replay_safe=case == 'auth-fallback', raw_error={'speech_usage': usage} if case == 'read-timeout' else None)
    upstream = AsyncMock(side_effect=[error, result] if case == 'auth-fallback' else [error] if case == 'read-timeout' else [result])
    monkeypatch.setattr(GoogleAIStudioAdapter, 'synthesize_speech', upstream)
    tickets = [SimpleNamespace(finish=AsyncMock()), SimpleNamespace(finish=AsyncMock())]
    clock = [0]
    monkeypatch.setattr('app.services.audio_service.time', SimpleNamespace(monotonic=lambda: clock[0], perf_counter=time.perf_counter))
    async def reserve(*args, **kwargs):
        if case == 'admission-deadline':
            clock[0] = 121
        return tickets.pop(0), None
    first = tickets[0]
    monkeypatch.setattr(QuotaService, 'reserve_dispatch', reserve)
    payload = SpeechRequest(model='fixture/tts', input='hello', response_format='wav')
    if case in ('read-timeout', 'admission-deadline'):
        with pytest.raises(RouterException):
            await AudioService.speech(None, payload, request_id='req_fixture')
        assert upstream.await_count == (1 if case == 'read-timeout' else 0)
        assert failures.call_count == (1 if case == 'read-timeout' else 0)
        first.finish.assert_awaited_once_with(success=False, dispatched=case == 'read-timeout',
            usage=usage if case == 'read-timeout' else None)
    else:
        assert await AudioService.speech(None, payload, request_id='req_fixture') == result
        assert upstream.await_count == (2 if case == 'auth-fallback' else 1)
        first.finish.assert_awaited_once_with(success=case == 'success', dispatched=True,
            usage=usage if case == 'success' else None)
