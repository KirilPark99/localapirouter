import asyncio
from urllib.parse import unquote, urlparse

import httpx
from httpx._utils import get_environment_proxies
from httpx_socks import AsyncProxyTransport, ProxyType


class _SharedTransport(httpx.AsyncBaseTransport):
    """Borrowers may close their client; only the manager closes the pool."""

    def __init__(self, pool: httpx.AsyncBaseTransport):
        self.pool = pool

    async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
        return await self.pool.handle_async_request(request)


class HttpClientManager:
    """Share connections by proxy, not by the remaining route deadline."""

    def __init__(self):
        self._transports: dict[str | None, _SharedTransport] = {}

    @staticmethod
    def _create_transport(proxy_url: str | None, limits: httpx.Limits) -> httpx.AsyncBaseTransport:
        if proxy_url:
            parsed = urlparse(proxy_url)
            if parsed.scheme in ("socks5", "socks5h", "socks4", "socks4a"):
                return AsyncProxyTransport(
                    proxy_type=ProxyType.SOCKS5 if parsed.scheme.startswith("socks5") else ProxyType.SOCKS4,
                    proxy_host=parsed.hostname or "",
                    proxy_port=parsed.port or 1080,
                    username=unquote(parsed.username) if parsed.username else None,
                    password=unquote(parsed.password) if parsed.password else None,
                    rdns=True,
                    limits=limits,
                )
        # Preserve TLS-to-proxy and percent-encoded credentials.
        return httpx.AsyncHTTPTransport(proxy=proxy_url, limits=limits)

    def _transport(self, proxy_url: str | None, fresh: bool) -> httpx.AsyncBaseTransport:
        if not fresh and proxy_url in self._transports:
            return self._transports[proxy_url]
        # ponytail: skip keep-alive beyond 16 proxies; use idle-only LRU if rotation is frequent.
        proxy_count = len(self._transports) - int(None in self._transports)
        if fresh or (proxy_url is not None and proxy_count >= 16):
            return self._create_transport(proxy_url, httpx.Limits(max_connections=100, max_keepalive_connections=0))
        limits = httpx.Limits(max_connections=100, max_keepalive_connections=20)
        transport = _SharedTransport(self._create_transport(proxy_url, limits))
        self._transports[proxy_url] = transport
        return transport

    async def get_client(
        self,
        proxy_url: str | None = None,
        timeout: float = 60.0,
        force_fresh: bool = False,
    ) -> httpx.AsyncClient:
        # Passing a transport disables HTTPX's automatic HTTP(S)_PROXY / NO_PROXY mounts.
        mounts = {} if proxy_url else {
            pattern: self._transport(url, force_fresh) if url else None
            for pattern, url in get_environment_proxies().items()
        }
        async def _on_request(request):
            from app.services.log_service import LogService
            LogService.observe_http_request()

        async def _on_response(response):
            from app.services.log_service import LogService
            LogService.observe_http_response(response)

        return httpx.AsyncClient(
            transport=self._transport(proxy_url.strip() if proxy_url else None, force_fresh),
            mounts=mounts,
            timeout=httpx.Timeout(timeout, connect=15.0, write=15.0),
            follow_redirects=True,
            event_hooks={"request": [_on_request], "response": [_on_response]},
        )

    async def close_client(self, proxy_url: str | None = None, timeout: float = 60.0) -> None:
        """Close the entire exit pool; timeout is retained for caller compatibility."""
        transport = self._transports.pop(proxy_url.strip() if proxy_url else None, None)
        if transport is not None:
            await transport.pool.aclose()

    async def close_all(self) -> None:
        transports, self._transports = self._transports, {}
        await asyncio.gather(*(transport.pool.aclose() for transport in transports.values()))


http_client_manager = HttpClientManager()
