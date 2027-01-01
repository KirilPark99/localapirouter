import asyncio
import base64
import email.message
import io
import json
import urllib.error

import pytest

import modules.duckduckgo_web.handler as ddg
from app.core.errors import ErrorCategory, RouterException
from app.modules.base import ChatStreamAccumulator, ModuleExecutionContext
from app.schemas.chat import ChatCompletionRequest, ChatMessage, FunctionCall, ToolCall


class _Headers:
    def __init__(self, values=None):
        self.values = values or {}

    def get(self, key):
        return self.values.get(key)

    def get_all(self, key):
        return [self.values[key]] if key in self.values else []


class _Response:
    def __init__(self, lines, headers=None, body=b"", status=200):
        self.lines = lines
        self.headers = _Headers(headers)
        self.body = body
        self.status = status
        self.closed = False

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()

    def __iter__(self):
        return iter(self.lines)

    def read(self, size=-1):
        data, self.body = self.body, b""
        return data if size < 0 else data[:size]

    def close(self):
        self.closed = True


class _Opener:
    def __init__(self, effects):
        self.effects = list(effects)
        self.calls = 0

    def open(self, *args, **kwargs):
        self.calls += 1
        effect = self.effects.pop(0) if len(self.effects) > 1 else self.effects[0]
        if isinstance(effect, BaseException):
            raise effect
        return effect


def _http_error(code, body):
    return urllib.error.HTTPError(
        "https://duck.ai/duckchat/v1/chat",
        code,
        "fixture",
        email.message.Message(),
        io.BytesIO(body.encode()),
    )


def _request(**kwargs):
    return ChatCompletionRequest(
        model=kwargs.pop("model", "gpt-5.4-mini"),
        messages=kwargs.pop("messages", [ChatMessage(role="user", content="hello")]),
        **kwargs,
    )


def _install_adapter(monkeypatch, opener, model="gpt-5.4-mini"):
    adapter = ddg.DuckDuckGoWebAdapter()

    async def resolve(*args):
        return model

    adapter._resolve_model = resolve
    monkeypatch.setattr(adapter, "_warm_session_sync", lambda ctx: None)
    monkeypatch.setattr(adapter, "_acquire_auth_headers_sync", lambda *args: {"x-vqd-4": "fixture"})
    monkeypatch.setattr(ddg, "build_opener", lambda *args: opener)
    return adapter


async def _consume(adapter, request, ctx=None):
    chunks = [chunk async for chunk in adapter.stream_chat(request, ctx or ModuleExecutionContext())]
    acc = ChatStreamAccumulator()
    for chunk in chunks:
        acc.feed(chunk)
    return acc.response("gpt-5.4-mini", require_complete=True)


def test_live_catalog_filters_paid_models_and_sets_honest_capabilities():
    data = {"models": [
        {
            "id": "free-model", "name": "Free Model", "accessTier": ["free"],
            "entityHasAccess": True, "supportsImageUpload": True,
            "supportedTools": ["WebSearch"], "supportedReasoningEffort": ["low"],
        },
        {
            "id": "paid-model", "name": "Paid Model", "accessTier": ["pro"],
            "entityHasAccess": False, "supportsImageUpload": True,
            "supportedTools": ["WebSearch"], "supportedReasoningEffort": ["low"],
        },
    ]}
    models, ids = ddg._parse_live_models(data, False)
    assert ids == {"free-model"}
    assert [m.provider_model_id for m in models] == ["free-model"]
    assert models[0].capabilities == {
        "chat": True, "streaming": True, "vision": False, "tools": True, "reasoning": True,
    }

    models, ids = ddg._parse_live_models(data, True)
    assert ids == {"free-model", "paid-model"}
    assert next(m for m in models if m.provider_model_id == "paid-model").display_name == "Paid Model (pro)"


