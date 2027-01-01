import uuid

import httpx
import pytest
from fastapi import FastAPI

from app.api.deps import get_inference_key_dep
from app.api.v1.router import router
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.models.entities import DiscoveredModel, Provider, ProviderCredential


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


@pytest.mark.asyncio
async def test_embeddings_batch_shape_and_unsupported_model(monkeypatch):
    adapter = FakeAdapter()
    monkeypatch.setattr("app.adapters.factory.get_adapter", lambda _: adapter)
    app = FastAPI(); app.include_router(router)
    app.dependency_overrides[get_inference_key_dep] = lambda: None
    async with AsyncSessionLocal() as db:
        p = Provider(name="emb", slug=uuid.uuid4().hex, adapter_type="openai", base_url="https://fixture.invalid", configuration={})
        db.add(p); await db.flush()
        c = ProviderCredential(provider_id=p.id, name="e", encrypted_api_key=encrypt_secret("k"),
                               key_fingerprint=uuid.uuid4().hex, masked_key="k")
        db.add(c); await db.flush()
        m = DiscoveredModel(provider_id=p.id, provider_model_id="text-embed", display_name="embed",
                            canonical_slug=p.slug + "/embed", capabilities={"embeddings": True}, supported_endpoints=["/embeddings"])
        db.add(m); await db.commit()
        slug = m.canonical_slug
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
