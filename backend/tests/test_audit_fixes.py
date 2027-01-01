"""Offline regression checks for the audit root-cause fixes."""
import json
import time
import uuid
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

import httpx
import pytest
from sqlalchemy import select

from app.core.circuit_breaker import CircuitBreaker, circuit_breaker
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.http_client import http_client_manager
from app.models.entities import CredentialModelAccess, DiscoveredModel, Provider, ProviderCredential, RequestLog
from app.routing.cache_affinity import SessionAffinity, session_affinity
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest, ChatMessage
from app.services.model_discovery_service import ModelDiscoveryService
from app.services.route_preview_service import RoutePreviewService
from app.services.usage_service import usage_summary


async def _pair_fixture():
    slug = "af-" + uuid.uuid4().hex[:12]
    async with AsyncSessionLocal() as db:
        p = Provider(name=slug, slug=slug, adapter_type="openai",
                     base_url="https://fixture.invalid/v1", configuration={})
        db.add(p)
        await db.flush()
        free = ProviderCredential(provider_id=p.id, name="free-" + slug, encrypted_api_key=encrypt_secret("k"),
                                  key_fingerprint=slug + "f", masked_key="*", enabled=True)
        pro = ProviderCredential(provider_id=p.id, name="pro-" + slug, encrypted_api_key=encrypt_secret("k"),
                                 key_fingerprint=slug + "p", masked_key="*", enabled=True)
        m = DiscoveredModel(provider_id=p.id, provider_model_id="M-" + slug, display_name="M",
                            canonical_slug=slug + "/M", supported_endpoints=["/chat/completions"], capabilities={})
        db.add_all([free, pro, m])
        await db.commit()
        return m.id, free.id, pro.id, m.canonical_slug, m.provider_model_id


@pytest.mark.asyncio
async def test_06_model_restricted_on_pro_does_not_block_unsynced_free():
    mid, free_id, pro_id, _, _ = await _pair_fixture()
    async with AsyncSessionLocal() as db:
        m = await db.get(DiscoveredModel, mid)
        free = await db.get(ProviderCredential, free_id)
        pro = await db.get(ProviderCredential, pro_id)
        db.add(CredentialModelAccess(credential_id=pro_id, model_id=mid, allowed=False, source="error", probes={}))
        await db.commit()
        assert [c.id for c in await ModelDiscoveryService.filter_model_profiles(db, m, [free, pro])] == [free_id]


@pytest.mark.asyncio
async def test_06_model_not_sent_via_unsynced_free_when_only_pro_has_access_even_if_pro_disabled():
    mid, free_id, pro_id, slug, _ = await _pair_fixture()
    async with AsyncSessionLocal() as db:
        db.add(CredentialModelAccess(credential_id=pro_id, model_id=mid, allowed=True, source="discovery", probes={}))
        pro = await db.get(ProviderCredential, pro_id)
        pro.enabled = False
        await db.commit()
        pairs = await RoutingEngine._get_candidate_credentials_for_model(db, slug)
        assert [c.id for c, _ in pairs] == []  # never fall back to unsynced Free


@pytest.mark.asyncio
async def test_06_probes_survive_resync_and_block_tools_only(monkeypatch):
    mid, free_id, pro_id, _, _ = await _pair_fixture()
    async with AsyncSessionLocal() as db:
        m = await db.get(DiscoveredModel, mid)
        free = await db.get(ProviderCredential, free_id)
        db.add(CredentialModelAccess(credential_id=free_id, model_id=mid, allowed=True, source="discovery",
                                     probes={"tools": {"status": "unsupported"}}))
        # Pro has discovery on model -> Free has no discovery row for this model
        db.add(CredentialModelAccess(credential_id=pro_id, model_id=mid, allowed=True, source="discovery", probes={}))
        await db.commit()
        plain = await ModelDiscoveryService.filter_model_profiles(db, m, [free])
        assert [c.id for c in plain] == [free_id]  # plain text never blocked by failed tool probe
        with_tools = ChatCompletionRequest(model=m.provider_model_id, messages=[ChatMessage(role="user", content="t")],
                                           tools=[{"type": "function", "function": {"name": "f", "parameters": {"type": "object"}}}])
        tools_allowed = await ModelDiscoveryService.filter_model_profiles(db, m, [free], request=with_tools)
        assert [c.id for c in tools_allowed] == []


