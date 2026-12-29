import json
import re
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.core.errors import RouterException
from app.modules.base import ModuleExecutionContext, collect_chat_completion
from app.modules.loader import ModuleLoader
from app.schemas.chat import ChatCompletionRequest, ChatMessage


@pytest.mark.asyncio
async def test_muse_web_profiles():
    loaded = ModuleLoader.scan_modules()
    assert 'muse-web' in loaded and loaded['muse-web'].status == 'ready'
    web = ModuleLoader.get_adapter('muse-web')
    spark = ModuleLoader.get_adapter('muse-spark-web')
    ctx = ModuleExecutionContext(credentials={'cookie': 'hatch_sess=old; hatch_native_auth_device=device'},
                                 extra_config={'persist_credentials': AsyncMock()})
    assert {m.provider_model_id for m in await web.list_models(ctx)} == {'muse-chat', 'muse-image', 'muse-video'}
    assert not (await spark.validate_credentials(ctx))[0]
    file = {'filename': 'тест.txt', 'file_data': 'data:text/plain;base64,SGk='}
    assert web.attachment({'type': 'file', 'file': file}, 0)['buffer'] == b'Hi'
    with pytest.raises(RouterException):
        web.attachment({'type': 'file', 'file': {**file, 'filename': '../file.txt'}}, 0)
    with pytest.raises(RouterException):
        web.attachment({'type': 'image_url', 'image_url': {'url': 'http://localhost/'}}, 0)
    assert not (await web.validate_credentials(ModuleExecutionContext(credentials={'cookie': 'ecto_1_sess=x'})))[0]

    def session(req):
        assert str(req.url) == 'https://muse.ai/api/session' and req.method == 'GET'
        return httpx.Response(200, json={'status': 'assigned'}, headers={'set-cookie': 'hatch_sess=new; Secure; Path=/'})

    with patch('app.core.http_client.http_client_manager.get_client', return_value=httpx.AsyncClient(transport=httpx.MockTransport(session))):
        assert (await web.validate_credentials(ctx))[0]
    ctx.extra_config['persist_credentials'].assert_awaited_once_with({'cookie': 'hatch_sess=new; hatch_native_auth_device=device'})
    ctx.credentials['cookie'] += '; ecto_1_sess=mixed'
    with patch('app.core.http_client.http_client_manager.get_client') as client:
        assert not (await web.validate_credentials(ctx))[0]
        assert not (await spark.validate_credentials(ctx))[0]
        client.assert_not_called()


@pytest.mark.asyncio
async def test_muse_web_ignores_loading_text_before_markdown():
    from importlib import import_module

    playwright = pytest.importorskip('playwright.async_api')
    state = import_module('modules.muse-web.handler').STATE
    async with playwright.async_playwright() as pw:
        browser = await pw.chromium.launch()
        page = await browser.new_page()
        await page.set_content('<div class="hatch-agent-bubble-bg"><div data-hatch-loading-state>'
                               '<div aria-hidden="true" class="invisible">Заголовок</div></div></div>')
        draft = await page.evaluate(state)
        await page.set_content('<div class="hatch-agent-bubble-bg"><p><strong>Заголовок</strong></p></div>')
        final = await page.evaluate(state)
        await browser.close()
    assert draft['texts'] == [''] and draft['busy']
    assert final['texts'] == ['**Заголовок**'] and not final['busy']


