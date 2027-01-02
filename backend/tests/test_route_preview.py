import uuid
import asyncio
from datetime import datetime, timedelta, timezone

import pytest

from app.core.circuit_breaker import circuit_breaker
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory, RouterException
from app.core.admission import admission
from app.models.entities import CredentialModelAccess, DiscoveredModel, Provider, ProviderCredential, Proxy, RouterApiKey, RoutingProfile, RoutingCandidate
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest
from app.schemas.entities import PeriodQuotaRule
from app.services.quota_service import QuotaService, counter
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


@pytest.mark.asyncio
async def test_preview_route_permissions_quota_and_queue_cleanup(monkeypatch):
    async with AsyncSessionLocal() as db:
        provider = Provider(name="preview quota", slug=uuid.uuid4().hex, adapter_type="openai", base_url="https://fixture.invalid", configuration={})
        db.add(provider)
        await db.flush()
        cred = ProviderCredential(provider_id=provider.id, name="p", encrypted_api_key=encrypt_secret("k"),
                                  key_fingerprint=uuid.uuid4().hex, masked_key="k", max_concurrency=1)
        model = DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m",
                                canonical_slug=provider.slug + "/m", supported_endpoints=["/chat/completions"])
        profile = RoutingProfile(name="preview", slug=uuid.uuid4().hex)
        key = RouterApiKey(name="preview", key_prefix="fixture", key_hash=uuid.uuid4().hex, masked_key="fixture",
                           permissions=["routes"], allowed_routes=["*"])
        db.add_all([cred, model, profile, key])
        await db.flush()
        db.add(RoutingCandidate(profile_id=profile.id, provider_id=provider.id, credential_id=cred.id, model_id=model.id, priority_order=1))
        name = "route/" + profile.slug
        key.quota_rules = [PeriodQuotaRule(id=uuid.uuid4().hex, scope="profile", model=name, requests=1).model_dump(mode="json")]
        await db.commit()
        assert (await RoutePreviewService.preview(db, name, router_key_id=key.id))["summary"]["available"] == 1
        await QuotaService.admit(db, key, name)
        await db.commit()
        with pytest.raises(RouterException):
            await QuotaService.admit(db, key, name)
        entry = (await RoutePreviewService.preview(db, name, router_key_id=key.id))["candidates"][0]
        assert not entry["available"] and entry["reason"] == "quota_exhausted"

        cred.quota_rules = [PeriodQuotaRule(id=uuid.uuid4().hex, tokens=1).model_dump(mode="json")]
        await db.commit()
        request = ChatCompletionRequest(model=model.canonical_slug, messages=[{"role": "user", "content": "fixture"}])
        with pytest.raises(RouterException):
            await RoutingEngine._reserve_dispatch(cred, provider, model, request, wait_seconds=0.05)
        assert admission.load("credential", cred.id)[0] == 0
        slot, _ = RoutingEngine._reserve_credential(cred, request, model)
        slot.finish(0)

        now = datetime.now(timezone.utc)
        cred.quota_rules = [PeriodQuotaRule(id=uuid.uuid4().hex, period="interval", requests=1,
                            start=now - timedelta(days=2), end=now - timedelta(days=1)).model_dump(mode="json")]
        await db.commit()
        with pytest.raises(RouterException):
            await QuotaService.reserve_dispatch(provider, model, request, credential=cred)
        entry = (await RoutePreviewService.preview(db, model.canonical_slug))["candidates"][0]
        assert not entry["available"] and entry["reason"] == "quota_interval_inactive"

        cred.quota_rules = [PeriodQuotaRule(id=uuid.uuid4().hex, usd=1.0).model_dump(mode="json")]
        model.input_price_per_1m = model.output_price_per_1m = 0
        model.max_output_tokens = 10
        await db.commit()
        from app.models.entities import CredentialPeriodQuotaCounter
        row, _ = await counter(db, cred.id, cred.quota_rules[0], now, CredentialPeriodQuotaCounter)
        row.usd = 1.0
        await db.commit()
        ticket, _ = await QuotaService.reserve_dispatch(provider, model, request, credential=cred)
        assert (await RoutePreviewService.preview(db, model.canonical_slug))["summary"]["available"] == 1
        await ticket.finish(dispatched=False)

        proxy = Proxy(name="fixture", host="fixture.invalid", port=1234)
        db.add(proxy)
        await db.flush()
        cred.proxy_id = proxy.id
        await db.commit()
        circuit_breaker.record_proxy_failure(proxy.id, 60)
        try:
            assert not await RoutingEngine._get_candidate_credentials_for_model(db, model.canonical_slug)
            with pytest.raises(RouterException) as error:
                await RoutingEngine._get_candidate_credentials_for_model(db, model.canonical_slug, explain_unavailable=True)
            assert error.value.reason == "PROXY_ERROR"
            assert (await RoutePreviewService.preview(db, model.canonical_slug))["summary"]["available"] == 0
        finally:
            circuit_breaker._proxy_cooldown_until.pop(proxy.id, None)

        denied = CredentialModelAccess(credential_id=cred.id, model_id=model.id, allowed=False, source="discovery", probes={})
        db.add(denied)
        await db.commit()
        assert not await RoutingEngine._candidate_credentials(db, provider, model, credential_id=cred.id)
        assert (await RoutePreviewService.preview(db, name))["summary"]["available"] == 0


@pytest.mark.asyncio
async def test_preview_does_not_rewind_concurrent_profile_failover(monkeypatch):
    async with AsyncSessionLocal() as db:
        provider = Provider(name="preview race", slug=uuid.uuid4().hex, adapter_type="openai", base_url="https://fixture.invalid", configuration={})
        db.add(provider)
        await db.flush()
        db.add(ProviderCredential(provider_id=provider.id, name="p", encrypted_api_key=encrypt_secret("k"), key_fingerprint=uuid.uuid4().hex, masked_key="k"))
        model = DiscoveredModel(provider_id=provider.id, provider_model_id="m", display_name="m", canonical_slug=provider.slug + "/m")
        db.add(model)
        await db.commit()
        paused, release = asyncio.Event(), asyncio.Event()
        original = RoutingEngine._get_candidate_credentials_for_model
        async def barrier(*args, **kwargs):
            result = await original(*args, **kwargs)
            paused.set()
            await release.wait()
            return result
        monkeypatch.setattr(RoutingEngine, "_get_candidate_credentials_for_model", barrier)
        monkeypatch.setattr(RoutingEngine, "_profile_positions", {})
        scope = (provider.id, None)
        chain = lambda: RoutingEngine._profile_chain(scope, [1, 2], lambda i: (i,))
        assert next(chain()) == 1
        task = asyncio.create_task(RoutePreviewService.preview(db, model.canonical_slug))
        await asyncio.wait_for(paused.wait(), 3)
        flow = chain()
        assert next(flow) == 1 and next(flow) == 2
        release.set()
        await task
        assert next(chain()) == 2