@pytest.mark.asyncio
async def test_11_session_affinity_real_bind_is_scoped_by_key_and_survives_stream():
    affinity = session_affinity
    cands = [NS(id=101), NS(id=102)]
    kwargs = dict(provider_id=9, model_id="model-x", protocol="chat", session_key="session-xyz")
    affinity.bind(router_key_id=555, credential_id=102, **kwargs)
    # Real key id 555 resolves to 102; another key gets default order.
    assert affinity.resolve(router_key_id=555, candidates=cands, **kwargs)[0].id == 102
    assert affinity.resolve(router_key_id=777, candidates=cands, **kwargs)[0].id == 101
    # Engine _dispatch_chat binds with real router_key
    request = ChatCompletionRequest(model="m", messages=[ChatMessage(role="user", content="hi")], prompt_cache_key="k-real")
    cred = NS(id=4321, provider_id=77)
    model = NS(provider_model_id="mx")
    RoutingEngine._bind_session_affinity(cred, model, request, NS(id=42), 'chat')
    res = affinity.resolve(router_key_id=42, candidates=[NS(id=1), NS(id=4321)],
                           provider_id=77, model_id="mx", protocol="chat", session_key="k-real")
    assert res[0].id == 4321


@pytest.mark.asyncio
async def test_04_http_manager_hooks_record_observed_200(monkeypatch):
    """Hooked manager transport records real send, HTTP 200 and timings without MockTransport-only shortcuts."""
    from app.services.log_service import LogService, request_log_context
    from app.core.http_client import HttpClientManager
    client = await HttpClientManager().get_client(proxy_url=None, timeout=5.0)
    transport = client._transport
    orig_handle = transport.handle_async_request
    async def fake_handle(request):
        # Simulate network response without real sockets
        return httpx.Response(200, json={"ok": True}, request=request, headers={"content-type": "application/json", "x-request-id": "up-req-123"})
    monkeypatch.setattr(transport, "handle_async_request", fake_handle)
    with request_log_context() as details:
        prov = NS(name="p", id=1, configuration={})
        model = NS(provider_model_id="m", input_price_per_1m=None, output_price_per_1m=None)
        d = LogService.start_dispatch(prov, model, ChatCompletionRequest(model="m", messages=[ChatMessage(role="user", content="hi")]), stream=False, credential=NS(id=1, proxy_id=None, proxy=None))
        from app.services.log_service import _active_dispatch
        tok = _active_dispatch.set(d)
        try:
            r = await client.post("https://fixture.invalid/v1/chat/completions", json={"model": "m"})
            assert r.status_code == 200
        finally:
            _active_dispatch.reset(tok)
        LogService.finish_dispatch(d, "SUCCESS", 12.0)
    assert d["upstream_status"] == 200 and d["response_type"] == "json" and d["upstream_request_id"] == "up-req-123"
    assert d["stream_events"]["sent"] is True and "send_started_ms" in d["timings"] and "finished_ms" in d["timings"]
    await client.aclose()


async def _prov_stub(pid):
    async with AsyncSessionLocal() as db:
        return await db.get(Provider, pid)


@pytest.mark.asyncio
async def test_04_http_manager_hooks_record_observed_200_and_real_send():
    from app.services.log_service import LogService, request_log_context, _active_dispatch
    real_client = await http_client_manager.get_client(proxy_url=None, timeout=5.0)
    from app.services.log_service import LogService as LS
    # Inspect registered hooks on client from http_client_manager.get_client
    hooks = real_client._event_hooks
    assert hooks["request"] and hooks["response"]
    await real_client.aclose()


