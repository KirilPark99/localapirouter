"""MCP speech protocol regressions; synthetic backend/audio only."""
import base64
import gzip
import hashlib
import io
import json
import wave
from unittest.mock import AsyncMock

import httpx
import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.shared.memory import create_connected_server_and_client_session
from app.mcp_server import create_server

TOKEN = 'synthetic-admin-session'
PRIVATE = 'private-speech-input-never-echo'
ARGUMENTS = {'request': {'model': 'google/gemini-3.1-flash-tts-preview', 'input': PRIVATE}}


def audio():
    out = io.BytesIO()
    with wave.open(out, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(24000)
        wav.writeframes(b'\x01\x00' * 2400)
    return out.getvalue()


def server(handler):
    return create_server(base_url='http://127.0.0.1:8000', token=TOKEN, transport=httpx.MockTransport(handler))


@pytest.mark.asyncio
async def test_speech_is_independent_opt_in(monkeypatch):
    monkeypatch.delenv('MYAIROUTER_ENABLE_TTS', raising=False)
    async with create_connected_server_and_client_session(server(lambda r: pytest.fail('No network expected'))) as client:
        tools = {t.name for t in (await client.list_tools()).tools}
        assert 'generate_speech' not in tools and len(tools) == 9
    monkeypatch.setenv('MYAIROUTER_ENABLE_TTS', '1')
    async with create_connected_server_and_client_session(server(lambda r: pytest.fail('No network expected'))) as client:
        tools = {t.name: t for t in (await client.list_tools()).tools}
        assert 'generate_speech' in tools
        tool = tools['generate_speech']
        assert len(tools) == 10 and tool.outputSchema
        assert tool.annotations.readOnlyHint is False and tool.annotations.idempotentHint is False
        assert tool.annotations.openWorldHint is True
        assert {'request', 'router_key_id'} == set(tool.inputSchema['properties'])
        assert {'path', 'url', 'api_key', 'filename'}.isdisjoint(tool.inputSchema['properties'])


@pytest.mark.asyncio
async def test_speech_returns_native_audio_and_safe_structured_metadata(monkeypatch):
    monkeypatch.setenv('MYAIROUTER_ENABLE_TTS', '1')
    calls, wav = [], audio()
    def upstream(request):
        calls.append(request)
        assert request.method == 'POST' and request.url.path == '/v1/audio/speech'
        assert request.headers['authorization'] == 'Bearer ' + TOKEN
        assert request.headers['x-router-key-id'] == '7'
        body = json.loads(request.content)
        assert body == {**ARGUMENTS['request'], 'response_format': 'wav', 'speed': 1}
        return httpx.Response(200, content=gzip.compress(wav), headers={
            'Content-Type': 'audio/wav', 'Content-Encoding': 'gzip', 'X-Request-Id': 'req_fixture'})
    async with create_connected_server_and_client_session(server(upstream)) as client:
        result = await client.call_tool('generate_speech', {**ARGUMENTS, 'router_key_id': 7})
    assert not result.isError, result
    chunks = [c for c in result.content if c.type == 'audio']
    assert len(chunks) == 1 and chunks[0].mimeType == 'audio/wav'
    assert base64.b64decode(chunks[0].data) == wav
    meta = result.structuredContent
    assert meta['model'] == ARGUMENTS['request']['model'] and meta['mime_type'] == 'audio/wav'
    assert meta['audio_bytes'] == len(wav) and meta['sha256'] == hashlib.sha256(wav).hexdigest()
    assert meta['request_id'] == 'req_fixture'
    assert PRIVATE not in result.model_dump_json() and TOKEN not in result.model_dump_json()
    assert len(calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize('change', [
    {'request': {'model': 'x', 'input': ''}}, {'request': {'model': 'x', 'input': ' '}},
    {'request': {'model': 'x', 'input': 'x' * 4097}},
    {'request': {**ARGUMENTS['request'], 'voice': ''}},
    {'request': {**ARGUMENTS['request'], 'response_format': 'pcm'}},
    {'request': {**ARGUMENTS['request'], 'speed': 4.1}},
    {'request': {**ARGUMENTS['request'], 'stream': True}},
    {'router_key_id': True}, {'router_key_id': 0}, {'path': PRIVATE}, {PRIVATE: PRIVATE},
])
async def test_invalid_speech_arguments_are_private_and_never_dispatch(monkeypatch, caplog, change):
    monkeypatch.setenv('MYAIROUTER_ENABLE_TTS', '1')
    calls = []
    async with create_connected_server_and_client_session(server(lambda r: calls.append(r))) as client:
        result = await client.call_tool('generate_speech', {**ARGUMENTS, **change})
        assert result.isError and PRIVATE not in result.model_dump_json()
    assert not calls and PRIVATE not in caplog.text


@pytest.mark.asyncio
@pytest.mark.parametrize('failure', ['redirect', '429', '500', 'timeout', 'mime', 'empty', 'oversize'])
async def test_speech_failures_do_not_leak_or_retry(monkeypatch, failure):
    from app import mcp_server
    monkeypatch.setenv('MYAIROUTER_ENABLE_TTS', '1')
    calls = []
    def upstream(request):
        calls.append(request)
        if failure == 'timeout':
            raise httpx.ReadTimeout(TOKEN + PRIVATE)
        if failure in ('redirect', '429', '500'):
            return httpx.Response(307 if failure == 'redirect' else int(failure),
                json={'error': {'message': TOKEN + PRIVATE}}, headers={'Location': 'https://invalid/' + TOKEN})
        if failure == 'mime':
            return httpx.Response(200, json={'secret': TOKEN})
        return httpx.Response(200, content=b'' if failure == 'empty' else audio(), headers={'Content-Type': 'audio/wav'})
    if failure == 'oversize':
        monkeypatch.setattr(mcp_server, 'MAX_SPEECH_BYTES', 100)
    async with create_connected_server_and_client_session(server(upstream)) as client:
        result = await client.call_tool('generate_speech', ARGUMENTS)
        assert result.isError and TOKEN not in result.model_dump_json() and PRIVATE not in result.model_dump_json()
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_speech_catalog_recognizes_legacy_rows_without_settings_or_refresh():
    rows = [{'id': 1, 'provider_model_id': 'gemini-3.1-flash-tts-preview', 'canonical_slug': 'google/gemini-3.1-flash-tts-preview',
        'model_type': 'openai', 'capabilities': {'chat': True}, 'supported_endpoints': ['/chat/completions']}]
    calls = []
    def upstream(request):
        calls.append(request)
        return httpx.Response(200, json=rows)
    async with create_connected_server_and_client_session(server(upstream)) as client:
        result = await client.call_tool('list_models', {})
    assert not result.isError
    model = result.structuredContent['items'][0]
    assert model['model_type'] == 'tts' and model['capabilities']['text_to_speech'] is True
    assert model['capabilities']['chat'] is False and model['supported_endpoints'] == ['/audio/speech']
    assert len(calls) == 1 and calls[0].method == 'GET'


@pytest.mark.asyncio
@pytest.mark.parametrize('key_only', [False, True])
async def test_mcp_speech_uses_real_api_auth_key_scope_and_usage(monkeypatch, key_only):
    import uuid
    from fastapi import FastAPI
    from sqlalchemy import select
    from app.api.v1.router import router
    from app.core.config import settings
    from app.core.crypto import encrypt_secret
    from app.core.database import AsyncSessionLocal
    from app.core.http_client import http_client_manager
    from app.models.entities import Provider, ProviderCredential, DiscoveredModel, RequestLog
    from app.schemas.entities import RouterApiKeyCreate
    from app.services.auth_service import AuthService
    from app.services.api_key_service import ApiKeyService
    slug = 'mcp-tts-' + uuid.uuid4().hex[:8]
    canonical = slug + '/gemini-3.1-flash-tts-preview'
    async with AsyncSessionLocal() as db:
        provider = Provider(name=slug, slug=slug, adapter_type='google', base_url='https://fixture.invalid/v1beta')
        db.add(provider)
        await db.flush()
        cred = ProviderCredential(provider_id=provider.id, name=slug, encrypted_api_key=encrypt_secret('synthetic'),
            key_fingerprint=slug, masked_key='synthetic')
        db.add(cred)
        await db.flush()
        db.add(DiscoveredModel(provider_id=provider.id, credential_id=cred.id, provider_model_id='gemini-3.1-flash-tts-preview',
            display_name=slug, canonical_slug=canonical, model_type='openai', capabilities={'chat': True},
            supported_endpoints=['/chat/completions']))
        db.add(DiscoveredModel(provider_id=provider.id, credential_id=cred.id, provider_model_id='other-tts',
            display_name='Other TTS', canonical_slug=slug + '/other-tts', model_type='tts'))
        await db.commit()
        key = await ApiKeyService.create_key(db, RouterApiKeyCreate(name=slug, permissions=['direct'],
            allowed_models=[canonical], request_limit=1))
    wire_calls = []
    def google(request):
        wire_calls.append(request)
        assert request.url.host == 'fixture.invalid' and request.headers['x-goog-api-key'] == 'synthetic'
        return httpx.Response(200, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [
            {'inlineData': {'mimeType': 'audio/L16;rate=24000', 'data': base64.b64encode(b'\x01\x00' * 2400).decode()}}]}}],
            'usageMetadata': {'promptTokenCount': 8, 'candidatesTokenCount': 3, 'totalTokenCount': 11,
                'candidatesTokensDetails': [{'modality': 'AUDIO', 'tokenCount': 3}]}})
    app = FastAPI()
    app.include_router(router)
    mcp = create_server(base_url='http://127.0.0.1:8000', transport=httpx.ASGITransport(app=app), enable_tts=True,
        api_key=key.raw_api_key if key_only else None, token='' if key_only else AuthService.create_access_token(settings.ADMIN_USERNAME))
    async with httpx.AsyncClient(transport=httpx.MockTransport(google)) as wire:
        monkeypatch.setattr(http_client_manager, 'get_client', AsyncMock(return_value=wire))
        async with create_connected_server_and_client_session(mcp) as client:
            args = {'request': {'model': canonical, 'input': 'Synthetic TTS check'}}
            if key_only:
                tools = {t.name: t for t in (await client.list_tools()).tools}
                assert set(tools) == {'list_models', 'generate_speech'}
                assert set(tools['generate_speech'].inputSchema['properties']) == {'request'}
                catalog = await client.call_tool('list_models', {'query': slug})
                assert not catalog.isError and [r['id'] for r in catalog.structuredContent['items']] == [canonical]
                assert (await client.call_tool('project_status', {})).isError
                assert (await client.call_tool('generate_speech', {**args, 'router_key_id': key.id})).isError
                denied = await client.call_tool('generate_speech', {'request': {**args['request'], 'model': slug + '/other-tts'}})
                assert denied.isError and 'HTTP 403' in denied.model_dump_json()
                assert key.raw_api_key not in denied.model_dump_json()
                assert not wire_calls
            else:
                args = {**args, 'router_key_id': key.id}
            first = await client.call_tool('generate_speech', args)
            assert not first.isError and first.structuredContent['audio_bytes'] == len(audio())
            exhausted = await client.call_tool('generate_speech', args)
            expected_status = 'HTTP 401' if key_only else 'HTTP 429'  # Direct key auth checks exhaustion before admission.
            assert exhausted.isError and expected_status in exhausted.model_dump_json()
    assert len(wire_calls) == 1
    async with AsyncSessionLocal() as db:
        logs = list((await db.execute(select(RequestLog).where(RequestLog.requested_model == canonical))).scalars())
        current = await ApiKeyService.get_key(db, key.id)
        assert current.total_requests == 1 and len(logs) == 1
        assert logs[0].status == 'SUCCESS' and logs[0].mode == 'TTS'
        dispatch = logs[0].metadata_json['telemetry']['dispatches'][0]
        assert dispatch['usage']['output_audio_tokens'] == 3 and dispatch['cost_usd'] is None


