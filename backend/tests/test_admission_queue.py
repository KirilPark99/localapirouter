import asyncio
from types import SimpleNamespace as NS

import pytest

from app.core.admission import admission
from app.core.errors import RouterException
from app.services.quota_service import QuotaService
from app.routing.engine import RoutingEngine
from app.schemas.chat import ChatCompletionRequest, ChatMessage


def model():
    return NS(model_type="openai", provider_model_id="m", supported_endpoints=["/chat/completions"], max_output_tokens=10)


@pytest.mark.asyncio
async def test_queue_waits_only_for_local_concurrency_and_cleans_up(monkeypatch):
    monkeypatch.setattr(QuotaService, "reserve_dispatch", staticmethod(lambda *a, **k: asyncio.sleep(0, result=(None, ChatCompletionRequest(model="m", messages=[ChatMessage(role="user", content="x")])))))
    request = ChatCompletionRequest(model="m", messages=[ChatMessage(role="user", content="x")])
    provider = NS(adapter_type="openai", configuration={})
    cred = NS(id=4001, rpm_limit=None, tpm_limit=None, max_concurrency=1)
    first = await RoutingEngine._reserve_dispatch(cred, provider, model(), request)
    second = asyncio.create_task(RoutingEngine._reserve_dispatch(cred, provider, model(), request, wait_seconds=0.5))
    await asyncio.sleep(0.05)
    assert admission.waiters(cred.id) == 1
    with pytest.raises(RouterException) as denied:
        await RoutingEngine._reserve_dispatch(cred, provider, model(), request, wait_seconds=0.0)
    assert "concurrency" in denied.value.message.lower()
    first[0].finish()
    reservation, _, _ = await asyncio.wait_for(second, 1)
    assert admission.waiters(cred.id) == 0
    reservation.finish()
    # Cancellation releases the waiter slot.
    blocker = await RoutingEngine._reserve_dispatch(cred, provider, model(), request)
    waiting = asyncio.create_task(RoutingEngine._reserve_dispatch(cred, provider, model(), request, wait_seconds=5))
    await asyncio.sleep(0.05)
    waiting.cancel()
    with pytest.raises(asyncio.CancelledError):
        await waiting
    assert admission.waiters(cred.id) == 0
    blocker[0].finish()
