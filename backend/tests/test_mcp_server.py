"""Read-only MCP protocol checks; synthetic HTTP only, no provider traffic."""
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import httpx
import pytest

pytest.importorskip('mcp')
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.shared.memory import create_connected_server_and_client_session

TOKEN = 'synthetic-admin-session-do-not-use'
SECRET = 'sk-proj-' + 'z' * 32
TOOLS = {'project_status', 'list_providers', 'list_modules', 'list_profiles',
         'list_models', 'list_routes', 'list_proxies', 'get_request_logs', 'get_usage'}


def test_entrypoint_exists():
    assert importlib.util.find_spec('app.mcp_server') is not None


def payloads():
    return {
        '/api/health/ready': {'ready': True},
        '/api/admin/dashboard/stats': {'total_models': 3, 'requests_24h': 0, 'success_rate_24h': 100, 'credentials': SECRET},
        '/api/admin/providers': [{'id': 1, 'name': 'Fixture', 'enabled': True, 'configuration': {'api_key': SECRET}, 'extra_headers': {'Authorization': TOKEN}}],
        '/api/admin/modules': [{'manifest': {'id': 'fixture', 'name': 'Fixture', 'version': '1', 'fields': [{'default': SECRET}]}, 'status': 'ready', 'provider_id': 1, 'profiles_count': 1, 'models_count': 3, 'notes': TOKEN}],
        '/api/admin/credentials': [{'id': 1, 'name': 'Fixture', 'provider_id': 1, 'enabled': True, 'proxy_id': 7, 'last_checked_at': None, 'masked_key': SECRET, 'metadata_json': {'token': TOKEN}}],
        '/api/admin/modules/fixture/profiles': [{'id': 1, 'name': 'Fixture', 'module_id': 'fixture', 'proxy_id': 7, 'fields': {'cookie': SECRET}, 'file_path': '/private/auth.json', 'last_error': TOKEN}],
        '/api/admin/models': [{'id': i, 'provider_id': 1, 'provider_model_id': f'fixture-{i}', 'display_name': f'Fixture {i}', 'available': i != 2, 'is_visible': True, 'context_length': 8192, 'capabilities': {'chat': True, 'vision': False, 'secret': TOKEN}, 'limits': {'context_length': 8192, 'raw_details': {'api_key': SECRET}}} for i in range(1, 4)],
        '/api/admin/routes': [{'id': 1, 'name': 'Route', 'system_prompt': SECRET, 'candidates': [{'id': 2, 'model_id': 1, 'priority_order': 0, 'is_active': True, 'configuration': SECRET}]}],
        '/api/admin/fusion': [{'id': 2, 'name': 'Fusion', 'system_prompt': SECRET, 'participants': [{'id': 3, 'model_id': 1, 'is_active': True}]}],
        '/api/admin/judges': [{'id': 3, 'name': 'Judge', 'system_prompt': SECRET, 'candidates': []}],
        '/api/admin/proxies': [{'id': 7, 'name': 'Proxy', 'host': 'proxy.invalid', 'port': 1080, 'username': SECRET, 'password': TOKEN, 'last_error': SECRET}],
        '/api/admin/logs': [{'id': 1, 'request_id': 'fixture-request', 'status_code': 403, 'error_category': 'AUTH_ERROR', 'error_message': SECRET, 'prompt_content': SECRET, 'response_content': TOKEN, 'metadata_json': {'Authorization': SECRET}, 'attempts': [{'attempt_number': 1, 'http_status': 403, 'error_category': 'AUTH_ERROR', 'error_message': TOKEN}]}],
        '/api/admin/logs/summary': {'total_requests': 0, 'total_errors': 0, 'error_rate': 0, 'avg_latency_ms': 0, 'total_cost_usd': 0, 'unknown': SECRET},
    }


def server_for(handler):
    from app.mcp_server import create_server
    return create_server(base_url='http://127.0.0.1:8000', token=TOKEN, transport=httpx.MockTransport(handler))