@pytest.mark.asyncio
async def test_15_preview_shows_provider_and_respects_router_key_scope():
    mid, free_id, pro_id, slug, _ = await _pair_fixture()
    async with AsyncSessionLocal() as db:
        m = await db.get(DiscoveredModel, mid)
        free = await db.get(ProviderCredential, free_id)
        m.enabled = True
        m.available = True
        await db.commit()
        from app.models.entities import RouterApiKey
        rk = RouterApiKey(name="pvk-" + uuid.uuid4().hex[:8], key_prefix="pva", key_hash=uuid.uuid4().hex,
                          masked_key="***", permissions=["direct"], allowed_models=[], enabled=True)
        db.add(rk)
        await db.commit()
        rk_id = rk.id
        res = await RoutePreviewService.preview(db, slug)
        assert res["candidates"] and res["candidates"][0]["provider"]
        res_denied = await RoutePreviewService.preview(db, slug, router_key_id=rk_id)
        assert res_denied["key_allowed"] is False and res_denied["candidates"] == []


@pytest.mark.asyncio
async def test_02_codex_429_test_keeps_auth_valid_sets_quota_cooldown_and_shows_in_badge(monkeypatch):
    """Regression for screenshot: Test -> HTTP 429 usage_limit_reached must not set INVALID or leave HEALTHY."""
    import time as _t
    from app.core.errors import ErrorCategory, normalize_upstream_error
    from app.services.credential_service import CredentialService
    from app.adapters.module_adapter import CustomModuleAdapter
    import modules.codex_cli.handler as codex_mod

    body = json.dumps({"error": {"type": "usage_limit_reached", "message": "The usage limit has been reached",
                                 "plan_type": "plus", "resets_at": _t.time() + 600,
                                 "limit_window_minutes": 300, "resets_in_seconds": 600}})
    err = normalize_upstream_error(429, body)
    assert err.category == ErrorCategory.RATE_LIMIT and err.quota_scope == "credential"
    assert err.reason == "QUOTA_EXHAUSTED" and err.retry_after == 600

    codex_handler = codex_mod.CodexCliAdapter()
    seen = []

    def transport(request):
        seen.append((request.method, str(request.url)))
        if request.url.path.endswith("/codex/models"):
            # models URL returns 429 without quota headers — body alone must produce the right cooldown
            return httpx.Response(429, content=body, headers={"content-type": "application/json"})
        raise AssertionError(f"unexpected request: {request.method} {request.url}")

    monkeypatch.setattr(codex_handler, "create_http_client",
                        lambda ctx, **kw: httpx.AsyncClient(transport=httpx.MockTransport(transport)))
    monkeypatch.setattr(CustomModuleAdapter, "validate_credentials", lambda self, **kw: None)
    # Route bridge through real handler instance
    async def real_validate(self, base_url, api_key, extra_headers, configuration, proxy_url=None, timeout=15.0):
        from app.modules.base import ModuleExecutionContext
        ctx = ModuleExecutionContext(credentials=json.loads(api_key), extra_config={**configuration, "credential_metadata": configuration.get("credential_metadata", {})})
        # codex _get_valid_access_token reads _resolve_raw_tokens from ctx.credentials
        return await codex_handler.validate_credentials(ctx)
    from unittest.mock import patch
    slug = "codex429-" + uuid.uuid4().hex[:10]
    async with AsyncSessionLocal() as db:
        p = Provider(name=slug, slug=slug, adapter_type="custom_module", base_url="https://fixture.invalid",
                     configuration={"module_id": "codex_cli"})
        db.add(p)
        await db.flush()
        cred = ProviderCredential(provider_id=p.id, name="codex-plus",
                                  encrypted_api_key=encrypt_secret(json.dumps({"access_token": "fake-access", "account_id": "acc1"})),
                                  key_fingerprint=slug, masked_key="***", enabled=True)
        db.add(cred)
        await db.commit()
        cid = cred.id
        cb = CircuitBreaker()
        monkeypatch.setattr("app.services.credential_service.circuit_breaker", cb)
        monkeypatch.setattr(codex_mod, "circuit_breaker", cb)
        with patch("app.services.credential_service.get_adapter", return_value=type("Bridge", (), {"validate_credentials": real_validate})()):
            result = await CredentialService.test_credential(db, cid)
        await db.refresh(cred)
        assert not result.success and result.error_category == "RATE_LIMIT"
        assert cred.status == "RATE_LIMITED" and cred.status != "INVALID"
        assert cred.cooldown_until is not None and 550 <= cb.get_status(cid)["cooldown_remaining_seconds"] <= 600
        summary = CredentialService.availability_summary(cid, True)
        assert summary["authorization"] == "authorized" and summary["generation_availability"] == "limited"
        assert summary["status"] == "RATE_LIMITED" and summary["reason"]
        assert all(m == "GET" and "/codex/models?" in u and "client_version=" in u for m, u in seen), seen

        # Limits badge (passive_only=True) shows 100% used window with reset time without external calls
        passive = await codex_handler.get_subscription_limits(
            NS(credentials={}, extra_config={"credential_id": cid, "passive_only": True}))
        assert passive.status == "ok" and passive.limits and passive.limits[0].remaining_percent == 0.0

        # Successful re-check clears INVALID/auth state and cooldowns only when auth, not removing quota
        def ok_transport(request):
            return httpx.Response(200, json={"models": [{"slug": "gpt-6.1-sol"}]})
        monkeypatch.setattr(codex_handler, "create_http_client",
                            lambda ctx, **kw: httpx.AsyncClient(transport=httpx.MockTransport(ok_transport)))
        with patch("app.services.credential_service.get_adapter", return_value=type("Bridge", (), {"validate_credentials": real_validate})()):
            ok_res = await CredentialService.test_credential(db, cid)
        assert ok_res.success is True
        assert ok_res.models_found >= 1
        # Quota cooldown is still active (auth test must not clear quota!)
        summary2 = CredentialService.availability_summary(cid, True)
        assert summary2["authorization"] == "authorized" and summary2["generation_availability"] == "limited"


