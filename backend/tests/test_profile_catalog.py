import uuid
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import select

from app.adapters.base import DiscoveredModelData
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.models.entities import DiscoveredModel, Provider, ProviderCredential
from app.services import model_discovery_service as catalog


@pytest.mark.asyncio
@pytest.mark.parametrize("reverse", [False, True])
async def test_union(monkeypatch, reverse):
    async with AsyncSessionLocal() as db:
        p = Provider(name="test", slug=uuid.uuid4().hex, adapter_type="generic_openai", base_url="https://fixture.invalid")
        db.add(p)
        await db.flush()
        free, pro = profiles = [ProviderCredential(provider_id=p.id, name=name, masked_key="test",
            encrypted_api_key=encrypt_secret(name), key_fingerprint=name) for name in ("AB", "ABCD")]
        db.add_all(profiles)
        await db.commit()
        adapter = AsyncMock()
        monkeypatch.setattr(catalog, "get_adapter", lambda _: adapter)
        sync = catalog.ModelDiscoveryService.fetch_models_for_credential
        for c in profiles[::(-1 if reverse else 1)] + [free]:
            adapter.list_models.return_value = [DiscoveredModelData(provider_model_id=k, display_name=k) for k in c.name]
            await sync(db, c.id)
        models = {m.provider_model_id: m for m in await db.scalars(select(DiscoveredModel).filter_by(provider_id=p.id))}
        assert set(models) == set("ABCD") and all(m.available for m in models.values())
        model = models["C"]
        assert await catalog.filter_model_profiles(db, model, profiles) == [pro]
        adapter.list_models.return_value = []
        await sync(db, pro.id)
        assert await catalog.filter_model_profiles(db, model, profiles) == [pro]
        await db.delete(pro)
        await db.commit()
        mid = model.id
        db.expunge_all()
        assert await db.get(DiscoveredModel, mid)