@pytest.mark.asyncio
async def test_key_mode_stdio_uses_env_and_only_inference_endpoints(tmp_path):
    import os
    import sys
    import threading
    from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
    from pathlib import Path

    key = 'sk-router-' + 'a' * 48
    model = ARGUMENTS['request']['model']
    calls = []

    class Backend(BaseHTTPRequestHandler):
        def handle_call(self):
            calls.append((self.command, self.path, self.headers.get('Authorization'), self.headers.get('X-Router-Key-Id')))
            if self.path == '/v1/models':
                body = json.dumps({'data': [{'id': model}, {'id': 'route/other-tts'}, {'id': 'fixture/chat'}]}).encode()
                mime = 'application/json'
            else:
                args = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                assert args['model'] == model
                body, mime = audio(), 'audio/wav'
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        do_GET = do_POST = handle_call

        def log_message(self, format, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), Backend) as backend:
        worker = threading.Thread(target=backend.serve_forever, daemon=True)
        worker.start()
        params = StdioServerParameters(command=str(Path(sys.executable).parent / 'myairouter-mcp'), cwd=str(tmp_path),
            env={'HOME': str(tmp_path), 'PATH': os.defpath, 'PYTHONDONTWRITEBYTECODE': '1',
                 'MYAIROUTER_URL': f'http://127.0.0.1:{backend.server_port}',
                 'MYAIROUTER_API_KEY': key, 'MYAIROUTER_ENABLE_TTS': '1'})
        try:
            async with stdio_client(params) as (read, write), ClientSession(read, write) as client:
                await client.initialize()
                catalog = await client.call_tool('list_models', {})
                assert not catalog.isError and [r['id'] for r in catalog.structuredContent['items']] == [model]
                result = await client.call_tool('generate_speech', ARGUMENTS)
                assert not result.isError and key not in result.model_dump_json()
                assert base64.b64decode(next(c.data for c in result.content if c.type == 'audio')) == audio()
        finally:
            backend.shutdown()
            worker.join(timeout=5)
    assert calls == [('GET', '/v1/models', 'Bearer ' + key, None),
                     ('POST', '/v1/audio/speech', 'Bearer ' + key, None)]


@pytest.mark.parametrize('conflict', [{'token': TOKEN}, {'enable_profile_create': True}, {'enable_profile_login': True}])
def test_key_mode_rejects_admin_options(conflict):
    with pytest.raises(ValueError, match='API key mode'):
        create_server(api_key='sk-router-' + 'a' * 48, **conflict)


def test_key_mode_requires_valid_key_and_explicit_tts_opt_in():
    with pytest.raises(ValueError, match='MYAIROUTER_ENABLE_TTS=1'):
        create_server(token='', api_key='sk-router-' + 'a' * 48, enable_tts=False)
    with pytest.raises(ValueError, match='MYAIROUTER_API_KEY') as error:
        create_server(token='', api_key=PRIVATE, enable_tts=True)
    assert PRIVATE not in str(error.value)