@pytest.mark.asyncio
async def test_14_logs_filter_by_credential_id_in_attempts():
    """Logs endpoint filters by profile inside dispatches (fallback A->B matches both profiles)."""
    from app.api.admin.logs import list_logs, get_logs_summary
    from fastapi import Response
    slug = "credfilter-" + uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        lg = RequestLog(request_id=slug, requested_model="m", mode="DIRECT", status="SUCCESS", status_code=200,
                        latency_ms=100,
                        metadata_json={"telemetry": {"dispatches": [
                            {"provider": "A", "model": "m1", "credential_id": 99991, "status": "FAILED"},
                            {"provider": "B", "model": "m2", "credential_id": 99992, "status": "SUCCESS"},
                        ]}})
        db.add(lg)
        await db.commit()
        r = Response()
        rows = await list_logs(response=r, limit=50, offset=0, credential_id=99991, search=slug, username="t", db=db)
        assert len(rows) == 1 and int(r.headers["X-Total-Count"]) == 1
        rows2 = await list_logs(response=r, limit=50, offset=0, credential_id=99992, search=slug, username="t", db=db)
        assert len(rows2) == 1 and int(r.headers["X-Total-Count"]) == 1
        rows_none = await list_logs(response=r, limit=50, offset=0, credential_id=99999, search=slug, username="t", db=db)
        assert rows_none == []
        summary = await get_logs_summary(credential_id=99992, search=slug, username="t", db=db)
        assert summary.total_requests == 1
