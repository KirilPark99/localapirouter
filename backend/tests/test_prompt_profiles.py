from unittest.mock import AsyncMock

import httpx
import pytest

from app.api.deps import get_current_admin, get_router_key_dep
from app.core.database import AsyncSessionLocal
from app.main import app
from app.models.entities import RouterApiKey, RoutingProfile
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionChoice, ChatCompletionResponse, ChatMessage
from app.services.api_key_service import ApiKeyService


@pytest.mark.asyncio
async def test_prompt_first_turn_and_route_permissions(monkeypatch):
    async with AsyncSessionLocal() as db:
        db.add(RoutingProfile(name="Prompt test", slug="prompt-test"))
        await db.commit()
    key = RouterApiKey(id=789, permissions=["routes"], allowed_routes=["prompt-test"])
    monkeypatch.setitem(app.dependency_overrides, get_current_admin, lambda: "admin")
    monkeypatch.setitem(app.dependency_overrides, get_router_key_dep, lambda: key)
    monkeypatch.setattr(ApiKeyService, "admit_inference", AsyncMock())
    reply = ChatMessage(role="assistant", content="OK")
    dispatch = AsyncMock(return_value=ChatCompletionResponse(
        model="test", choices=[ChatCompletionChoice(message=reply, finish_reason="stop")]))
    monkeypatch.setattr(RoutingEngine, "route_chat_completions", dispatch)
    profile = {"slug": "editor", "target": "route/prompt-test", "text": "Fix spelling."}
    alias = "prompt/editor"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        path = "/api/admin/prompts"
        assert (await client.post(path, json=profile)).status_code == 201
        assert (await client.post(path, json=profile)).status_code == 409
        assert (await client.get(path + "/editor")).json() == {**profile, "role": "system"}
        card = await client.get("/v1/models/" + alias)
        assert card.status_code == 200 and profile["text"] not in card.text

        first = [{"role": "system", "content": "Be brief."}, {"role": "user", "content": "Hi"}]
        history = [*first, {"role": "assistant", "content": "OK"}, {"role": "user", "content": "Next"}]
        preset = {"role": "system", "content": profile["text"]}
        for messages, expected in [(first, [preset, *first]), (history, history),
                                   ([preset, *first], [preset, *first]), (first, [preset, *first])]:
            result = await client.post("/v1/chat/completions", json={"model": alias, "messages": messages})
            assert result.status_code == 200
            assert dispatch.await_args is not None
            request = dispatch.await_args.kwargs["request"]
            assert request.model == profile["target"]
            assert [m.model_dump(exclude_none=True) for m in request.messages] == expected

        for role in ("developer", "user", "assistant"):
            updated = {**profile, "role": role}
            assert (await client.put(path + "/editor", json=updated)).status_code == 200
            assert (await client.get(path + "/editor")).json() == updated
            embedded = {**preset, "role": role}
            expected = [first[0], embedded, first[1]]
            for incoming, outgoing in [(first, expected), (expected, expected), (history, history)]:
                result = await client.post("/v1/chat/completions", json={"model": alias, "messages": incoming})
                assert result.status_code == 200
                sent = dispatch.await_args.kwargs["request"].messages
                assert [m.model_dump(exclude_none=True) for m in sent] == outgoing
        assert (await client.put(path + "/editor", json={**profile, "role": "tool"})).status_code == 422
        dispatch.reset_mock()
        key.allowed_routes = []
        assert alias not in (await client.get("/v1/models")).text
        assert (await client.post("/v1/chat/completions", json={"model": alias, "messages": first})).status_code == 403
        dispatch.assert_not_awaited()
        assert (await client.delete(path + "/editor")).status_code == 200
        assert (await client.get(path + "/editor")).status_code == 404