@pytest.mark.asyncio
async def test_muse_web_client_steps_and_title():
    ModuleLoader.scan_modules()
    web = ModuleLoader.get_adapter('muse-web')
    ctx = ModuleExecutionContext()
    request = ChatCompletionRequest(model='muse-chat', messages=[{'role': 'user', 'content': 'create a file'}],
                                    tools=[{'type': 'function', 'function': {'name': 'write_file'}}])
    prompts = []

    async def run(data, stream=True):
        async def snapshots(req, ctx, turn):
            prompts.append(turn.prompt)
            yield 'draft'
            # muse.ai can render the language label above the pre element.
            fence = '```json' if stream else 'json\n\n\n```'
            yield fence + '\n' + json.dumps(data, ensure_ascii=False) + '\n```'

        with patch.object(web, 'snapshots', snapshots), patch('secrets.token_hex', return_value='binding'):
            if stream:
                return (await collect_chat_completion(web.stream_chat(request, ctx), request.model, True)).choices[0]
            return (await web.chat_completions(request, ctx)).choices[0]

    args = {'path': 'demo.js', 'content': 'const s = "Привет";\n'}
    step = {'_nonce': 'binding', 'content': '', 'tool_calls': [{'name': 'write_file', 'arguments': args}]}
    result = await run(step)
    call, = result.message.tool_calls or []
    assert result.finish_reason == 'tool_calls' and call.function.name == 'write_file'
    assert json.loads(call.function.arguments) == args and prompts[-1].rfind('binding') > prompts[-1].find('create a file')
    for bad in ({**step, '_nonce': 'old'}, {**step, 'tool_calls': [{'name': 'unknown', 'arguments': {}}]}):
        with pytest.raises(RouterException) as exc:
            await run(bad)
        assert not exc.value.replay_safe
    request.messages.extend([result.message, ChatMessage(role='tool', tool_call_id=call.id, content='saved')])
    final = await run({'_nonce': 'binding', 'content': 'done', 'tool_calls': []}, stream=False)
    assert final.message.content == 'done' and call.id in prompts[-1] and 'saved' in prompts[-1]
    request.tools = None
    request.response_format = {'type': 'json_object'}
    assert json.loads((await run({'n': 5})).message.content) == {'n': 5}
    pytest.importorskip('jsonschema')
    schema = {'type': 'object', 'properties': {'title': {'type': 'string'}}, 'required': ['title'], 'additionalProperties': False}
    request.response_format = {'type': 'json_schema', 'json_schema': {'name': 'session_title', 'strict': True, 'schema': schema}}
    title = {'title': 'Файлы в проекте'}
    assert json.loads((await run(title, stream=False)).message.content) == title and 'session_title' in prompts[-1]
    with pytest.raises(RouterException) as exc:
        await run({'title': False})
    assert not exc.value.replay_safe
    schema['properties']['title'] = {'$ref': 'https://example.invalid'}
    with pytest.raises(RouterException) as exc:
        await run(title)
    assert exc.value.status_code == 400


@pytest.mark.asyncio
async def test_spark_corrected_stream_and_tools():
    ModuleLoader.scan_modules()
    spark = ModuleLoader.get_adapter('muse-spark-web')
    ctx = ModuleExecutionContext(credentials={'cookie': 'fixture', 'authorization': 'ecto1:test'},
                                 extra_config={'credential_id': 8, 'muse_scope': 'key1'})
    req = ChatCompletionRequest(model='muse-spark', user='alice', messages=[{'role': 'user', 'content': 'hello'}])
    sent = []

    def frames(text, conversation, rid):
        sent.append((text, conversation))
        return (b'1', b'2')

    async def run(request, *texts, final=True):
        with patch.dict(spark.stream_chat.__globals__, {'_frames': frames, '_prepare': AsyncMock(return_value=({}, 'synthetic'))}), \
                patch('curl_cffi.requests.AsyncSession.ws_connect') as connect:
            sock = connect.return_value.__aenter__.return_value
            sock.send_bytes = AsyncMock()
            sock.close_code = 1000
            sock.__anext__.side_effect = [json.dumps({'type': 'full' if not final or i < len(texts)-1 else 'final',
                'sections': [{'view_model': {'primitive': {'text': text}}}]}).encode() for i, text in enumerate(texts)]
            return (await collect_chat_completion(spark.stream_chat(request, ctx), request.model, True)).choices[0]

    first = await run(req, '**Hel**', '**Hello**', '**Hello**')
    assert first.message.content == '**Hello**'
    follow = req.model_copy(update={'messages': [*req.messages, first.message, ChatMessage(role='user', content='next')]})
    await run(follow.model_copy(update={'user': 'bob'}), 'other')
    await run(follow, 'ok')
    assert sent[1][1] != sent[0][1] and sent[2] == ('next', sent[0][1])
    with pytest.raises(RouterException) as exc:
        await run(req, 'old', 'older', 'new')
    assert not exc.value.replay_safe
    with pytest.raises(RouterException):
        await run(req, 'partial', final=False)
    with pytest.raises(RouterException):
        await run(req, 'partial', '')
    assert (await run(req, '```py\na\n```', '```py\na', '```py\nab\n```')).message.content == '```py\nab\n```'
    await run(follow, 'fork')
    assert sent[-1][1] != sent[0][1] and 'hello' in sent[-1][0]
    tool_req = req.model_copy(update={'tools': [{'type': 'function', 'function': {'name': 'weather'}}]})
    with patch('secrets.token_hex', return_value='testnonce'):
        result = await run(tool_req, '<tool>{"name":"weather","arguments":{},"_nonce":"testnonce"}</tool>')
    assert re.search('weather', sent[-1][0]) and 'testnonce' in sent[-1][0]
    assert result.finish_reason == 'tool_calls' and result.message.tool_calls[0].function.name == 'weather'
    assert not (await run(tool_req, '<tool>{"name":"weather","_nonce":"other"}</tool>')).message.tool_calls
