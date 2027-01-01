import uuid

import pytest

from app.core.circuit_breaker import circuit_breaker
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory
from app.models.entities import CredentialModelAccess, DiscoveredModel, Provider, ProviderCredential
from app.services.route_preview_service import RoutePreviewService


@pytest.mark.asyncio
async def test_preview_is_read_only_and_respects_restrictions():
    async with AsyncSessionLocal() as db:
        provider = Provider(name="preview", slug=uuid.uuid4().hex, adapter_type="openai",
                            base_url="https://fixture.invalid", configuration={})
        db.add(provider)
        await db.flush()
        creds = [ProviderCredential(provider_id=provider.id, name=n, encrypted_api_key=encrypt_secret("k"),
                                    key_fingerprint=uuid.uuid4().hex, masked_key="k", priority=i)
                 for i, n in enumerate(("a", "b"), start=1)]
        db.add_all(creds)
        await db.flush()
        model = DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m",
                                canonical_slug=provider.slug + "/m", supported_endpoints=["/chat/completions"])
        db.add(model)
        await db.commit()
        db.add(CredentialModelAccess(credential_id=creds[0].id, model_id=model.id, allowed=True, source="discovery"))
        db.add(CredentialModelAccess(credential_id=creds[1].id, model_id=model.id, allowed=False, source="error"))
        await db.commit()
        first = await RoutePreviewService.preview(db, model.canonical_slug)
        assert [c["credential_id"] for c in first["candidates"]] == [creds[0].id]
        before = dict(circuit_breaker._cooldown_until)
        second = await RoutePreviewService.preview(db, model.canonical_slug, endpoint="/audio/speech")
        assert second["candidates"] and all(not c["available"] and c["reason"] for c in second["candidates"])
        third_check = await RoutePreviewService.preview(db, model.canonical_slug)
        assert third_check["candidates"] == first["candidates"]
        assert before == dict(circuit_breaker._cooldown_until)
        circuit_breaker.record_failure(creds[0].id, ErrorCategory.RATE_LIMIT, 60, quota_scope="credential")
        third = await RoutePreviewService.preview(db, model.canonical_slug)
        assert third["candidates"] and all(not c["available"] and c["retry_after"] for c in third["candidates"])
        circuit_breaker.reset(creds[0].id)
