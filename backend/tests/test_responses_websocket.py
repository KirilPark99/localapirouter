import json
import uuid

import pytest
from fastapi import FastAPI
from starlette.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.api.v1.router import router
from app.core.admission import admission
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.models.entities import DiscoveredModel, Provider, ProviderCredential
from app.schemas.chat import ChatCompletionChoice, ChatCompletionResponse, ChatMessage, UsageInfo
from app.schemas.entities import RouterApiKeyCreate
from app.services.api_key_service import ApiKeyService


@pytest.mark.asyncio
async def test_websocket_responses_auth_turn_validation_and_two_turns(monkeypatch):
    async with AsyncSessionLocal() as db:
        created = await ApiKeyService.create_key(db, RouterApiKeyCreate(name="ws-" + uuid.uuid4().hex, request_limit=2))
        restricted = await ApiKeyService.create_key(db, RouterApiKeyCreate(
            name="ws-" + uuid.uuid4().hex, ip_restrictions=["192.0.2.0/24"]))
        token = created.raw_api_key
        slug = "ws-model-" + uuid.uuid4().hex
        provider = Provider(name=slug, slug=slug, adapter_type="openai",
                            base_url="https://fixture.invalid/v1", configuration={})
        db.add(provider)
        await db.flush()
        db.add(ProviderCredential(provider_id=provider.id, name="c", encrypted_api_key=encrypt_secret("k"),
                                  key_fingerprint=uuid.uuid4().hex, masked_key="*"))
        db.add(DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m",
                               canonical_slug=slug, supported_endpoints=["/chat/completions"], capabilities={}))
        await db.commit()

    import app.api.v1.router as v1_router

    calls = []
    async def fake_chat(payload, request, response, db=None, router_key=None):
        await ApiKeyService.reserve_inference(db, router_key, request, payload.model, 3, 2)
        calls.append((payload.model, router_key.id if router_key else None))
        return ChatCompletionResponse(
            model=payload.model, choices=[ChatCompletionChoice(message=ChatMessage(role="assistant", content="ok"), finish_reason="stop")],
            usage=UsageInfo(prompt_tokens=3, completion_tokens=2, total_tokens=5))
    monkeypatch.setattr(v1_router, "chat_completions", fake_chat)

    app = FastAPI()
    app.include_router(router)
    with TestClient(app, raise_server_exceptions=False) as client:
        for headers in ({}, {"Authorization": f"Bearer {restricted.raw_api_key}"}):
            with pytest.raises(WebSocketDisconnect) as denied:
                with client.websocket_connect("/v1/responses", headers=headers) as ws:
                    ws.receive_text()
            assert denied.value.code == 4401
        with client.websocket_connect("/v1/responses", headers={"Authorization": f"Bearer {token}"}) as ws:
            ws.send_bytes(b"not text")
            assert ws.receive_json()["type"] == "response.failed"
            ws.send_text(json.dumps({"model": slug, "input": "first", "store": False}))
            first = json.loads(ws.receive_text())
            assert first.get("object") == "response", first
            assert admission.load("router-key", created.id)[0] == 0
            ws.send_text(json.dumps({"model": slug, "input": [{"type": "function_call_output", "call_id": "missing"}], "stream": True, "store": False}))
            second = json.loads(ws.receive_text())
            assert second.get("type") in ("response.failed", "error"), second
            ws.send_text(json.dumps({"model": slug, "input": "third", "store": False}))
            third = json.loads(ws.receive_text())
            assert third.get("object") == "response", third
            assert admission.load("router-key", created.id)[0] == 0
            ws.send_json({"model": slug, "input": "over limit"})
            with pytest.raises(WebSocketDisconnect) as denied:
                ws.receive_json()
            assert denied.value.code == 4401
        assert len(calls) == 2 and calls[0][1] == calls[1][1] and calls[0][1] is not None


@pytest.mark.asyncio
async def test_websocket_response_cancel_aborts_active_turn(monkeypatch):
    import asyncio
    async with AsyncSessionLocal() as db:
        created = await ApiKeyService.create_key(db, RouterApiKeyCreate(name="wsc-" + uuid.uuid4().hex))
        token = created.raw_api_key
        slug = "wsc-model-" + uuid.uuid4().hex
        provider = Provider(name=slug, slug=slug, adapter_type="openai",
                            base_url="https://fixture.invalid/v1", configuration={})
        db.add(provider)
        await db.flush()
        db.add(ProviderCredential(provider_id=provider.id, name="c", encrypted_api_key=encrypt_secret("k"),
                                  key_fingerprint=uuid.uuid4().hex, masked_key="*"))
        db.add(DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m",
                               canonical_slug=slug, supported_endpoints=["/chat/completions"], capabilities={}))
        await db.commit()

    from starlette.responses import StreamingResponse
    import app.api.v1.router as v1_router
    cancelled = []

    async def slow_stream():
        try:
            yield 'data: {"id":"r1","object":"chat.completion.chunk","created":1,"model":"m","choices":[{"index":0,"delta":{"content":"hi"},"finish_reason":null}]}\n\n'
            await asyncio.sleep(30)
        finally:
            cancelled.append(True)

    async def fake_chat(payload, request, response, db=None, router_key=None):
        return StreamingResponse(slow_stream(), media_type="text/event-stream")

    monkeypatch.setattr(v1_router, "chat_completions", fake_chat)
    app = FastAPI()
    app.include_router(router)
    with TestClient(app, raise_server_exceptions=False) as client:
        with client.websocket_connect("/v1/responses", headers={"Authorization": f"Bearer {token}"}) as ws:
            ws.send_text(json.dumps({"model": slug, "input": "long turn", "stream": True, "store": False}))
            # Drain a few streaming events, then cancel mid-turn (not via disconnect).
            seen_types = []
            for _ in range(10):
                ev = json.loads(ws.receive_text())
                seen_types.append(ev.get("type"))
                if ev.get("type") == "response.output_text.delta" or "choices" in str(ev):
                    ws.send_json({"model": slug, "input": "during active turn"})
                    assert ws.receive_json()["response"]["error"]["code"] == "turn_in_progress"
                    ws.send_text(json.dumps({"type": "response.cancel"}))
                    break
            final_types = []
            for _ in range(20):
                ev = json.loads(ws.receive_text())
                final_types.append(ev.get("type"))
                if ev.get("type") in ("response.cancelled", "response.failed") and cancelled:
                    break
            assert cancelled, f"active generation was not cancelled; seen={seen_types + final_types}"

