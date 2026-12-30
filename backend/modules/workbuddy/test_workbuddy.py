"""Run from backend: .venv/bin/python -m pytest modules/workbuddy"""
from unittest.mock import patch

import httpx
import pytest

from app.core.errors import ErrorCategory, RouterException
from app.modules.base import ModuleExecutionContext
from app.modules.loader import ModuleLoader


async def test_workbuddy_read_only():
    assert 'workbuddy' in ModuleLoader.scan_modules()
    adapter = ModuleLoader.get_adapter('workbuddy')
    ctx = ModuleExecutionContext(credentials={'session': 'fixture', 'session_2': 'two', 'wb_device_id': 'dev'},
                                 proxy_url='http://localhost:8888')
    calls = []
    client = httpx.AsyncClient

    def respond(req):
        assert req.method == 'GET' and req.url.host == 'www.workbuddy.ai'
        assert 'authorization' not in req.headers
        if req.url.path == '/console/enterprises/personal/models':
            return httpx.Response(200, json={'code': 0, 'data': {'models': [{'id': 'wb-test'}]}})
        assert req.url.path == '/console/as/conversations/'
        assert req.headers['cookie'] == 'session=fixture; session_2=two; wb_device_id=dev'
        calls.append(req)
        if len(calls) > 3:
            return httpx.Response(302, headers={'location': 'https://example.invalid/login'})
        page = int(req.url.params['page'])
        return httpx.Response(200, json={'code': 0, 'data': {'total': 4, 'conversations': [{'id': page}],
                                                           'pagination': {'hasNext': page < 3}}})

    def offline(**kwargs):
        assert kwargs.pop('proxy') == ctx.proxy_url and kwargs['trust_env'] is False
        return client(transport=httpx.MockTransport(respond), **kwargs)

    with patch.object(httpx, 'AsyncClient', offline):
        ok, message, models = await adapter.validate_credentials(ctx)
        assert ok and '4' in message and models == 1
        assert dict(calls[0].url.params) == {'type': 'cloud', 'page': '1', 'size': '1'}
        ctx.credentials = {'cookie': calls[0].headers['cookie']}
        rows = await adapter.list_conversations(ctx, origin='agents,scheduler', view='all', page=2, size=1, fetch_all=True)
        assert rows == [{'id': 2}, {'id': 3}] and calls[1].url.params['conversationOrigin'] == 'agents,scheduler'
        assert len({r.headers['x-request-id'] for r in calls}) == 3
        with pytest.raises(RouterException) as error:
            await adapter.list_conversations(ctx)
        assert error.value.category == ErrorCategory.AUTH_ERROR and len(calls) == 4
        ctx.credentials = {'cookie': '{"Куки запроса":{"session":"fixture","session_2":"two","wb_device_id":"dev","other":"тест"}}'}
        with pytest.raises(RouterException):
            await adapter.list_conversations(ctx)
        assert len(calls) == 5
        ctx.credentials = {'session': 'fixture\r\nX-Injection: no'}
        assert not (await adapter.validate_credentials(ctx))[0] and len(calls) == 5


