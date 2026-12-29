import asyncio
from unittest.mock import AsyncMock

import httpx

from app.core.http_client import HttpClientManager, http_client_manager
from app.services.proxy_service import ProxyService


async def test_route_budgets_share_transport_not_timeouts(monkeypatch):
    manager = HttpClientManager()
    transports = set()
    closed = []

    async def upstream(transport, request):
        transports.add(transport)
        return httpx.Response(200, json=request.extensions["timeout"])

    async def close(transport):
        closed.append(transport)

    monkeypatch.setenv("no_proxy", "*")
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", upstream)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "aclose", close)
    url = "http://127.0.0.1/fixture"
    try:
        budgets = [60 - i / 100003 for i in range(32)]
        clients = [await manager.get_client(timeout=t) for t in budgets]
        responses = await asyncio.gather(*(client.post(url) for client in clients))
        for response, budget in zip(responses, budgets):
            assert response.json() == dict(connect=15, write=15, read=budget, pool=budget)
        assert len(transports) == 1
        await clients[0].aclose()
        assert not closed

        for port in (8080, 8081):
            proxy = f"http://127.0.0.1:{port}"
            for timeout in (0.25, 120):
                client = await manager.get_client(proxy, timeout)
                async with client.stream("GET", url) as response:
                    await response.aread()
                    assert response.json()["read"] == timeout
        assert len(transports) == 3
    finally:
        await manager.close_all()
    assert set(closed) == transports and len(closed) == 3


async def test_proxy_probe_closes_each_fresh_client(monkeypatch):
    clients = []

    async def fresh(*, force_fresh, **kwargs):
        assert force_fresh
        client = httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(503)))
        clients.append(client)
        return client

    monkeypatch.setattr(ProxyService, "get_server_ip", AsyncMock(return_value="127.0.0.1"))
    monkeypatch.setattr(http_client_manager, "get_client", fresh)
    result = await ProxyService._execute_proxy_probe("http://127.0.0.1:8080", "127.0.0.1", 8080)
    assert not result.success and clients and all(client.is_closed for client in clients)