@pytest.mark.asyncio
async def test_resolve_model_aliases_but_rejects_unknowns(monkeypatch):
    adapter = ddg.DuckDuckGoWebAdapter()
    ids = {"gpt-5.4-mini", "gpt-6-luna"}
    monkeypatch.setattr(adapter, "_fetch_live_catalog_sync", lambda ctx: ([], ids))
    assert await adapter._resolve_model("gpt-5.6-luna", ModuleExecutionContext()) == "gpt-6-luna"
    with pytest.raises(RouterException) as caught:
        await adapter._resolve_model("missing-model", ModuleExecutionContext())
    assert caught.value.category == ErrorCategory.MODEL_NOT_FOUND
    assert ddg.normalize_model("duckduckgo-web/claude-haiku-4-5") == "claude-haiku-5-5"
    assert ddg.normalize_model(None) == "gpt-5.4-mini"


def test_payload_protocol_and_tool_contract(monkeypatch):
    monkeypatch.setattr(ddg, "_DURABLE_JWK", {"kty": "RSA", "n": "fixture", "e": "AQAB"})
    adapter = ddg.DuckDuckGoWebAdapter()
    lookups = [{
        "type": "function",
        "function": {
            "name": "lookup",
            "description": "Look up a value",
            "parameters": {"type": "object", "properties": {"q": {"type": "string"}}},
        },
    }]
    request = ChatCompletionRequest(
        model="gpt-5.4-mini",
        messages=[
            ChatMessage(role="system", content="Follow system."),
            ChatMessage(role="developer", content="Dev rule."),
            ChatMessage(role="user", content="hello"),
            ChatMessage(role="assistant", tool_calls=[
                ToolCall(id="call_1", function=FunctionCall(name="lookup", arguments='{"q":"x"}')),
            ]),
            ChatMessage(role="tool", tool_call_id="call_1", content="result"),
        ],
        tools=lookups,
    )
    tools = ddg._client_tools_for_ddg(request)
    payload = adapter._build_payload(request, "gpt-5.4-mini", tools, "nonce-1")

    assert payload["model"] == "gpt-5.4-mini"
    assert payload["canUseTools"] is True
    assert payload["reasoningEffort"] == "none"
    assert payload["metadata"]["toolChoice"] == {
        "NewsSearch": False, "VideosSearch": False, "LocalSearch": False, "WeatherForecast": False,
    }
    assert payload["canUseApproxLocation"] is None
    assert payload["canDelegateImageGeneration"] is None
    assert payload["durableStream"]["publicKey"]["kty"] == "RSA"
    assert payload["durableStream"]["messageId"] and payload["durableStream"]["conversationId"]
    messages = payload["messages"]
    assert all(message["role"] in ("user", "assistant") for message in messages)
    assert "Follow system." in messages[0]["content"] and "Dev rule." in messages[0]["content"]
    assert "<tool>" in messages[0]["content"] and "nonce-1" in messages[0]["content"]
    assert any("[Tool result]" in message["content"] for message in messages)
    assert any('"tool_calls"' in message["content"] for message in messages)
    assert any("Client protocol reminder" in message["content"] for message in messages)

    # reasoningEffort is required for every model, including Mistral.
    mistral = adapter._build_payload(_request(model="mistral-small-2603"), "mistral-small-2603")
    assert mistral["reasoningEffort"] == "none"

    with pytest.raises(RouterException):
        adapter._build_payload(
            _request(messages=[ChatMessage(role="user", content=[
                {"type": "image_url", "image_url": {"url": "https://fixture.invalid/a.png"}},
            ])]),
            "gpt-5.4-mini",
        )


def test_tool_call_parser_enforces_nonce_names_and_parallel_limit():
    tools = {"lookup": {"parameters": {}}}
    request = _request(tools=[{"type": "function", "function": {"name": "lookup"}}])
    text = 'Before <tool>{"name":"lookup","arguments":{"q":"x"},"_nonce":"nonce-1"}</tool> after'
    content, calls = ddg._parse_tool_calls(text, tools, "nonce-1", request)
    assert content == "Before  after"
    assert len(calls) == 1 and calls[0].function.name == "lookup"
    assert json.loads(calls[0].function.arguments) == {"q": "x"}

    raw = '<tool>{"name":"lookup","arguments":{},"_nonce":"wrong"}</tool>'
    content, calls = ddg._parse_tool_calls(raw, tools, "nonce-1", request)
    assert content == raw and calls == []

    two = ('<tool>{"name":"lookup","arguments":{},"_nonce":"nonce-1"}</tool>'
           '<tool>{"name":"lookup","arguments":{},"_nonce":"nonce-1"}</tool>')
    limited = _request(tools=[{"type": "function", "function": {"name": "lookup"}}],
                       parallel_tool_calls=False)
    assert ddg._parse_tool_calls(two, tools, "nonce-1", limited) == (two, [])