async def test_workbuddy_catalog(monkeypatch):
    from uuid import uuid4

    ModuleLoader.scan_modules()
    adapter = ModuleLoader.get_adapter('workbuddy')
    monkeypatch.setenv('PATH', '')  # The Console catalogue does not use CodeBuddy.
    monkeypatch.setenv('WORKBUDDY_ENTERPRISE_ID', 'ignored')
    ctx = ModuleExecutionContext(credentials={'session': uuid4().hex}, proxy_url='http://localhost:8888')
    client, calls = httpx.AsyncClient, []
    catalog = {'models': [{'id': 'org/alpha', 'name': 'Alpha', 'supportsReasoning': True,
                           'isDefault': True, 'credits': 0}, {'id': 'beta', 'supportsReasoning': False}]}
    response = httpx.Response(200, json={'code': 0, 'data': catalog})

    def respond(req):
        assert req.method == 'GET' and req.url.host == 'www.workbuddy.ai' and req.url.scheme == 'https'
        assert req.headers['cookie'] == 'session=' + ctx.credentials['session'] and 'authorization' not in req.headers
        calls.append(req)
        return response

    def offline(**kwargs):
        assert kwargs.pop('proxy') == ctx.proxy_url and not kwargs['trust_env'] and not kwargs['follow_redirects']
        return client(transport=httpx.MockTransport(respond), **kwargs)

    with patch.object(httpx, 'AsyncClient', offline):
        models = await adapter.list_models(ctx)
        assert [(m.provider_model_id, m.display_name) for m in models] == [('org/alpha', 'Alpha'), ('beta', 'beta')]
        assert calls[-1].url.raw_path == b'/console/enterprises/personal/models'
        assert [m.capabilities['reasoning'] for m in models] == [True, False]
        assert models[0].capabilities['is_default'] and models[0].capabilities['credits'] == 0
        assert not models[0].capabilities['chat'] and not models[0].supported_endpoints
        assert all(m.capabilities['tools'] is True and m.capabilities['vision'] is True for m in models)
        ctx.credentials.update(enterprise_id='team/a ?#', api_key=uuid4().hex)
        assert await adapter.model_catalog(ctx) == catalog
        assert calls[-1].url.raw_path == b'/console/enterprises/team%2Fa%20%3F%23/models'
        with patch('shutil.which', return_value='/tmp/unused-cli'):
            assert all(m.capabilities['chat'] for m in await adapter.list_models(ctx))
            ctx.credentials['api_key'] = ' '
            assert not any(m.capabilities['chat'] for m in await adapter.list_models(ctx))
            ctx.credentials['api_key'] = uuid4().hex
        response = httpx.Response(200, json={'data': {'models': []}})
        assert await adapter.list_models(ctx) == []  # No static fallback for an empty Console catalogue.
        response = httpx.Response(200, json={'data': {'remaining': 0}})
        assert await adapter.quota(ctx) == {'remaining': 0} and calls[-1].url.path == '/console/as/teams/me/quota'
        for response in (httpx.Response(302, headers={'location': 'https://example.invalid'}),
                         httpx.Response(403), httpx.Response(200, json={'code': 7, 'msg': 'sensitive'}),
                         httpx.Response(200, json={'data': {}}), httpx.Response(200, json={'data': {'models': [{}]}})):
            before = len(calls)
            with pytest.raises(RouterException) as err:
                await adapter.list_models(ctx)
            assert len(calls) == before + 1 and 'sensitive' not in err.value.message
        assert len({r.headers['x-request-id'] for r in calls}) == len(calls)
        ctx.credentials['enterprise_id'] = '..'
        with pytest.raises(RouterException) as err:
            await adapter.list_models(ctx)
        assert err.value.category == ErrorCategory.INVALID_REQUEST and len(calls) == before + 1


async def test_workbuddy_direct_dns():
    import asyncio

    ModuleLoader.scan_modules()
    adapter = ModuleLoader.get_adapter('workbuddy')
    ctx = ModuleExecutionContext(credentials={'session': 'fixture'})
    host, edge = 'www.workbuddy.ai', '43.169.32.91'
    client, calls = httpx.AsyncClient, []

    def reply(req):
        calls.append(req)
        assert req.headers['host'] == host and req.url.scheme == 'https'
        assert req.url.path == '/console/enterprises/personal/models'
        return httpx.Response(200, json={'data': {'models': [{'id': 'auto'}]}})

    def offline(**kw):
        assert not kw.pop('proxy') and not kw['trust_env'] and not kw['follow_redirects']
        return client(transport=httpx.MockTransport(reply), **kw)

    def records(ip):
        return [(2, 1, 6, '', (ip, 443))]

    with patch.object(httpx, 'AsyncClient', offline), patch.object(asyncio.get_running_loop(), 'getaddrinfo') as dns:
        dns.side_effect = [records('0.0.0.1'), records(edge)]
        assert (await adapter.list_models(ctx))[0].provider_model_id == 'auto'
        assert calls[-1].url.host == edge and calls[-1].extensions['sni_hostname'] == host
        assert [call.args[0] for call in dns.await_args_list] == [host, host + '.eo.dnse2.com']
        dns.side_effect = [records(edge)]
        await adapter.list_models(ctx)
        assert calls[-1].url.host == host
        dns.side_effect = [records('0.0.0.1'), records('127.0.0.1')]
        with pytest.raises(RouterException) as err:
            await adapter.list_models(ctx)
        assert err.value.category == ErrorCategory.NETWORK_ERROR and len(calls) == 2


