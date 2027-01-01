"""End-to-end ASGI checks for native Codex Responses path; loopback MockTransport only."""
import json
import uuid

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import func, select

from app.api.deps import get_inference_key_dep
from app.api.v1.router import router
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.http_client import http_client_manager
from app.models.entities import DiscoveredModel, Provider, ProviderCredential, RequestLog
from app.schemas.chat import ChatCompletionRequest


def _sse_lines(events):
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)


def completed_events(kind="response.completed", text="native reply"):
    items = []
    if text:
        items.append({"id": "msg_1", "type": "message", "status": "completed", "role": "assistant",
                      "content": [{"type": "output_text", "text": text, "annotations": []}]})
    return [
        {"type": "response.created", "response": {"id": "resp_upstream1", "object": "response", "status": "in_progress"}},
        {"type": "response.output_text.delta", "output_index": 0, "item_id": "msg_1", "delta": text},
        {"type": kind, "response": {"id": "resp_upstream1", "object": "response",
                                    "status": "completed" if kind == "response.completed" else "incomplete",
                                    "output": items, "output_text": text,
                                    "usage": {"input_tokens": 9, "output_tokens": 5, "total_tokens": 14}}},
    ]


async def seed_codex(db):
    slug = "native-codex-" + uuid.uuid4().hex
    provider = Provider(name=slug, slug=slug, adapter_type="custom_module", base_url=f"module://{slug}",
                        configuration={"module_id": "codex_cli"})
    db.add(provider)
    await db.flush()
    cred = ProviderCredential(provider_id=provider.id, name=slug, encrypted_api_key=encrypt_secret(
        json.dumps({"access_token": "synthetic-access", "account_id": "acc1", "auto_detect_local": False})),
        key_fingerprint=slug, masked_key="***")
    db.add(cred)
    await db.flush()
    model = DiscoveredModel(provider_id=provider.id, provider_model_id="gpt-native-test", display_name="native",
                            canonical_slug=slug + "/m", supported_endpoints=["/responses", "/chat/completions"],
                            capabilities={"chat": True, "responses_native": True})
    db.add(model)
    await db.commit()
    return model.canonical_slug


@pytest.mark.asyncio
@pytest.mark.parametrize("kind", ["response.completed", "response.incomplete"])
async def test_native_codex_json_passthrough_preserves_ids_and_one_send(monkeypatch, kind):
    from modules.codex_cli.handler import CodexCliAdapter
    from app.modules.loader import ModuleLoader
    adapter = CodexCliAdapter()
    monkeypatch.setattr(ModuleLoader, "_adapters", {**ModuleLoader._adapters, "codex_cli": adapter})
    sent = []

    def upstream(request):
        sent.append((request.method, str(request.url), json.loads(request.content)))
        return httpx.Response(200, text=_sse_lines(completed_events(kind)))

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    async with AsyncSessionLocal() as db, httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        monkeypatch.setattr(http_client_manager, "get_client", lambda **kw: client)
        monkeypatch.setattr(adapter, "create_http_client", lambda ctx: httpx.AsyncClient(transport=client._transport))
        slug = await seed_codex(db)
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://fixture") as http:
            response = await http.post("/v1/responses", json={"model": slug, "input": "hello", "store": False})
            assert response.status_code == 200, response.text
            body = response.json()
            assert body["id"] == "resp_upstream1"
            assert body["status"] == ("completed" if kind == "response.completed" else "incomplete")
            assert body["output_text"] == "native reply"
            assert body["usage"] == {"input_tokens": 9, "output_tokens": 5, "total_tokens": 14}
            assert len(sent) == 1
            url, payload = sent[0][1], sent[0][2]
            assert url.endswith("/codex/responses") and payload["store"] is False
            log = await db.scalar(select(RequestLog).order_by(RequestLog.id.desc()))
            assert log is not None and log.input_tokens == 9 and log.output_tokens == 5


@pytest.mark.asyncio
async def test_native_codex_sse_preserves_events_and_truncation_fails(monkeypatch):
    from modules.codex_cli.handler import CodexCliAdapter
    from app.modules.loader import ModuleLoader
    adapter = CodexCliAdapter()
    monkeypatch.setattr(ModuleLoader, "_adapters", {**ModuleLoader._adapters, "codex_cli": adapter})
    mode = ["ok"]
    sent = []

    def upstream(request):
        sent.append(json.loads(request.content))
        if mode[0] == "ok":
            return httpx.Response(200, text=_sse_lines(completed_events()))
        if mode[0] == "truncated":
            return httpx.Response(200, text='data: {"type":"response.output_text.delta","delta":"hi"}\n\n')
        return httpx.Response(200, text=_sse_lines([{"type": "response.failed", "response": {
            "id": "resp_fail", "status": "failed",
            "error": {"type": "server_error", "message": "upstream exploded"}}}]))

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    async with AsyncSessionLocal() as db, httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as client:
        monkeypatch.setattr(http_client_manager, "get_client", lambda **kw: client)
        monkeypatch.setattr(adapter, "create_http_client", lambda ctx: httpx.AsyncClient(transport=client._transport))
        slug = await seed_codex(db)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as http:
            response = await http.post("/v1/responses", json={"model": slug, "input": "hi", "stream": True})
            assert response.status_code == 200 and "event: response.completed" in response.text
            assert len(sent) == 1

            mode[0] = "truncated"
            response = await http.post("/v1/responses", json={"model": slug, "input": "hi", "stream": True})
            assert "response.failed" in response.text and "response.completed" not in response.text
            assert len(sent) == 2  # post-submission failure is never replayed

            mode[0] = "failed"
            response = await http.post("/v1/responses", json={"model": slug, "input": "hi", "stream": True})
            assert "response.failed" in response.text and "response.completed" not in response.text
            assert len(sent) == 3
