import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest

from app.core.errors import RouterException
from app.modules.base import ModuleExecutionContext, collect_chat_completion
from app.modules.loader import ModuleLoader
from app.schemas.chat import ChatCompletionRequest


@pytest.mark.asyncio
async def test_omniroute_muse_and_zcode():
    modules = ModuleLoader.scan_modules()
    code, web, z = "muse-code", "muse-spark-web", "z-code"
    for key, expected in ((code, "muse-wonder-1.0"), (web, "muse-spark-thinking"), (z, "glm-5.3-flash")):
        assert modules[key].status == "ready", modules[key].error
        assert expected in {m.id for m in modules[key].manifest.default_models}
    muse, spark, zcode = map(ModuleLoader.get_adapter, (code, web, z))
    for adapter in (muse, spark):
        assert not (await adapter.validate_credentials(ModuleExecutionContext()))[0]
    request = ChatCompletionRequest(model="muse-spark-1.3", max_tokens=40,
                                    messages=[{"role": "user", "content": "Запрос"}],
                                    tools=[{"type": "function", "function": {"name": "search"}}])

    def respond(req):
        assert req.url.host == "api.meta.ai"
        if req.url.path == "/muse-code/key":
            assert json.loads(req.content) == {"dca_token": "dca:fixture"}
            return httpx.Response(200, json={"api_key": "synthetic"})
        assert req.headers["authorization"] == "Bearer synthetic"
        assert req.url.path == "/v1/responses"
        payload = json.loads(req.content)
        assert payload["max_output_tokens"] == 512 and payload["stream"]
        assert payload["input"][0]["content"][0]["text"] == "Запрос"
        name = payload["tools"][0]["name"]
        assert name != "search"
        call = {"type": "function_call", "call_id": "c1", "name": name, "arguments": "{}"}
        event = {"type": "response.completed", "response": {"output": [call]}}
        return httpx.Response(200, text="data: " + json.dumps(event) + "\n\n")

    ctx = ModuleExecutionContext(credentials={"api_key": "dca:fixture"})
    client = httpx.AsyncClient(transport=httpx.MockTransport(respond))
    with patch("app.core.http_client.http_client_manager.get_client", return_value=client):
        reply = await muse.chat_completions(request, ctx)
    assert reply.choices[0].message.tool_calls[0].function.name == "search"
    assert request.tools[0]["function"]["name"] == "search"
    with pytest.raises(RouterException):
        await spark.chat_completions(request.model_copy(update={"model": "muse-spark"}), ctx)
    async def packets():
        sections = [{"view_model": {"primitive": {"text": "А"}}}]
        yield b"\x01" + json.dumps({"type": "full", "response": {"sections": sections}}).encode()
        delta = {"op": "delta", "path": "/sections/0/view_model/primitive/text", "value": "Б"}
        sections[0]["view_model"]["primitive"]["text"] = "АБ"
        yield (json.dumps({"type": "patch", "operations": [delta]}) + json.dumps({"sections": sections})).encode()

    with patch.dict(spark.stream_chat.__globals__, {"_prepare": AsyncMock(return_value=({}, "ecto1:fake"))}):
        pytest.importorskip("curl_cffi")
        with patch("curl_cffi.requests.AsyncSession.ws_connect") as connect:
            socket = connect.return_value.__aenter__.return_value
            socket.send_bytes = AsyncMock()
            socket.__anext__.side_effect = [data async for data in packets()]
            result = await spark.chat_completions(ChatCompletionRequest(model="muse-spark", messages=request.messages), ctx)
            assert result.choices[0].message.content == "АБ"
            assert [c.args[0][0] for c in socket.send_bytes.await_args_list] == [15, 13]

    native = AsyncMock(return_value={"toolCalls": [{"id": "c", "name": "search", "input": {"q": 1}}],
                                    "usage": {"inputTokens": 2, "outputTokens": 3}})
    with patch.object(zcode, "_generate", native):
        req = request.model_copy(update={"model": "glm-5.3-flash", "stream_options": {"include_usage": True}})
        result = await collect_chat_completion(zcode.stream_chat(req, ctx), req.model, require_complete=True)
    assert result.usage.total_tokens == 5 and result.choices[0].finish_reason == "tool_calls"
    assert json.loads(result.choices[0].message.tool_calls[0].function.arguments) == {"q": 1}