@pytest.mark.asyncio
async def test_all_tools_are_read_only_projected_and_paginated():
    calls = []
    data = payloads()
    data['/api/admin/providers'][0]['name'] = SECRET + ' ' + TOKEN
    data['/api/admin/models'][0]['display_name'] = SECRET + ' ' + TOKEN

    def handle(req):
        calls.append(req)
        assert req.method == 'GET' and req.url.path in data
        assert req.headers['Authorization'] == 'Bearer ' + TOKEN
        return httpx.Response(200, json=data[req.url.path], headers={'X-Total-Count': '1'})

    async with create_connected_server_and_client_session(server_for(handle)) as client:
        listed = await client.list_tools()
        assert {t.name for t in listed.tools} == TOOLS
        assert all(t.annotations.readOnlyHint and not t.annotations.destructiveHint and t.outputSchema for t in listed.tools)
        assert all(not {'ctx', 'token', 'url', 'path', 'method', 'sql', 'command'} & set(t.inputSchema.get('properties', {})) for t in listed.tools)
        for tool, arguments in [
            ('project_status', {}), ('list_providers', {}), ('list_modules', {}),
            ('list_profiles', {}), ('list_profiles', {'module_id': 'fixture'}),
            ('list_models', {'limit': 1}), ('list_models', {'available_only': True}),
            ('list_routes', {}), ('list_routes', {'kind': 'fusion'}), ('list_routes', {'kind': 'judge'}),
            ('list_proxies', {}), ('get_request_logs', {}), ('get_usage', {}),
        ]:
            result = await client.call_tool(tool, arguments)
            assert not result.isError, result
            assert result.structuredContent
            wire = result.model_dump_json()
            assert SECRET not in wire and TOKEN not in wire
            for field in ('prompt_content', 'response_content', 'error_message', 'metadata_json', 'raw_details', 'file_path', 'system_prompt'):
                assert field not in wire
            body = result.structuredContent
            if tool == 'project_status':
                assert body['backend_ready'] is True and body['stats']['success_rate_24h'] is None
            if tool == 'list_models' and arguments == {'limit': 1}:
                assert body['total'] == 3 and len(body['items']) == 1 and body['next_offset'] == 1
            if tool == 'list_models' and arguments.get('available_only'):
                assert body['total'] == 2
            if tool == 'get_usage':
                assert body['stats']['error_rate'] is None and body['stats']['avg_latency_ms'] is None
        for tool, arguments in [('update_route', {}), ('sync_module_models', {}), ('run_command', {})]:
            assert (await client.call_tool(tool, arguments)).isError
    assert calls and all(r.method == 'GET' for r in calls)
    assert not any('/limits' in r.url.path or '/subscription-limits' in r.url.path for r in calls)


@pytest.mark.asyncio
@pytest.mark.parametrize('name,arguments', [
    ('list_profiles', {'module_id': '../models/fetch-all'}),
    ('list_profiles', {'module_id': 'fixture%2f..'}),
    ('list_models', {'limit': 101}), ('list_models', {'limit': 0}),
    ('list_models', {'limit': True}), ('list_models', {'provider_id': -1}),
    ('get_request_logs', {'offset': -1}), ('get_request_logs', {'start_date': 'bad-date'}),
    ('get_request_logs', {'start_date': '2026-10-23', 'end_date': '2026-10-22'}),
    ('list_routes', {'kind': 'http://evil.invalid'}),
])
async def test_invalid_arguments_never_reach_backend(name, arguments):
    calls = []
    async with create_connected_server_and_client_session(server_for(lambda r: calls.append(r))) as client:
        assert (await client.call_tool(name, arguments)).isError
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize('status', [301, 307, 401, 403, 404, 429, 500, 503])
async def test_http_errors_do_not_leak_or_follow_redirects(status):
    calls = []
    def handle(req):
        calls.append(req)
        return httpx.Response(status, json={'detail': TOKEN + SECRET}, headers={'Location': 'http://evil.invalid/' + SECRET})
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool('list_models', {})
        assert result.isError and SECRET not in result.model_dump_json() and TOKEN not in result.model_dump_json()
    assert len(calls) == 1


@pytest.mark.asyncio
async def test_transport_failures_and_malformed_data_fail_closed():
    def disconnect(req):
        raise httpx.ConnectError(TOKEN + SECRET, request=req)
    for handle in (disconnect, lambda r: httpx.Response(200, text=SECRET),
                   lambda r: httpx.Response(200, json={'models': []}),
                   lambda r: httpx.Response(200, json=[{'id': {'token': SECRET}}])):
        async with create_connected_server_and_client_session(server_for(handle)) as client:
            result = await client.call_tool('list_models', {})
            assert result.isError and SECRET not in result.model_dump_json() and TOKEN not in result.model_dump_json()