def test_workbuddy_uvloop():
    from modules.workbuddy import handler

    async def check():
        with patch.object(handler, '_binary', return_value='/bin/sh'):
            async with handler._cli(['-c', 'umask'], {}) as (proc, _):
                assert proc.stdout and int(await proc.stdout.read(), 8) == 0o077
                assert await proc.wait() == 0

    pytest.importorskip('uvloop').run(check())


async def test_workbuddy_send(tmp_path, monkeypatch):
    import json
    import os
    import sys

    from app.modules.base import collect_chat_completion
    from app.schemas.chat import ChatCompletionRequest, ChatMessage

    ModuleLoader.scan_modules()
    adapter = ModuleLoader.get_adapter('workbuddy')
    assert adapter is not None
    binary = tmp_path / 'cbc'
    binary.write_text(f'#!{sys.executable} -I\n' + """
import json, os, sys, time
args = sys.argv[1:]
assert '-p' in args and '--no-session-persistence' in args and '--strict-mcp-config' in args
assert args[args.index('--tools') + 1] == '' and args[args.index('--output-format') + 1] == 'stream-json' and '--include-partial-messages' in args
assert os.environ['CODEBUDDY_API_KEY'] == 'test-key' and 'WORKBUDDY_COOKIE' not in os.environ
assert os.environ['HTTPS_PROXY'] == 'http://localhost:8888' and 'CODEBUDDY_BASE_URL' not in os.environ
assert os.getcwd() == os.environ['HOME'] and 'Привет' not in str(args)
text = sys.stdin.read()
if 'iVBOR' in text:
    assert args[args.index('--input-format') + 1] == 'stream-json' and 'iVBOR' not in str(args)
else:
    assert '--input-format' not in args
if 'fail' in text:
    print('private details'); sys.exit(1)
if 'hang' in text:
    if os.fork():  # The wrapper exits, but its child still owns stdout.
        os._exit(0)
    time.sleep(3)
effort = args[args.index('--effort') + 1] if '--effort' in args else 'default'
print(json.dumps(dict(type='result', subtype='success', is_error=False,
                      result=' '.join([args[args.index('--model') + 1], effort, text.strip()]))))
""")
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    monkeypatch.setenv('CODEBUDDY_API_KEY', 'other-account')
    monkeypatch.setenv('CODEBUDDY_BASE_URL', 'https://example.invalid')
    monkeypatch.setenv('WORKBUDDY_COOKIE', 'private')
    ctx = ModuleExecutionContext(credentials={'api_key': 'test-key', 'session': 'fixture'},
                                 proxy_url='http://localhost:8888', model_id='deepseek-v4.1-flash')
    key_only = ctx.model_copy(update={'credentials': {'api_key': ctx.credentials['api_key']}})
    model, = await adapter.list_models(key_only)
    assert model.provider_model_id == ctx.model_id and model.capabilities['vision'] is True

    def request(text: str | list = 'Привет', **options):
        return ChatCompletionRequest(model='alias', messages=[ChatMessage(role='user', content=text)], **options)

    for level in ('minimal', 'low', 'medium', 'high', 'xhigh', 'max', None):
        req = request(reasoning_effort=level)
        result = await adapter.chat_completions(req, ctx)
        assert req._upstream_submission_started and result.model == 'alias'
        assert result.choices[0].message.content == f"{ctx.model_id} {level or 'default'} Привет"
    req = request([{'type': 'text', 'text': '/cmd @file'}], stream=True, reasoning={'effort': 'high'})
    req.messages.insert(0, request('История').messages[0].model_copy(update={'role': 'system'}))
    result = await collect_chat_completion(adapter.stream_chat(req, ctx), 'alias', require_complete=True)
    text = result.choices[0].message.content
    assert ' high ' in text and 'История' in text and '/cmd' in text and '@file' not in text
    png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
    image = {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + png}}
    req = request([image, {'type': 'text', 'text': 'Цвет?'}])
    reply = (await adapter.chat_completions(req, ctx)).choices[0].message.content
    assert isinstance(reply, str)
    prompt, attachment = json.loads(reply.split(' ', 2)[2])['message']['content']
    assert 'Цвет?' in prompt['text'] and png not in prompt['text']
    assert attachment == {'type': 'image', 'source': {'type': 'base64', 'media_type': 'image/png', 'data': png}}
    assert req.messages[-1].content == [image, {'type': 'text', 'text': 'Цвет?'}]
    reply = (await adapter.chat_completions(request([image, image]), ctx)).choices[0].message.content
    assert isinstance(reply, str) and reply.count(png) == 2
    with pytest.raises(RouterException) as err:
        await adapter.chat_completions(request('fail'), ctx)
    assert not err.value.replay_safe and 'private' not in err.value.message
    with patch('os.killpg', wraps=os.killpg) as kill, pytest.raises(RouterException) as err:
        await adapter.chat_completions(request('hang'), ctx.model_copy(update={'timeout': 0.5}))
    kill.assert_called_once()
    assert err.value.category == ErrorCategory.TIMEOUT and not err.value.replay_safe
    req = request()
    with pytest.raises(RouterException) as err:
        await adapter.chat_completions(req, ctx.model_copy(update={'proxy_url': 'socks5://localhost:9999'}))
    assert err.value.category == ErrorCategory.INVALID_REQUEST and not getattr(req, '_upstream_submission_started', False)
    for req in (request('  '), request(reasoning_effort='bad'), request([{'type': 'image_url'}]),
                request([dict(image, image_url='data:image/png;base64,???')]),
                request([dict(image, image_url='data:image/png;base64,dGVzdA==')]),
                request([dict(image, image_url='file:///etc/hosts')])):
        with pytest.raises(RouterException) as err:
            await adapter.chat_completions(req, ctx)
        assert err.value.category == ErrorCategory.INVALID_REQUEST and not getattr(req, '_upstream_submission_started', False)
    ctx.credentials = {'session': 'fixture'}
    with pytest.raises(RouterException) as err:
        await adapter.chat_completions(request(), ctx)
    assert err.value.category == ErrorCategory.AUTH_ERROR