@pytest.mark.asyncio
async def test_streaming_tool_call_roundtrip(monkeypatch):
    monkeypatch.setattr(ddg.secrets, "token_hex", lambda n: "nonce-1")
    tool = '<tool>{"name":"lookup","arguments":{"q":"x"},"_nonce":"nonce-1"}</tool>'
    response = _Response([
        ("data: " + json.dumps({"message": tool}) + "\n").encode(),
        b"data: [DONE]\n",
    ])
    opener = _Opener([response])
    adapter = _install_adapter(monkeypatch, opener)
    request = _request(tools=[{
        "type": "function",
        "function": {"name": "lookup", "description": "Lookup", "parameters": {"type": "object"}},
    }])
    result = await _consume(adapter, request)
    message = result.choices[0].message
    assert result.choices[0].finish_reason == "tool_calls"
    assert message.content is None
    calls = message.tool_calls or []
    assert calls and calls[0].function.name == "lookup"
    assert json.loads(calls[0].function.arguments) == {"q": "x"}


@pytest.mark.asyncio
async def test_err_bn_limit_is_not_retried(monkeypatch):
    opener = _Opener([_http_error(418, '{"type":"ERR_BN_LIMIT"}')])
    adapter = _install_adapter(monkeypatch, opener)
    with pytest.raises(RouterException) as caught:
        await _consume(adapter, _request())
    assert caught.value.category == ErrorCategory.RATE_LIMIT
    assert opener.calls == 1


@pytest.mark.asyncio
async def test_err_challenge_retries_once_with_fresh_headers(monkeypatch):
    opener = _Opener([
        _http_error(418, '{"type":"ERR_CHALLENGE"}'),
        _Response([b'data: {"message":"ok"}\n', b"data: [DONE]\n"]),
    ])
    adapter = _install_adapter(monkeypatch, opener)
    result = await _consume(adapter, _request())
    assert result.choices[0].message.content == "ok"
    assert opener.calls == 2


@pytest.mark.asyncio
async def test_stream_without_done_keeps_content(monkeypatch):
    response = _Response(
        [b'data: {"message":"partial"}\n'],
        headers={"Content-Type": "text/event-stream"},
    )
    adapter = _install_adapter(monkeypatch, _Opener([response]))
    chunks = []
    with pytest.raises(RouterException) as caught:
        async for chunk in adapter.stream_chat(_request(), ModuleExecutionContext()):
            chunks.append(chunk)
    assert len(chunks) == 1 and 'partial' in chunks[0]
    assert not caught.value.replay_safe and caught.value.reason == 'STREAM_TRUNCATED'


@pytest.mark.asyncio
async def test_tool_stream_without_done_blocks_execution(monkeypatch):
    monkeypatch.setattr(ddg.secrets, "token_hex", lambda n: "nonce-1")
    tool = '<tool>{"name":"lookup","arguments":{"q":"x"},"_nonce":"nonce-1"}</tool>'
    response = _Response(
        [("data: " + json.dumps({"message": tool}) + "\n").encode()],
        headers={"Content-Type": "text/event-stream"},
    )
    adapter = _install_adapter(monkeypatch, _Opener([response]))
    request = _request(tools=[{
        "type": "function",
        "function": {"name": "lookup", "description": "Lookup", "parameters": {"type": "object"}},
    }])
    with pytest.raises(RouterException) as caught:
        async for chunk in adapter.stream_chat(request, ModuleExecutionContext()):
            pytest.fail('Unconfirmed tool call escaped')
    assert not caught.value.replay_safe


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("response", "expected_status"),
    [
        (_Response([], headers={"Content-Type": "text/html; charset=utf-8"},
                   body=b"<html>challenge</html>"), 502),
        (_Response([], headers={"Content-Type": "application/json"},
                   body=b'{"type":"ERR_BN_LIMIT"}'), 429),
        (_Response([], headers={"Content-Type": "application/json"},
                   body=b'{"type":"ERR_MODEL_RESTRICTED"}'), 403),
    ],
)
async def test_non_sse_response_is_classified(monkeypatch, response, expected_status):
    adapter = _install_adapter(monkeypatch, _Opener([response]))
    with pytest.raises(RouterException) as caught:
        await _consume(adapter, _request())
    assert caught.value.status_code == expected_status
    assert caught.value.upstream_status == 200
    if expected_status == 403:
        assert caught.value.reason == 'MODEL_RESTRICTED'
        assert caught.value.category != ErrorCategory.AUTH_ERROR
    if expected_status == 429:
        assert caught.value.category == ErrorCategory.RATE_LIMIT
        assert caught.value.retry_after == ddg.SOFT_BLOCK_RETRY_AFTER


