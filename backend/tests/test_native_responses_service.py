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
            assert payload["model"] == "gpt-native-test"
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


@pytest.mark.asyncio
@pytest.mark.parametrize("stream,blocked,failed", [
    (False, False, False), (True, False, False), (True, True, False), (False, False, True), (True, False, True)])
async def test_native_guardrails_cover_rewritten_input_and_split_output(monkeypatch, stream, blocked, failed):
    from types import SimpleNamespace
    from app.modules.loader import ModuleLoader
    from app.security.registry import GuardrailRegistry
    from modules.codex_cli.handler import CodexCliAdapter

    adapter = CodexCliAdapter()
    monkeypatch.setattr(ModuleLoader, "_adapters", {**ModuleLoader._adapters, "codex_cli": adapter})
    sent = []
    events = completed_events(text="SECRET")
    events[1:2] = [{"type": "response.output_text.delta", "delta": "SEC"},
                   {"type": "response.output_text.delta", "delta": "RET"}]
    if failed:
        events[-1] = {"type": "response.failed", "response": {"error": {"message": "SECRET"}}}

    def upstream(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, text=_sse_lines(events))

    async def pre(payload, **kwargs):
        rewritten = type(payload).model_validate_json(payload.model_dump_json().replace("REPLACE_ME", "clean"))
        return SimpleNamespace(block=False, modified_payload=rewritten)

    async def post(content, **kwargs):
        return SimpleNamespace(block=blocked, modified_content=json.loads(json.dumps(content).replace("SECRET", "CLEARED")))

    async def config(*args, **kwargs):
        return {"credential_masking_enabled": True, "mask_outbound": True, "mask_inbound": True,
                "custom_credential_patterns": [{"pattern": "REPLACE_ME", "replacement": "clean"}]}

    monkeypatch.setattr(GuardrailRegistry, "run_pre_call_hooks", pre)
    monkeypatch.setattr(GuardrailRegistry, "run_post_call_hooks", post)
    monkeypatch.setattr(GuardrailRegistry, "get_security_config", config)
    monkeypatch.setattr(adapter, "create_http_client", lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(upstream)))
    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    async with AsyncSessionLocal() as db:
        slug = await seed_codex(db)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
            response = await client.post("/v1/responses", json={"model": slug, "input": [{"type": "message", "id": "message-id",
                "role": "user", "content": "clean"}], "stream": stream, "include": ["REPLACE_ME"],
                "metadata": {"note": "REPLACE_ME"}, "tools": [{"type": "function", "name": "fn",
                    "description": "REPLACE_ME", "parameters": {"type": "object", "properties": {}}}]})
    assert len(sent) == 1 and "REPLACE_ME" not in json.dumps(sent)
    assert sent[0]["model"] == "gpt-native-test"
    assert "SECRET" not in response.text and '"SEC"' not in response.text and '"RET"' not in response.text
    if failed:
        assert response.status_code == 502 or (response.status_code == 200 and "response.failed" in response.text)
    elif blocked:
        assert response.status_code == 503 or (response.status_code == 200 and "response.failed" in response.text)
    else:
        assert response.status_code == 200 and "CLEARED" in response.text