async def test_workbuddy_client_tools(tmp_path, monkeypatch):
    import json
    import sys

    from app.modules.base import collect_chat_completion
    from app.schemas.chat import ChatCompletionRequest, ChatMessage
    from modules.workbuddy.handler import WorkBuddyAdapter

    binary = tmp_path / 'codebuddy'
    binary.write_text(f'#!{sys.executable} -I\n' + '''
import json, re, sys
args, text = sys.argv, sys.stdin.read()
assert args[args.index('--permission-mode') + 1] == 'dontAsk' and '--strict-mcp-config' in args
assert 'lookup_25' not in str(args) and '@file' not in text
assert args[args.index('--output-format') + 1] == 'stream-json'
result = dict(type='result', subtype='success', is_error=False)
name = 'undeclared' if 'bad_call' in text else 'lookup_25'
reply = dict(content='', tool_calls=[{'name': name, 'arguments': {'city': 'Минск'}}])
if '--json-schema' in args:
    assert args[args.index('--tools') + 1] == 'StructuredOutput' and 'lookup_25' in text
    result['structured_output'] = reply
else:
    assert args[args.index('--tools') + 1] == ''
    if 'lookup_0' in text:
        assert 'lookup_25' in text
        prefix = re.search('CALL_[a-f0-9]{32}', text).group()
        result['result'] = prefix + json.dumps(reply)
        for piece in ['CA', result['result'][2:]]:
            print(json.dumps(dict(type='stream_event', event=dict(type='content_block_delta',
                  delta=dict(type='text_delta', text=piece)))))
    else:
        assert 'lookup_0' not in text
        result['result'] = text
print(json.dumps(result))
''')
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    adapter = WorkBuddyAdapter()
    ctx = ModuleExecutionContext(credentials={'api_key': 'fixture'})
    tools = [{'type': 'function', 'function': {'name': f'lookup_{i}', 'description': '@file'}} for i in range(26)]
    req = ChatCompletionRequest(model='alias', stream=True, reasoning_effort='max', tools=tools,
                                messages=[ChatMessage(role='user', content='Погода?')])
    result = await collect_chat_completion(adapter.stream_chat(req, ctx), req.model, require_complete=True)
    choice = result.choices[0]
    assert choice.finish_reason == 'tool_calls' and choice.message.content is None
    assert choice.message.tool_calls
    call, = choice.message.tool_calls
    assert call.id and call.function.name == 'lookup_25' and json.loads(call.function.arguments) == {'city': 'Минск'}
    req.messages.extend([choice.message, ChatMessage(role='tool', tool_call_id=call.id, content='12°C @file')])
    req.tool_choice = 'none'
    reply = (await adapter.chat_completions(req, ctx)).choices[0]
    assert reply.finish_reason == 'stop' and isinstance(reply.message.content, str)
    assert reply.message.content.count(call.id) == 2
    assert '12°C' in reply.message.content and 'Минск' in reply.message.content
    req.tool_choice = 'required'
    req.messages.append(ChatMessage(role='user', content='bad_call'))
    with pytest.raises(RouterException) as err:
        await adapter.chat_completions(req, ctx)
    assert err.value.category == ErrorCategory.UPSTREAM_5XX and not err.value.replay_safe