@pytest.mark.asyncio
async def test_empty_sse_stream_is_not_a_rate_limit(monkeypatch):
    response = _Response(
        [b"event: ping\n"],
        headers={"Content-Type": "text/event-stream"},
    )
    adapter = _install_adapter(monkeypatch, _Opener([response]))
    with pytest.raises(RouterException) as caught:
        await _consume(adapter, _request())
    assert caught.value.status_code == 502
    assert caught.value.upstream_status == 200 and not caught.value.replay_safe
    assert caught.value.retry_after is None


@pytest.mark.asyncio
@pytest.mark.parametrize('message', ['<tool>{', '<tool>{"name":"lookup","arguments":{}}</tool>', ''])
async def test_unconfirmed_action_never_finishes(monkeypatch, message):
    opener = _Opener([_Response([('data: ' + json.dumps({'message': message})).encode(), b'data: [DONE]'])])
    request = _request(tools=[{'type': 'function', 'function': {'name': 'lookup'}}])
    with pytest.raises(RouterException) as caught:
        await _consume(_install_adapter(monkeypatch, opener), request)
    assert opener.calls == 1 and not caught.value.replay_safe


def test_retry_after_and_typed_rejection():
    from datetime import datetime, timezone
    from app.core.errors import parse_retry_after, normalize_upstream_error
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    assert parse_retry_after('Thu, 01 Jan 2026 00:02:00 GMT', now) == 120
    assert parse_retry_after('Wed, 31 Dec 2025 23:59:59 GMT', now) == 0
    assert parse_retry_after('0.5') == .5
    for value in (None, 'nan', '1e999', '-3', '', '9' * 500):
        assert parse_retry_after(value) is None
    err = normalize_upstream_error(403, {'error': {'code':'model_not_allowed'}})
    assert err.reason == 'MODEL_RESTRICTED' and err.scope == 'model'
    assert normalize_upstream_error(exception=OSError()).upstream_status is None


@pytest.mark.asyncio
async def test_429_clears_session_and_honors_retry_after(monkeypatch):
    adapter = _install_adapter(monkeypatch, _Opener([_http_error(429, '{"type":"ERR_BN_LIMIT"}')]))
    adapter._pending_vqd["anonymous"] = "pending"
    adapter._cookies["anonymous"] = {"a": "b"}
    adapter._warmed.add("anonymous")
    with pytest.raises(RouterException) as caught:
        await _consume(adapter, _request())
    assert caught.value.category == ErrorCategory.RATE_LIMIT
    assert caught.value.retry_after == ddg.SOFT_BLOCK_RETRY_AFTER
    assert "anonymous" not in adapter._pending_vqd
    assert "anonymous" not in adapter._cookies
    assert "anonymous" not in adapter._warmed
    assert ddg._chat_error(429, "{}", 120).retry_after == 120


def test_solver_runs_with_vendored_parse5():
    script = b"({client_hashes:['placeholder'],meta:{}});"
    solved = ddg.solve_challenge_sync(base64.b64encode(script).decode())
    payload = json.loads(base64.b64decode(solved))
    assert payload["meta"]["origin"] == "https://duck.ai"
    assert len(payload["client_hashes"]) == 1
    assert payload["client_hashes"][0] != "placeholder"