@pytest.mark.asyncio
async def test_native_websocket_rewrites_input_and_releases_key(monkeypatch):
    from types import SimpleNamespace
    from fastapi.testclient import TestClient
    from app.core.admission import admission
    from app.modules.loader import ModuleLoader
    from app.schemas.entities import RouterApiKeyCreate
    from app.security.registry import GuardrailRegistry
    from app.services.api_key_service import ApiKeyService
    from modules.codex_cli.handler import CodexCliAdapter

    async with AsyncSessionLocal() as db:
        key = await ApiKeyService.create_key(db, RouterApiKeyCreate(name=uuid.uuid4().hex, quota_rules=[{"tokens": 10000}]))
        slug = await seed_codex(db)
    adapter = CodexCliAdapter()
    monkeypatch.setattr(ModuleLoader, "_adapters", {**ModuleLoader._adapters, "codex_cli": adapter})
    sent = []

    def upstream(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, text=_sse_lines(completed_events()))

    async def pre(payload, **kwargs):
        rewritten = type(payload).model_validate_json(payload.model_dump_json().replace("REPLACE_ME", "clean"))
        return SimpleNamespace(block=False, modified_payload=rewritten)

    monkeypatch.setattr(GuardrailRegistry, "run_pre_call_hooks", pre)
    monkeypatch.setattr(adapter, "create_http_client", lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(upstream)))
    app = FastAPI()
    app.include_router(router)
    with TestClient(app, raise_server_exceptions=False) as client:
        with client.websocket_connect("/v1/responses", headers={"Authorization": "Bearer " + key.raw_api_key}) as ws:
            ws.send_json({"model": slug, "input": "REPLACE_ME", "max_output_tokens": 24})
            assert ws.receive_json()["status"] == "completed"
    assert len(sent) == 1 and "REPLACE_ME" not in json.dumps(sent)
    assert sent[0]["model"] == "gpt-native-test"
    assert admission.load("router-key", key.id)[0] == 0
    async with AsyncSessionLocal() as db:
        from app.services.quota_service import QuotaService
        stored = await ApiKeyService.get_key(db, key.id)
        assert stored.total_requests == 1
        assert (await QuotaService.usage(db, stored))[0]["used"]["tokens"] == 14


@pytest.mark.asyncio
@pytest.mark.parametrize("disconnect_at", ["http.response.start", "http.response.body"])
async def test_native_disconnect_during_send_releases_credential(monkeypatch, disconnect_at):
    from starlette.requests import ClientDisconnect, Request
    from app.adapters.module_adapter import CustomModuleAdapter
    from app.api.v1.router import responses_api
    from app.core.admission import admission
    from app.schemas.chat import ResponsesRequest

    closed = []

    async def upstream(self, **kwargs):
        try:
            yield {"type": "response.output_text.delta", "delta": "first"}
            pytest.fail("disconnected client must not request another event")
        finally:
            closed.append(True)

    async def send(message):
        if message["type"] == disconnect_at:
            raise OSError("client disconnected")

    monkeypatch.setattr(CustomModuleAdapter, "responses_native", upstream)
    scope = {"type": "http", "headers": [], "asgi": {"spec_version": "2.4"}}
    async with AsyncSessionLocal() as db:
        slug = await seed_codex(db)
        cred_id = await db.scalar(select(ProviderCredential.id).where(ProviderCredential.name == slug.split("/")[0]))
        response = await responses_api(ResponsesRequest(model=slug, input="text", stream=True), None, db, Request(scope))
        with pytest.raises(ClientDisconnect):
            await response(scope, None, send)
        assert admission.load("credential", cred_id)[0] == 0 and closed == [True]
        row = await db.scalar(select(RequestLog).where(RequestLog.requested_model == slug))
        assert row.status == "CANCELLED" and row.metadata_json["telemetry"]["dispatches"][0]["status"] == "CANCELLED"


@pytest.mark.asyncio
@pytest.mark.parametrize("cancel", [False, True])
async def test_native_unmasked_stream_yields_before_terminal_and_closes(monkeypatch, cancel):
    import asyncio
    from types import SimpleNamespace
    from app.services.log_service import LogService
    from app.services.native_responses_service import NativeResponsesService

    closed, settlements, slots, logs = [], [], [], []
    waiting = asyncio.Event()

    async def source():
        try:
            yield {"type": "response.output_text.delta", "delta": "first"}
            waiting.set()
            await asyncio.Event().wait()
        finally:
            closed.append(True)

    class Ticket:
        async def finish(self, usage, **kwargs):
            settlements.append((usage, kwargs))

    async def log(**kwargs):
        logs.append(kwargs["status"])

    monkeypatch.setattr(LogService, "record_request_log", log)
    obj = SimpleNamespace(id=1, provider_model_id="model")
    request = SimpleNamespace(state=SimpleNamespace())
    events = NativeResponsesService._events(source(), SimpleNamespace(finish=slots.append), Ticket(), None,
        "model", obj, obj, obj, "request", {}, None, request, None, True, False)
    assert '"delta": "first"' in await anext(events)
    if cancel:
        task = asyncio.create_task(anext(events))
        await waiting.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    else:
        await events.aclose()
    assert closed == [True] and logs == ["CANCELLED"]
    assert len(slots) == 1 and len(settlements) == 1 and settlements[0][1]["dispatched"]