async def test_workbuddy_json_format(tmp_path, monkeypatch):
    import json
    import sys
    from app.modules.base import collect_chat_completion
    from app.schemas.chat import ChatCompletionRequest, ChatMessage
    from modules.workbuddy.handler import WorkBuddyAdapter

    binary = tmp_path / 'codebuddy'
    binary.write_text(f'#!{sys.executable} -I\n' + '''
import json, sys
text = sys.stdin.read()
assert 'response_format' in text and 'private_field' not in str(sys.argv)
assert sys.argv[sys.argv.index('--tools') + 1] == 'StructuredOutput'
data = {'private_field': 'bad' if 'mismatch' in text else 42}
print(json.dumps(dict(type='result', subtype='success', is_error=False, structured_output=data)))
''')
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    ctx = ModuleExecutionContext(credentials={'api_key': 'fixture'})
    adapter = WorkBuddyAdapter()
    req = ChatCompletionRequest(model='alias', messages=[ChatMessage(role='user', content='number')],
                                response_format={'type': 'json_object'})
    reply = await adapter.chat_completions(req, ctx)
    content = reply.choices[0].message.content
    assert isinstance(content, str) and json.loads(content) == {'private_field': 42}
    pytest.importorskip('jsonschema')
    schema = {'type': 'object', 'properties': {'private_field': {'type': 'integer'}, 'pattern': {'type': 'string'}},
              'required': ['private_field']}
    req.response_format = {'type': 'json_schema', 'json_schema': {'name': 'answer', 'schema': schema, 'strict': True}}
    req.stream = True
    reply = await collect_chat_completion(adapter.stream_chat(req, ctx), req.model, require_complete=True)
    content = reply.choices[0].message.content
    assert isinstance(content, str) and json.loads(content) == {'private_field': 42}
    req.messages[0].content = 'mismatch'
    with pytest.raises(RouterException) as err:
        await adapter.chat_completions(req, ctx)
    assert err.value.category == ErrorCategory.UPSTREAM_5XX and not err.value.replay_safe
    for unsupported in ({'$ref': 'https://fixture.invalid/schema'}, {'pattern': '.*'}, {'typo': True}):
        schema['properties']['pattern'] = unsupported
        with pytest.raises(RouterException) as err:
            await adapter.chat_completions(req, ctx)
        assert err.value.category == ErrorCategory.INVALID_REQUEST