@pytest.mark.parametrize('url', ['http://evil.invalid', 'https://example.com', 'http://127.0.0.1@evil.invalid',
                                 'http://127.0.0.1/x', 'http://127.0.0.1?token=x', 'file:///etc/passwd'])
def test_only_local_backend_origin_is_accepted(url):
    from app.mcp_server import create_server
    with pytest.raises(ValueError):
        create_server(base_url=url, token=TOKEN)


def test_token_is_required_and_not_a_tool_argument(monkeypatch):
    from app.mcp_server import create_server
    monkeypatch.delenv('MYAIROUTER_ADMIN_TOKEN', raising=False)
    for token in (None, '', 'bad\r\ntoken'):
        with pytest.raises(ValueError):
            create_server(token=token)


@pytest.mark.asyncio
async def test_real_stdio_process_handshake_and_http_calls():
    requests = []
    data = payloads()
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            requests.append((self.command, self.path, self.headers.get('Authorization')))
            body = json.dumps(data.get(self.path, [])).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        def log_message(self, *_):
            pass
    backend = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = threading.Thread(target=backend.serve_forever, daemon=True)
    thread.start()
    env = {k:v for k,v in os.environ.items() if k in ('PATH', 'HOME', 'LANG', 'TMPDIR')}
    env.update(MYAIROUTER_URL=f'http://127.0.0.1:{backend.server_port}', MYAIROUTER_ADMIN_TOKEN=TOKEN, PYTHONDONTWRITEBYTECODE='1')
    parameters = StdioServerParameters(command=str(Path(sys.executable).parent / 'myairouter-mcp'), args=[],
                                       cwd=str(Path.home()), env=env)
    try:
        async with stdio_client(parameters) as (read, write):
            async with ClientSession(read, write) as client:
                await client.initialize()
                assert {t.name for t in (await client.list_tools()).tools} == TOOLS
                status = await client.call_tool('project_status', {})
                assert not status.isError and status.structuredContent['backend_ready'] is True
                models = await client.call_tool('list_models', {'limit': 2})
                assert not models.isError and len(models.structuredContent['items']) == 2
                assert models.structuredContent['next_offset'] == 2
                assert SECRET not in models.model_dump_json()
    finally:
        backend.shutdown()
        backend.server_close()
        thread.join(timeout=5)
    assert not thread.is_alive()
    assert requests and all(method == 'GET' and auth == 'Bearer ' + TOKEN for method, _, auth in requests)


@pytest.mark.asyncio
async def test_same_day_end_date_and_response_boundaries(monkeypatch):
    from app import mcp_server
    calls = []
    def handle(req):
        calls.append(req)
        return httpx.Response(200, json=payloads()['/api/admin/logs'])
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool('get_request_logs', {'start_date': '2026-10-23T12:00:00Z', 'end_date': '2026-10-23'})
        assert not result.isError
        assert calls[0].url.params['end_date'] == '2026-10-23'
    monkeypatch.setattr(mcp_server, 'MAX_RESPONSE_BYTES', 32)
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool('list_models', {})
        assert result.isError and SECRET not in result.model_dump_json()


