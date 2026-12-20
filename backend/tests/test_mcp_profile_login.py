"""Opt-in MCP login contract: memory protocol + synthetic HTTP, never a real login."""
import json

import httpx
import pytest

pytest.importorskip('mcp')
from mcp.shared.memory import create_connected_server_and_client_session

from app.mcp_server import create_server

TOKEN = 'synthetic-private-admin-session'
SECRET = 'sk-proj-' + 'z' * 32
SESSION = 'x' * 43
BASE_TOOLS = {'project_status', 'list_providers', 'list_modules', 'list_profiles',
              'list_models', 'list_routes', 'list_proxies', 'get_request_logs', 'get_usage'}
LOGIN_TOOLS = {'start_profile_login', 'profile_login_state', 'profile_login_action',
               'save_profile_login', 'cancel_profile_login'}
SNAPSHOT_FIELDS = {'session_id', 'module_id', 'proxy_id', 'name', 'status', 'expires_in',
                   'origin', 'snapshot_id', 'needs_user', 'elements'}
ELEMENT_FIELDS = {'id', 'tag', 'type', 'label', 'requires_user'}
SAVED_FIELDS = {'id', 'module_id', 'name', 'enabled', 'status', 'proxy_id', 'priority', 'weight'}


def server_for(handler, enabled=True):
    return create_server(base_url='http://127.0.0.1:8000', token=TOKEN,
                         transport=httpx.MockTransport(handler), enable_profile_login=enabled)


def snapshot(module='agy_cli', status='pending'):
    return {'session_id': SESSION, 'module_id': module, 'proxy_id': 7, 'name': 'Fixture',
            'status': status, 'expires_in': 120, 'origin': 'https://accounts.example',
            'snapshot_id': 'snapshot-fixture-1', 'needs_user': True,
            'elements': [{'id': 0, 'tag': 'button', 'type': 'submit',
                          'label': 'Continue ' + SECRET + ' ' + TOKEN, 'requires_user': False,
                          'value': SECRET, 'password': SECRET, 'selector': SECRET}],
            'auth_url': 'https://accounts.example/?code=' + SECRET,
            'body': SECRET, 'cookies': [SECRET], 'token': TOKEN, 'error': SECRET}


def saved(module='agy_cli'):
    return {'id': 12, 'module_id': module, 'name': 'Fixture', 'enabled': True,
            'status': 'active', 'proxy_id': 7, 'priority': 1, 'weight': 1,
            'fields': {'refresh_token': SECRET}, 'cookies': SECRET, 'token': TOKEN}


def assert_safe(result):
    assert not result.isError, result
    wire = result.model_dump_json()
    assert SECRET not in wire and TOKEN not in wire
    for field in ('auth_url', 'cookies', 'password', 'selector', 'refresh_token', 'body'):
        assert field not in result.structuredContent
    return result.structuredContent


@pytest.mark.asyncio
@pytest.mark.parametrize('environment,override,enabled', [(None, None, False), ('0', None, False),
                                                        ('true', None, False), ('1', None, True),
                                                        ('1', False, False), (None, True, True)])
async def test_opt_in_and_tool_surface(monkeypatch, environment, override, enabled):
    if environment is None:
        monkeypatch.delenv('MYAIROUTER_ENABLE_PROFILE_LOGIN', raising=False)
    else:
        monkeypatch.setenv('MYAIROUTER_ENABLE_PROFILE_LOGIN', environment)
    calls = []
    async with create_connected_server_and_client_session(server_for(lambda r: calls.append(r), override)) as client:
        tools = (await client.list_tools()).tools
        assert {t.name for t in tools} == BASE_TOOLS | (LOGIN_TOOLS if enabled else set())
        for tool in tools:
            assert tool.outputSchema
            forbidden = {'ctx', 'token', 'password', 'otp', 'captcha', 'callback', 'url', 'path',
                         'method', 'sql', 'command', 'code', 'fields', 'profile_id'}
            assert not forbidden & set(tool.inputSchema.get('properties', {}))
            if tool.name in LOGIN_TOOLS:
                assert tool.annotations.readOnlyHint is False
                assert tool.annotations.idempotentHint is False
        if not enabled:
            for name in LOGIN_TOOLS:
                assert (await client.call_tool(name, {})).isError
        for name in ('http_request', 'execute_sql', 'run_shell', 'update_profile'):
            assert (await client.call_tool(name, {})).isError
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize('module', ['agy_cli', 'codex_cli', 'chatgpt_web'])
async def test_full_workflow_exact_requests_and_projected_results(module):
    calls = []
    prefix = f'/api/admin/modules/{module}/agent-login/'
    authorized = False

    def handle(req):
        nonlocal authorized
        calls.append((req.method, req.url.path, json.loads(req.content) if req.content else None))
        assert req.headers['Authorization'] == 'Bearer ' + TOKEN
        assert not req.url.query
        if req.url.path.endswith('/save'):
            assert authorized
            return httpx.Response(200, json=saved(module))
        if req.method == 'DELETE':
            return httpx.Response(200, json={'success': True, 'token': TOKEN})
        if req.method == 'GET':
            authorized = True
        return httpx.Response(200, json=snapshot(module, 'authorized' if authorized else 'pending'))

    args = {'module_id': module, 'session_id': SESSION}
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        start = assert_safe(await client.call_tool('start_profile_login', {'module_id': module, 'name': 'Fixture', 'proxy_id': 7}))
        assert set(start) == SNAPSHOT_FIELDS and start['proxy_id'] == 7 and start['status'] == 'pending'
        assert set(start['elements'][0]) == ELEMENT_FIELDS
        for action, email in [('click', None), ('fill_email', 'fixture@example.invalid')]:
            result = assert_safe(await client.call_tool('profile_login_action', {
                **args, 'snapshot_id': 'snapshot-fixture-1', 'element_id': 0, 'action': action, 'email': email}))
            assert set(result) == SNAPSHOT_FIELDS
        state = assert_safe(await client.call_tool('profile_login_state', args))
        assert state['status'] == 'authorized'
        profile = assert_safe(await client.call_tool('save_profile_login', args))
        assert set(profile) == SAVED_FIELDS and profile['id'] == 12 and profile['proxy_id'] == 7
        assert assert_safe(await client.call_tool('cancel_profile_login', args)) == {'success': True}
    assert calls == [
        ('POST', prefix + 'start', {'name': 'Fixture', 'proxy_id': 7}),
        ('POST', prefix + SESSION + '/action', {'snapshot_id': 'snapshot-fixture-1', 'element_id': 0, 'action': 'click', 'email': None}),
        ('POST', prefix + SESSION + '/action', {'snapshot_id': 'snapshot-fixture-1', 'element_id': 0, 'action': 'fill_email', 'email': 'fixture@example.invalid'}),
        ('GET', prefix + SESSION, None), ('POST', prefix + SESSION + '/save', {}),
        ('DELETE', prefix + SESSION, None),
    ]