async def test_workbuddy_login(tmp_path, monkeypatch):
    import asyncio
    from unittest.mock import AsyncMock

    from app.schemas.chat import ChatCompletionRequest
    from modules.workbuddy.__main__ import login

    ModuleLoader.scan_modules()
    adapter = ModuleLoader.get_adapter('workbuddy')
    ctx = ModuleExecutionContext(credentials={'session': 'web-only'}, extra_config={'credential_id': 92})
    binary = tmp_path / 'codebuddy'
    binary.write_text('''#!/usr/bin/python3 -I
import json, os, socket, sys
from pathlib import Path
assert socket.gethostbyname('www.codebuddy.ai') == '43.169.32.91'
env = os.environ
assert env['BROWSER'] == '/bin/true' and 'web-only' not in str(env)
assert not any(k.lower().endswith('_proxy') or k in ('CODEBUDDY_API_KEY', 'CODEBUDDY_BASE_URL') for k in env)
state = Path(env['CODEBUDDY_AUTH_FILE_PATH'])
assert state.parent == Path.home() and state.parent.stat().st_mode & 0o077 == 0
if '--acp' in sys.argv:
    for line in sys.stdin:
        req = json.loads(line)
        if req['method'] == 'initialize':
            result = {'authMethods': [{'id': 'external'}]}
        elif req['method'] == 'authenticate':
            assert req['params']['methodId'] == 'external' and not state.exists()
            url = 'https://www.codebuddy.ai/login?platform=cli&state=fixture&version=2.191.3'
            print(json.dumps({'method':'_codebuddy.ai/authUrl', 'params':{'authUrl':url}}), flush=True)
            state.write_text('fixture')
            result = {'_meta': {'codebuddy.ai/userinfo': {'userId':'same'}}}
        else:
            assert req['method'] == '_codebuddy.ai/getUserInfo' and state.read_text() == 'fixture'
            result = {'userInfo': {'userId':'same'}}
        print(json.dumps({'jsonrpc':'2.0', 'id':req['id'], 'result':result}), flush=True)
else:
    assert state.read_text() == 'fixture'
    if sys.stdin.read() == 'expired':
        print('Authentication required: private', file=sys.stderr)
    else:
        answer = sys.argv[sys.argv.index('--model')+1] + ' ' + sys.argv[sys.argv.index('--effort')+1]
        print(json.dumps(dict(type='result', subtype='success', is_error=False, result=answer)))
''')
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    monkeypatch.setenv('XDG_STATE_HOME', str(tmp_path / 'state'))
    monkeypatch.setenv('HTTPS_PROXY', 'http://localhost:9999')
    monkeypatch.setenv('CODEBUDDY_API_KEY', 'global')
    monkeypatch.setattr(asyncio.get_running_loop(), 'getaddrinfo', AsyncMock(return_value=[(2, 1, 6, '', ('43.169.32.91', 443))]))
    monkeypatch.setattr(adapter, 'list_conversations', AsyncMock(return_value=[{'userId': 'other'}]))
    monkeypatch.setattr(adapter, 'model_catalog', AsyncMock(return_value={'models': [{'id': 'alpha'}, {'id': 'beta'}]}))
    links = []
    with pytest.raises(RouterException):
        await login(adapter, ctx, links.append)
    assert not list(tmp_path.rglob('session.info'))
    adapter.list_conversations.return_value = [{'userId': 'same'}]
    await login(adapter, ctx, links.append)
    assert links == ['https://www.codebuddy.ai/login?platform=cli&state=fixture&version=2.191.3'] * 2

    def request(text='ok'):
        return ChatCompletionRequest(model='alpha', reasoning_effort='low', messages=[{'role':'user', 'content':text}])

    adapter.list_conversations.return_value = [{'userId': 'other'}]
    with pytest.raises(RouterException, match='не совпали'):
        await login(adapter, ctx, links.append)
    assert len(list(tmp_path.rglob('session.info'))) == 1
    for changes in ({'extra_config': {'credential_id': 93}}, {'credentials': {'session': 'new'}},
                    {'proxy_url':'http://localhost:8888'}):
        req = request()
        with pytest.raises(RouterException):
            await adapter.chat_completions(req, ctx.model_copy(update=changes))
        assert not getattr(req, '_upstream_submission_started', False)
    assert (await adapter.chat_completions(request(), ctx)).choices[0].message.content == 'alpha low'
    assert [m.capabilities['chat'] for m in await adapter.list_models(ctx)] == [True, False]
    with pytest.raises(RouterException) as exc:
        await adapter.chat_completions(request('expired'), ctx)
    assert exc.value.category == ErrorCategory.AUTH_ERROR and not exc.value.replay_safe
    assert 'private' not in exc.value.message
    assert not any(m.capabilities['chat'] for m in await adapter.list_models(ctx))


