import asyncio
import json
import uuid
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select

from app.api.deps import get_inference_key_dep
from app.api.v1.router import router
from app.core.admission import admission
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.http_client import http_client_manager
from app.models.entities import DiscoveredModel, Provider, ProviderCredential, RequestLog
from app.schemas.entities import PeriodQuotaRule, RouterApiKeyCreate
from app.services.api_key_service import ApiKeyService
from app.services.quota_service import QuotaService


class FakeAdapter:
    def __init__(self, data=None):
        self.calls = []
        self.data = data
    async def embeddings(self, **kwargs):
        self.calls.append(kwargs)
        n = len(kwargs["payload"]["input"]) if isinstance(kwargs["payload"]["input"], list) else 1
        return self.data if self.data is not None else {
            "data": [{"object": "embedding", "index": i, "embedding": [0.5, -1.0]} for i in reversed(range(n))],
            "usage": {"prompt_tokens": 4, "total_tokens": 4}}


async def seed_embeddings(**limits):
    async with AsyncSessionLocal() as db:
        p = Provider(name="emb", slug=uuid.uuid4().hex, adapter_type="openai", base_url="https://fixture.invalid", configuration={})
        db.add(p); await db.flush()
        c = ProviderCredential(provider_id=p.id, name="e", encrypted_api_key=encrypt_secret("k"),
                               key_fingerprint=uuid.uuid4().hex, masked_key="k")
        db.add(c); await db.flush()
        m = DiscoveredModel(provider_id=p.id, provider_model_id="text-embed", display_name="embed", input_price_per_1m=1,
                            canonical_slug=p.slug + "/embed", capabilities={"embeddings": True}, supported_endpoints=["/embeddings"])
        db.add(m); await db.commit()
        key = await ApiKeyService.create_key(db, RouterApiKeyCreate(name=p.slug, **limits))
        return m.canonical_slug, c.id, key


@pytest.mark.asyncio
async def test_embeddings_batch_shape_and_unsupported_model(monkeypatch):
    adapter = FakeAdapter()
    monkeypatch.setattr("app.adapters.factory.get_adapter", lambda _: adapter)
    app = FastAPI(); app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    slug, _, _ = await seed_embeddings()
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture") as client:
        ok = await client.post("/v1/embeddings", json={"model": slug, "input": ["a", "bb"]})
        assert ok.status_code == 200, ok.text
        body = ok.json()
        assert [d["index"] for d in body["data"]] == [0, 1] and adapter.calls[0]["model_id"] == "text-embed"
        assert body["usage"]["total_tokens"] == 4
        bad = await client.post("/v1/embeddings", json={"model": slug, "input": []})
        assert bad.status_code == 400
        unknown = await client.post("/v1/embeddings", json={"model": "no-such-model", "input": "x"})
        assert unknown.status_code == 503
        adapter.data = {"data": [{"index": 0, "embedding": [float("nan")]}]}
        invalid = await client.post("/v1/embeddings", json={"model": slug, "input": "x"})
        assert invalid.status_code == 502
        adapter.data = {"data": [{"index": 0, "embedding": [1]}], "usage": {"prompt_tokens": True}}
        invalid = await client.post("/v1/embeddings", json={"model": slug, "input": "x"})
        assert invalid.status_code == 502


@pytest.mark.asyncio
async def test_embeddings_settle_input_only_usage_even_for_invalid_vectors(monkeypatch):
    slug, cred_id, key = await seed_embeddings(quota_rules=[PeriodQuotaRule(tokens=8, usd=1)])
    app = FastAPI()
    app.include_router(router)
    calls = []

    def upstream(request):
        calls.append(json.loads(request.content)["dimensions"])
        return httpx.Response(200, json={
            "data": [{"index": 0, "embedding": [0.125, 0.25]}],
            "usage": {"prompt_tokens": 4, "total_tokens": 4}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as mock, httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://fixture", headers={"X-API-Key": key.raw_api_key}
    ) as client:
        monkeypatch.setattr(http_client_manager, "get_client", AsyncMock(return_value=mock))
        for size, status in [(2, 200), (3, 502), (2, 429)]:
            result = await client.post("/v1/embeddings", json={"model": slug, "input": "abc", "dimensions": size})
            assert result.status_code == status
        assert calls == [2, 3]
        summary = (await client.get("/v1/usage")).json()
        assert summary["tokens"]["measured"] == {"input": 8, "output": 0}
        assert summary["quotas"][0]["used"]["tokens"] == 8
        assert summary["estimated_cost_usd"] == pytest.approx(8e-6)
    assert admission.load("credential", cred_id)[0] == admission.load("router-key", key.id)[0] == 0
    async with AsyncSessionLocal() as db:
        rows = (await db.scalars(select(RequestLog).where(RequestLog.router_key_id == key.id).order_by(RequestLog.id))).all()
        assert [row.status_code for row in rows] == [200, 502, 429]
        assert all("[0.125, 0.25]" not in str(row.metadata_json) for row in rows)


@pytest.mark.asyncio
@pytest.mark.parametrize("limits,refusal", [({"request_limit": 1}, 401), ({"quota_rules": [{"requests": 1}]}, 429)])
async def test_embeddings_charge_one_request_and_stop_at_limit(monkeypatch, limits, refusal):
    slug, _, key = await seed_embeddings(**limits)
    app = FastAPI()
    app.include_router(router)
    adapter = FakeAdapter(data={"data": [{"index": 0, "embedding": [0.1]}]})
    monkeypatch.setattr("app.adapters.factory.get_adapter", lambda _: adapter)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://fixture",
                                 headers={"X-API-Key": key.raw_api_key}) as client:
        body = {"model": slug, "input": "test"}
        result = await client.post("/v1/embeddings", json=body)
        assert result.status_code == 200 and result.json()["usage"]["estimated"]
        assert (await client.post("/v1/embeddings", json=body)).status_code == refusal
    assert len(adapter.calls) == 1


@pytest.mark.asyncio
async def test_embeddings_cancel_releases_slots_and_retains_sent_quota(monkeypatch):
    slug, cred_id, key = await seed_embeddings(quota_rules=[PeriodQuotaRule(tokens=100)])
    app = FastAPI()
    app.include_router(router)
    sent = asyncio.Event()

    async def upstream(request):
        sent.set()
        await asyncio.Event().wait()

    async with httpx.AsyncClient(transport=httpx.MockTransport(upstream)) as mock, httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://fixture", headers={"X-API-Key": key.raw_api_key}
    ) as client:
        monkeypatch.setattr(http_client_manager, "get_client", AsyncMock(return_value=mock))
        task = asyncio.create_task(client.post("/v1/embeddings", json={"model": slug, "input": "abc"}))
        await asyncio.wait_for(sent.wait(), timeout=3)
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
    assert admission.load("credential", cred_id)[0] == admission.load("router-key", key.id)[0] == 0
    async with AsyncSessionLocal() as db:
        row = await db.scalar(select(RequestLog).where(RequestLog.router_key_id == key.id))
        assert row.status == "CANCELLED"
        stored = await ApiKeyService.get_key(db, key.id)
        assert (await QuotaService.usage(db, stored))[0]["used"]["tokens"] == 3
