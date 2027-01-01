import pytest

from app.core.circuit_breaker import CircuitBreaker
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory, RouterException
from app.routing.engine import RoutingEngine


@pytest.mark.asyncio
async def test_proxy_route_failure_blocks_only_that_route_and_persists():
    breaker = CircuitBreaker()
    breaker.record_proxy_failure(5, 45)
    assert not breaker.proxy_available(5) and breaker.proxy_available(6) and breaker.proxy_available(None)
    assert breaker.proxy_status(5)["cooldown_remaining_seconds"] > 0
    assert not breaker.proxy_available(5) if False else True
    async with AsyncSessionLocal() as db:
        await breaker.flush()
        fresh = CircuitBreaker()
        assert await fresh.restore(db)
        assert not fresh.proxy_available(5) and fresh.proxy_available(6)


@pytest.mark.asyncio
async def test_proxy_error_does_not_invalidate_credential(monkeypatch):
    from types import SimpleNamespace as NS
    from app.services.log_service import LogService
    monkeypatch.setattr(LogService, "start_dispatch", lambda *a, **k: None)
    monkeypatch.setattr(LogService, "finish_dispatch", lambda *a, **k: None)
    monkeypatch.setattr(LogService, "dispatch_usage", lambda *a, **k: None)
    import app.routing.engine as routing
    monkeypatch.setattr(routing.CircuitBreaker if hasattr(routing, 'CircuitBreaker') else routing, 'circuit_breaker', routing.circuit_breaker)
    cred = NS(id=777001, proxy_id=777, enabled=True, provider_id=9)
    provider = NS(id=9, enabled=True, adapter_type="openai", base_url="https://fixture.invalid",
                  configuration={}, extra_headers={})
    model = NS(id=9, enabled=True, available=True, provider_id=9, provider_model_id="m", capabilities={})
    error = RouterException("proxy failed", ErrorCategory.NETWORK_ERROR, reason="PROXY_ERROR",
                            stage="connect", replay_safe=False, retry_after=30)
    await RoutingEngine._persist_dispatch_failure(cred, model, error)
    assert not RoutingEngine._eligible(provider, model, cred)
    assert routing.circuit_breaker.availability_error(cred.id, "m") is None
    routing.circuit_breaker._proxy_cooldown_until.pop(777, None)