async def test_workbuddy_live_deltas_and_continuation(tmp_path, monkeypatch):
    import asyncio
    import json
    import sys
    from types import SimpleNamespace as NS

    from app.modules.base import ChatStreamAccumulator
    from app.schemas.chat import ChatCompletionRequest, ChatMessage
    from app.services.credential_service import CredentialService
    from modules.workbuddy.handler import WorkBuddyAdapter

    binary = tmp_path / 'codebuddy'
    gate = tmp_path / 'continue'
    binary.write_text(f'#!{sys.executable} -I\n' + """
import json, re, sys, time
from pathlib import Path
gate = Path(__file__).with_name('continue')
for i, line in enumerate(sys.stdin, 1):
    if '--include-partial-messages' not in sys.argv:
        print('buffered'); break
    assert '--json-schema' not in sys.argv and sys.argv[sys.argv.index('--tools')+1] == ''
    assert ('lookup' in line and 'first' in line) if i == 1 else ('lookup' not in line and 'first' not in line)
    if 'ask_tool' in line:
        marker = re.search('CALL_[a-f0-9]{32}', line).group()
        answer = marker + json.dumps(dict(content='', tool_calls=[dict(name='lookup', arguments={'city': 'Минск'})]))
        print(json.dumps(dict(type='result', subtype='success', is_error=False, result=answer,
                              usage=dict(input_tokens=40, output_tokens=7))), flush=True)
        continue
    print(json.dumps(dict(type='stream_event', event=dict(type='content_block_delta',
          delta=dict(type='text_delta', text='early')))), flush=True)
    while not gate.exists(): time.sleep(.01)
    print(json.dumps(dict(type='result', subtype='success', is_error=False, result='early '+str(i),
          usage=dict(input_tokens=40*i, cache_read_input_tokens=13*i, output_tokens=7*i))), flush=True)
""")
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    provider = NS(adapter_configuration={'module_id': 'workbuddy'})
    credential = NS(id=5, created_at='c')

    def context(key):
        config = CredentialService.module_runtime_configuration(provider, credential, NS(id=key, created_at='k'))
        return ModuleExecutionContext(credentials={'api_key': 'fixture'}, extra_config=config, timeout=3)

    adapter = WorkBuddyAdapter()
    req = ChatCompletionRequest(model='alias', user='session', messages=[{'role': 'user', 'content': 'first'}],
                                tools=[{'type': 'function', 'function': {'name': 'lookup'}}], stream=True)
    acc = ChatStreamAccumulator()
    stream = adapter.stream_chat(req, context(1))
    try:
        async with asyncio.timeout(2):
            while not acc.choices.get(0, {}).get('content'):
                acc.feed(await anext(stream))
        assert acc.choices[0]['content'] == ['early']
        gate.touch()
        async for frame in stream:
            acc.feed(frame)
        result = acc.response('alias', require_complete=True)
        for turn, key in [(1, 1), (2, 2), (1, None)]:
            message = result.choices[0].message
            assert message.content == f'early {turn}'
            assert result.usage.total_tokens == 47 and result.usage.completion_tokens == 7
            assert result.usage.prompt_tokens_details['cached_tokens'] == 13
            if key:
                req.messages.extend([message, ChatMessage(role='user', content='more')])
                result = await adapter.chat_completions(req, context(key))

        # Hermes echoes empty tool-only content and compact, ASCII-escaped arguments.
        req.user = None
        req.messages = [ChatMessage(role='user', content='first ask_tool')]
        reply = (await adapter.chat_completions(req, context(1))).choices[0].message
        call, = reply.tool_calls
        reply.content = ''
        call.function.arguments = json.dumps({'city': 'Минск'}, separators=(',', ':'))
        req.messages.extend([reply, ChatMessage(role='tool', tool_call_id=call.id, content='12°C')])
        result = await adapter.chat_completions(req, context(1))
        assert result.choices[0].message.content == 'early 2'
    finally:
        gate.touch(exist_ok=True)
        await stream.aclose()
        await adapter.close()


def test_workbuddy_marked_call_suffix():
    import json
    from app.schemas.chat import ChatCompletionRequest
    from modules.workbuddy.handler import _DSML_PREFIXES, _reply

    req = ChatCompletionRequest(model='deepseek-v4.1-flash', messages=[{'role': 'user', 'content': 'test'}])
    marker = 'CALL_' + 'a' * 32
    args = {'calls': [{'name': 'lookup', 'arguments': {'text': '}</user_query>'}}]}
    call = marker + ' ' + json.dumps({'content': '', 'tool_calls': [{'name': 'tool_call', 'arguments': args}]})
    dsml = '</｜｜DSML｜｜ parameter>\n</｜｜DSML｜｜ invoke>\n</｜｜DSML｜｜ calls>'

    def parse(text, prefixes=('CALL_', *_DSML_PREFIXES)):
        result = dict(subtype='success', is_error=False, result=text)
        return _reply(result, req, {'tool_call': {}}, None, marker, prefixes)

    for suffix in ('</user_query>', dsml, '</｜DSML｜｜parameter>', '</｜｜DSML｜｜>'):
        tool, = parse(call + suffix).tool_calls
        assert tool.function.name == 'tool_call' and json.loads(tool.function.arguments) == args
    for bad in (call + '{}', call + dsml + 'x', call + dsml.replace('｜｜DSML｜｜', '｜DSML｜', 1),
                call + '</other>', call.replace(marker, 'CALL_' + 'b' * 32) + dsml):
        with pytest.raises(RouterException):
            parse(bad)
    with pytest.raises(RouterException):
        parse(call + dsml, ('CALL_',))