@pytest.mark.asyncio
async def test_existing_admin_api_with_fixture_database_and_real_jwt(monkeypatch, request):
    from sqlalchemy import select, func, event
    from app.core.database import AsyncSessionLocal, engine
    from app.core.config import settings
    from app.main import app
    from app.models.entities import Provider, ProviderCredential, DiscoveredModel, RequestLog
    from app.modules.loader import ModuleLoader, LoadedModule
    from app.modules.base import ModuleManifest
    from app.services.auth_service import AuthService
    from app.core.crypto import encrypt_secret
    from app.mcp_server import create_server
    import uuid

    from conftest import TEST_DB_PATH
    fixture_db = Path(engine.url.database).resolve()
    assert fixture_db == Path(TEST_DB_PATH).resolve()
    assert Path(AsyncSessionLocal.kw['bind'].url.database).resolve() == fixture_db
    module_id = 'mcp_fixture_' + uuid.uuid4().hex[:8]
    manifest = ModuleManifest(id=module_id, name='MCP fixture', fields=[{'key': 'api_key', 'label': 'Key', 'type': 'password', 'default': SECRET}])
    monkeypatch.setattr(ModuleLoader, '_modules', {module_id: LoadedModule(manifest=manifest)})
    async with AsyncSessionLocal() as db:
        provider = Provider(name='MCP fixture', slug='module_' + module_id, adapter_type='custom_module', base_url='module://' + module_id,
                            configuration={'module_id': module_id, 'secret': SECRET}, extra_headers={'Authorization': SECRET}, enabled=True)
        db.add(provider)
        await db.flush()
        cred = ProviderCredential(provider_id=provider.id, name='Fixture profile', encrypted_api_key=encrypt_secret(json.dumps({'api_key': SECRET})),
                                  key_fingerprint=uuid.uuid4().hex, masked_key='masked-fixture', enabled=True)
        db.add(cred)
        await db.flush()
        model = DiscoveredModel(provider_id=provider.id, credential_id=cred.id, provider_model_id='mcp-fixture-free',
                                display_name='MCP fixture free', canonical_slug=module_id + '/mcp-fixture-free',
                                capabilities={'chat': True, 'vision': False}, context_length=8192, max_output_tokens=1024,
                                enabled=True, available=True, is_visible=True)
        db.add(model)
        await db.commit()
        pid = provider.id
        count_before = await db.scalar(select(func.count(RequestLog.id)))
    writes = []
    def observe_sql(conn, cursor, statement, parameters, context, executemany):
        if statement.lstrip().split(None, 1)[0].upper() not in ('SELECT', 'PRAGMA'):
            writes.append(statement.lstrip().split(None, 1)[0].upper())
    event.listen(engine.sync_engine, 'before_cursor_execute', observe_sql)
    request.addfinalizer(lambda: event.remove(engine.sync_engine, 'before_cursor_execute', observe_sql))
    token = AuthService.create_access_token(settings.ADMIN_USERNAME)
    server = create_server(base_url='http://127.0.0.1:8000', token=token, transport=httpx.ASGITransport(app=app))
    async with create_connected_server_and_client_session(server) as client:
        for name, arguments in [('project_status', {}), ('list_providers', {}), ('list_modules', {}),
                                ('list_profiles', {'module_id': module_id}), ('list_models', {'provider_id': pid}),
                                ('list_routes', {}), ('list_routes', {'kind': 'fusion'}), ('list_routes', {'kind': 'judge'}),
                                ('list_proxies', {}), ('get_request_logs', {'limit': 1}), ('get_usage', {})]:
            result = await client.call_tool(name, arguments)
            assert not result.isError, result
            assert SECRET not in result.model_dump_json() and token not in result.model_dump_json()
            if name == 'list_models':
                assert result.structuredContent['total'] == 1
                assert result.structuredContent['items'][0]['context_length'] == 8192
    rejected = create_server(base_url='http://127.0.0.1:8000', token=TOKEN, transport=httpx.ASGITransport(app=app))
    async with create_connected_server_and_client_session(rejected) as client:
        assert (await client.call_tool('list_models', {})).isError
    async with AsyncSessionLocal() as db:
        assert await db.scalar(select(func.count(RequestLog.id))) == count_before
    assert not writes


@pytest.mark.asyncio
@pytest.mark.parametrize('count,failed,total,next_offset', [(None, False, None, 1), ('1', False, 1, None), ('0', True, None, None), ('invalid', True, None, None)])
async def test_log_count_is_truthful(count, failed, total, next_offset):
    def handle(req):
        return httpx.Response(200, json=payloads()['/api/admin/logs'], headers={'X-Total-Count': count} if count is not None else {})
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool('get_request_logs', {'limit': 1})
        assert result.isError is failed
        if not failed:
            assert result.structuredContent['total'] == total
            assert result.structuredContent['next_offset'] == next_offset


def test_security_package_keeps_public_exports():
    import app.security as security
    from app.security.credential_masker import redact_credentials
    assert security.redact_credentials is redact_credentials
    assert all(getattr(security, name) is not None for name in security.__all__)


def test_import_does_not_load_database_settings_or_application():
    code = "import sys; import app.mcp_server; assert not {'app.main', 'app.core.config', 'app.core.database'} & set(sys.modules)"
    subprocess.run([sys.executable, '-B', '-c', code], cwd=Path(__file__).resolve().parents[1], check=True)
