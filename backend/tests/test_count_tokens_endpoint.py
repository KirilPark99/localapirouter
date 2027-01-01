import httpx
import pytest
from fastapi import FastAPI

from app.api.deps import get_inference_key_dep
from app.api.v1.router import router


@pytest.mark.asyncio
async def test_count_tokens_is_local_estimate_and_never_dispatches(monkeypatch):
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    called = []
    async def no_upstream(*args, **kwargs):
        called.append(True)
        raise AssertionError("no upstream call allowed")
    monkeypatch.setattr("app.core.http_client.http_client_manager.get_client", no_upstream)
    body = {"model": "m", "system": "be short", "max_tokens": 10,
            "messages": [{"role": "user", "content": "Hello"}],
            "tools": [{"name": "lookup", "input_schema": {"type": "object"}}]}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
        response = await client.post("/v1/messages/count_tokens", json=body)
        assert response.status_code == 200 and not called
        data = response.json()
        assert data["estimated"] is True and data["input_tokens"] > 0
        without_tools = await client.post("/v1/messages/count_tokens",
                                          json={**body, "tools": []})
        assert without_tools.json()["input_tokens"] < data["input_tokens"]
        bad = await client.post("/v1/messages/count_tokens", json={"model": "m"})
        assert bad.status_code == 400