START = {'module_id': 'agy_cli', 'name': 'Fixture', 'proxy_id': 7}
ACTION = {'module_id': 'agy_cli', 'session_id': SESSION, 'snapshot_id': 'snapshot-fixture-1',
          'element_id': 0, 'action': 'click'}


@pytest.mark.asyncio
@pytest.mark.parametrize('tool,args', [
    *[('start_profile_login', {**START, 'module_id': v}) for v in
      ('gemini_cli', 'codex_web', '../agy_cli', 'agy_cli%2f..', 'AGY_CLI')],
    *[('start_profile_login', {**START, 'proxy_id': v}) for v in (None, 0, -1, True, '7')],
    ('start_profile_login', {'module_id': 'agy_cli', 'name': 'Fixture'}),
    ('start_profile_login', {**START, 'name': ''}),
    ('start_profile_login', {**START, 'name': '   '}),
    ('start_profile_login', {**START, 'name': 'x' * 101}),
    *[('profile_login_state', {'module_id': 'agy_cli', 'session_id': v}) for v in
      ('x' * 42, 'x' * 44, '../' + 'x' * 40, 'x' * 42 + '\n')],
    ('profile_login_action', {**ACTION, 'element_id': -1}),
    ('profile_login_action', {**ACTION, 'element_id': 100}),
    ('profile_login_action', {**ACTION, 'element_id': True}),
    ('profile_login_action', {**ACTION, 'snapshot_id': ''}),
    ('profile_login_action', {**ACTION, 'snapshot_id': 'short'}),
    ('profile_login_action', {**ACTION, 'snapshot_id': 'x' * 65}),
    ('profile_login_action', {**ACTION, 'snapshot_id': '../' + 'x' * 20}),
    ('profile_login_action', {**ACTION, 'snapshot_id': 'x' * 201}),
    ('profile_login_action', {**ACTION, 'action': 'fill_password'}),
    ('profile_login_action', {**ACTION, 'action': 'fill_email'}),
    ('profile_login_action', {**ACTION, 'email': 'fixture@example.invalid'}),
    ('profile_login_action', {**ACTION, 'action': 'fill_email', 'email': 'not-email'}),
    ('profile_login_action', {**ACTION, 'action': 'fill_email', 'email': 'a@b'}),
    ('profile_login_action', {**ACTION, 'action': 'fill_email', 'email': 'x' * 321 + '@a'}),
    ('profile_login_action', {**ACTION, 'action': 'fill_email', 'email': 'a@b\n'}),
])
async def test_invalid_inputs_never_send_http(tool, args):
    calls = []
    async with create_connected_server_and_client_session(server_for(lambda r: calls.append(r))) as client:
        assert (await client.call_tool(tool, args)).isError
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize('tool', sorted(LOGIN_TOOLS))
@pytest.mark.parametrize('status', [307, 401, 403, 409, 410, 422, 500])
async def test_http_errors_are_sanitized_and_not_retried(tool, status):
    calls = []
    def handle(req):
        calls.append(req)
        return httpx.Response(status, json={'detail': SECRET + TOKEN},
                              headers={'Location': 'https://evil.invalid/?token=' + SECRET})
    args = START if tool == 'start_profile_login' else ACTION if tool == 'profile_login_action' else {
        'module_id': 'agy_cli', 'session_id': SESSION}
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool(tool, args)
        assert result.isError and SECRET not in result.model_dump_json() and TOKEN not in result.model_dump_json()
    assert len(calls) == 1