@pytest.mark.parametrize('tag', ['｜DSML｜', '｜DSML｜｜', '｜｜DSML｜', '｜｜DSML｜｜'])
async def test_workbuddy_dsml(tmp_path, monkeypatch, tag):
    import json
    import sys
    from app.modules.base import collect_chat_completion
    from app.schemas.chat import ChatCompletionRequest
    from modules.workbuddy.handler import WorkBuddyAdapter

    pytest.importorskip('jsonschema')
    answer = ('<｜｜DSML｜｜ calls>\n<｜｜DSML｜｜ invoke name="tool_describe">\n'
              '<｜｜DSML｜｜ parameter name="names" string="false">["lookup"]</｜｜DSML｜｜ parameter>\n'
              '</｜｜DSML｜｜ invoke>\n<｜｜DSML｜｜ invoke name="terminal">\n'
              '<｜｜DSML｜｜ parameter name="command" string="true">a < b && c</｜｜DSML｜｜ parameter>\n'
              '<｜｜DSML｜｜ parameter name="timeout" string="false">12</｜｜DSML｜｜ parameter>\n'
              '</｜｜DSML｜｜ invoke>\n</｜｜DSML｜｜ calls>').replace('｜｜DSML｜｜', tag)
    binary = tmp_path / 'codebuddy'
    binary.write_text(f'#!{sys.executable} -I\n' + """
import json, sys
from pathlib import Path
sys.stdin.read()
answer = Path(__file__).with_name('answer').read_text()
for piece in answer:
    print(json.dumps(dict(type='stream_event', event=dict(type='content_block_delta',
          delta=dict(type='text_delta', text=piece)))))
print(json.dumps(dict(type='result', subtype='success', is_error=False, result=answer)))
""")
    binary.chmod(0o700)
    monkeypatch.setenv('PATH', str(tmp_path))
    adapter = WorkBuddyAdapter()
    ctx = ModuleExecutionContext(credentials={'api_key': 'fixture'}, model_id='deepseek-v4.1-flash')
    tools = [{'type': 'function', 'function': {'name': name, 'parameters': {
        'type': 'object', 'properties': properties, 'required': list(properties)}}} for name, properties in (
            ('tool_describe', {'names': {'type': 'array', 'items': {'type': 'string'}}}),
            ('terminal', {'command': {'type': 'string'}, 'timeout': {'type': 'integer'}}))]
    req = ChatCompletionRequest(model='alias', messages=[{'role': 'user', 'content': 'test'}], tools=tools)
    output = tmp_path / 'answer'
    output.write_text(' \n' + answer)
    for result in (await adapter.chat_completions(req, ctx),
                   await collect_chat_completion(adapter.stream_chat(req, ctx), req.model, require_complete=True)):
        choice, = result.choices
        assert choice.finish_reason == 'tool_calls' and choice.message.content is None
        a, b = choice.message.tool_calls
        assert a.id != b.id and a.function.name == 'tool_describe' and b.function.name == 'terminal'
        assert json.loads(a.function.arguments) == {'names': ['lookup']}
        assert json.loads(b.function.arguments) == {'command': 'a < b && c', 'timeout': 12}
    other = '｜DSML｜' if tag == '｜｜DSML｜｜' else '｜｜DSML｜｜'
    for bad in (answer[:-1], answer.replace('terminal', 'unknown'), answer.replace('>12<', '>false<'),
                answer.replace(tag, other, 1), answer + answer, answer):
        output.write_text(bad)
        req.parallel_tool_calls = bad != answer
        with pytest.raises(RouterException) as err:
            async for _ in adapter.stream_chat(req, ctx):
                pytest.fail('leaked an unvalidated call')
        assert not err.value.replay_safe