@pytest.mark.asyncio
@pytest.mark.parametrize('change', [
    {'proxy_id': None}, {'proxy_id': True}, {'name': []}, {'status': 'unexpected'},
    {'session_id': 'short'}, {'needs_user': 'true'}, {'expires_in': -1},
    {'origin': 'https://accounts.example/?code=private'},
    {'origin': 'https://private@accounts.example'}, {'origin': 'https://accounts.example/callback'},
    {'origin': 'https://@accounts.example'}, {'origin': 'https://accounts.example\n'},
    {'origin': 'https://accounts.example#'},
    {'elements': [{'id': 0, 'tag': 'input', 'type': 'email', 'label': {}, 'requires_user': False}]},
    {'elements': [{'id': True, 'tag': 'input', 'type': 'email', 'label': '', 'requires_user': False}]},
    {'elements': [{'id': 0, 'tag': 'input', 'type': 'email', 'label': ''}]},
])
async def test_malformed_snapshots_fail_closed(change):
    async with create_connected_server_and_client_session(server_for(
            lambda r: httpx.Response(200, json={**snapshot(), **change}))) as client:
        result = await client.call_tool('profile_login_state', {'module_id': 'agy_cli', 'session_id': SESSION})
        assert result.isError and SECRET not in result.model_dump_json() and TOKEN not in result.model_dump_json()


@pytest.mark.asyncio
@pytest.mark.parametrize('tool,body', [('save_profile_login', {'id': 12}),
                                     ('save_profile_login', {**saved(), 'enabled': 'true'}),
                                     ('cancel_profile_login', {'success': 1}),
                                     ('cancel_profile_login', {'success': False})])
async def test_save_and_cancel_require_valid_confirmation(tool, body):
    async with create_connected_server_and_client_session(server_for(lambda r: httpx.Response(200, json=body))) as client:
        result = await client.call_tool(tool, {'module_id': 'agy_cli', 'session_id': SESSION})
        assert result.isError and SECRET not in result.model_dump_json()


@pytest.mark.asyncio
@pytest.mark.parametrize('enabled', [False, True])
async def test_shared_http_guard_rejects_non_allowlisted_method_path_pairs(enabled):
    # Reach the shared guard without adding a general HTTP tool to the server.
    from inspect import getclosurevars
    from mcp.server.fastmcp.exceptions import ToolError
    calls = []
    server = server_for(lambda r: calls.append(r), enabled)
    tool = server._tool_manager.get_tool('project_status')
    request = getclosurevars(tool.fn).nonlocals['get']
    root = '/api/admin/modules/agy_cli/agent-login/'
    pairs = [('POST', '/api/admin/providers'), ('DELETE', '/api/admin/modules/agy_cli/profiles'),
             ('GET', root + 'start'), ('DELETE', root + 'start'),
             ('GET', root + SESSION + '/action'), ('DELETE', root + SESSION + '/save'),
             ('PATCH', root + SESSION), ('POST', root + SESSION),
             ('POST', root + SESSION + '/callback'), ('GET', root + SESSION + '?token=x'),
             ('POST', '/api/admin/modules/gemini_cli/agent-login/start'),
             ('POST', 'https://evil.invalid/'), ('POST', root + '../start')]
    if not enabled:
        pairs += [('POST', root + 'start'), ('GET', root + SESSION),
                  ('POST', root + SESSION + '/action'), ('POST', root + SESSION + '/save'),
                  ('DELETE', root + SESSION)]
    for method, path in pairs:
        with pytest.raises(ToolError, match='not allowed'):
            await request(None, path, method=method)
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.parametrize('failure', ['disconnect', 'html', 'bad_json'])
async def test_login_transport_and_json_failures_withhold_response_details(failure):
    def handle(req):
        if failure == 'disconnect':
            raise httpx.ConnectError(SECRET + TOKEN, request=req)
        return httpx.Response(200, text=SECRET + TOKEN,
                              headers={'Content-Type': 'application/json' if failure == 'bad_json' else 'text/html'})
    async with create_connected_server_and_client_session(server_for(handle)) as client:
        result = await client.call_tool('start_profile_login', START)
        assert result.isError and SECRET not in result.model_dump_json() and TOKEN not in result.model_dump_json()


@pytest.mark.asyncio
async def test_list_proxies_disables_country_resolution():
    calls = []
    def handle(req):
        calls.append(req)
        return httpx.Response(200, json=[])
    async with create_connected_server_and_client_session(server_for(handle, False)) as client:
        assert not (await client.call_tool('list_proxies', {})).isError
    assert len(calls) == 1 and calls[0].method == 'GET'
    assert calls[0].url.path == '/api/admin/proxies'
    assert dict(calls[0].url.params) == {'resolve_country': 'false'}
