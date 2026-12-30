"""Meta AI Web · GraphQL + Clippy WS (OmniRoute, see ../LICENSE.omniroute)."""
import asyncio
import base64
import json
import re
import secrets
import time
import uuid
from contextlib import AsyncExitStack, aclosing, nullcontext
from contextvars import Context
from urllib.parse import urlencode
from weakref import WeakValueDictionary

from pydantic import SecretStr

from app.core.errors import ErrorCategory, RouterException
from app.core.http_client import http_client_manager
from modules import _muse_web as web
from app.modules.responses import invalid
from modules._omniroute import catalog, check_status, varint
from modules.chatgpt_web.handler import playwright_proxy

MODELS = catalog(__file__)
SITE = "https://www.meta.ai/"
UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36"
TOKEN = r'accessToken[\\"]+:\s*[\\"]+(ecto1:[A-Za-z0-9_-]+)[\\"]'


def _conversation():
    value = ((time.time_ns() // 1_000_000) << 64) | secrets.randbits(64)
    result = ""
    while value:
        value, digit = divmod(value, 62)
        result = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"[digit] + result
    return "c." + result.rjust(19, "0")


def _field(number, value):
    if isinstance(value, int):
        return varint(number << 3) + varint(value)
    if isinstance(value, str):
        value = value.encode()
    return varint(number << 3 | 2) + varint(len(value)) + value


def _frames(prompt, conversation, req):
    # Static HOME protobuf fields from OmniRoute ws-templates.ts; IDs and timestamps are per request.
    message = str(uuid.uuid4())
    ms = time.time_ns() // 1_000_000
    unique = ms * 10000 + secrets.randbelow(10000)
    proto = (
        _field(1,
            _field(1,
                base64.b64decode(
                    'CiBLQURBQlJBX19IT01FX19VTklGSUVEX0lOUFVUX0JBUhIQMTUyMjc2Mzg1NTQ3MjU0MyInNWE1Yi04ZDRlLWYw'
                    'NTQtOTllZi1iMmRlLWRiMDItMGQwNS01MmM3'
                )
                + _field(5, _field(5, _field(1, conversation)))
                + base64.b64decode(
                    'MAU6C0hVTUFOX0FHRU5UQiIKDzg2NzA1MTMxNDc2NzY5NhIPODY3MDUxMzE0NzY3Njk2UgVFQ1RPMVoRQWJyYSBX'
                    'ZWIgTWFpbiBLZXliGBoSCOkHEg1tb2RlX3RoaW5raW5nIgIIAWoHV2luZG93c3IKdXNlcl9pbnB1dHpvTW96aWxs'
                    'YS81LjAgKFdpbmRvd3MgTlQgMTAuMDsgV2luNjQ7IHg2NCkgQXBwbGVXZWJLaXQvNTM3LjM2IChLSFRNTCwgbGlr'
                    'ZSBHZWNrbykgQ2hyb21lLzE1Mi4wLjAuMCBTYWZhcmkvNTM3LjM2ggELZGVza3RvcF93ZWKaAUcKQDNlNjRlN2Iw'
                    'YzI4MmZiNTY3NzI0ODIxNTljZjAzMTcxNjkxYWQxYjM0ODBkNjk5M2E4NDJiMDQwMjIxZTM4YzEVAACAPw=='
                )
            )
            + b'\x12\x14\x08\xf4\x93\xaa\xdc\xd1\xfa\x86\x02\x10\xf4\x93\xaa\xdc\xd1\xfa\x86\x02\x18\x02\x1a\x02 \x01"\x00'
            + _field(5,
                _field(1, ms + 1)
                + _field(3, ms)
            )
            + _field(6, req)
            + b':\x04`\x01h\x01J\x07\x12\x05zh-CN'
            + _field(10,
                base64.b64decode(
                    'CiRlNzhlYWFmNS1lNjcwLTQyNzMtYTU2OS1mODAxOTI0NzgxM2EaJGNmNDg3ZDI2LTkwMGEtNDdmNi04OGMxLWIy'
                    'Y2QwYTA2Mzg1ZA=='
                )
                + _field(4, conversation)
            )
            + base64.b64decode(
                'egwiCkFzaWEvVG9reW+CAQOwAQGSAQwKBnN0b2NrcxICCAGSAQ0KB3dlYXRoZXISAggBkgEkCh5tZXRhX2tub3ds'
                'ZWRnZV9zZWFyY2hfY2Fyb3VzZWwSAggBkgEiChxtZXRhX2NhdGFsb2dfc2VhcmNoX2Nhcm91c2VsEgIIAZIBEwoN'
                'bWVkaWFfZ2FsbGVyeRICCAGiAQED0AEA'
            )
        )
        + _field(2,
            _field(1,
                _field(1, message)
                + _field(2,
                    _field(1, conversation)
                    + _field(2, ms)
                    + _field(3, unique)
                )
                + b'(\x01'
            )
            + _field(2, prompt)
            + b'"\x03\n\x010'
        )
    )
    intro = json.dumps({"x-dgw-app-x-ecto-conversation-id": conversation,
                        "x-dgw-app-client-payload-type": "PROTO_INSIDE_JSON"}).encode()
    content = b"\x00\x80" + json.dumps({"req-id": req, "payload": base64.b64encode(proto).decode()}).encode()
    if len(content) > 0xFFFFFF:
        invalid("Muse Spark: сообщение слишком большое")
    return (b"\x0f\x00\x00" + len(intro).to_bytes(3, "little") + intro,
            b"\x0d\x00\x00" + len(content).to_bytes(3, "little") + content)


async def _browser_token(cookies, proxy):
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(proxy=playwright_proxy(proxy))
        try:
            page = await browser.new_page(user_agent=UA)
            await page.context.add_cookies([dict(name=k, value=v, domain=".meta.ai", path="/", secure=True)
                                            for k, v in cookies.items()])
            await page.goto(SITE, wait_until="commit", timeout=30000)
            if page.url.startswith(SITE):
                match = await page.wait_for_function(
                    "pattern => location.origin === 'https://www.meta.ai' && "
                    "document.documentElement?.outerHTML.match(new RegExp(pattern))?.[1]",
                    arg=TOKEN, polling=100, timeout=30000,
                )
                if page.url.startswith(SITE):
                    cookies.update({c["name"]: c["value"] for c in await page.context.cookies(SITE)
                                    if c["name"] == "ecto_1_sess"})
                    return await match.json_value()
        finally:
            await browser.close()
    raise RouterException("Muse Spark Web: обновите cookie meta.ai", ErrorCategory.AUTH_ERROR)


async def _prepare(ctx, model=None, conversation=None, token=None):
    cookies = web.cookies(ctx, "ecto_1_sess")
    initial = cookies.copy()
    headers = {"User-Agent": UA, "Origin": "https://meta.ai"}
    token = ctx.credentials.get("authorization") or token
    client = nullcontext()
    if not token or not model or conversation:
        client = await http_client_manager.get_client(ctx.proxy_url, ctx.timeout)
    async with client:
        async def graphql(doc, variables):
            headers["Cookie"] = web.header(cookies)
            res = await client.post(SITE + "api/graphql", headers=headers, follow_redirects=False,
                                    json={"doc_id": doc, "variables": variables})
            check_status(res, "Meta AI")
            if res.text.lstrip().startswith("{"):
                payload = res.json()
                if payload.get("errors") or not payload.get("data"):
                    raise RouterException("Meta AI: GraphQL отклонил запрос", ErrorCategory.UPSTREAM_5XX)
            elif "multipart/mixed" not in res.headers.get("content-type", ""):
                raise RouterException("Meta AI: обновите cookie", ErrorCategory.AUTH_ERROR)
            if res.cookies.get("ecto_1_sess"):
                cookies["ecto_1_sess"] = res.cookies["ecto_1_sess"]
        if not token or not model:
            await graphql("954e9b193487fa4af750af87906e4313", {})
        if not token:
            token = await _browser_token(cookies, ctx.proxy_url)
        if not isinstance(token, str) or not re.fullmatch(r"ecto1:[A-Za-z0-9_-]+", token):
            raise RouterException("Meta AI: неверный токен WebSocket", ErrorCategory.AUTH_ERROR)
        if conversation:
            await graphql("e7f802582dbfed8e181b012e010993eb", {"conversationId": conversation})
            mode = "think_fast" if model == "muse-spark" else "think_hard"
            await graphql("c32bbe999c48e64e855dc63177d5153f", {"input": {"conversationId": conversation, "mode": mode}})
    headers["Cookie"] = web.header(cookies)
    await web.rotate(ctx, initial, {"ecto_1_sess": cookies["ecto_1_sess"]})
    return headers, token


def _events(data):
    # Clippy may concatenate binary framing and several JSON objects in one WS message.
    text = data.decode("utf-8", "replace")
    decoder = json.JSONDecoder()
    pos = 0
    while (start := text.find("{", pos)) != -1:
        try:
            event, pos = decoder.raw_decode(text, start)
        except ValueError:
            pos = start + 1
            continue
        yield event


def _section_text(section):
    primitive = section.get("view_model", {}).get("primitive", {})
    if blocks := primitive.get("code_blocks"):
        # Clippy splits fenced code into syntax tokens, including whitespace.
        code = "".join(block["content"] for block in blocks)
        return f"```{primitive.get('language') or ''}\n{code}\n```" if code else ""
    return primitive.get("text") or ""


async def _answer(socket, timeout):
    text = ""
    while True:
        async with asyncio.timeout(timeout):
            packet = await anext(socket, None)
        if packet is None:
            # A clean WS close after a partial snapshot is not a completed answer.
            raise ValueError("Incomplete Meta AI stream")
        for event in _events(packet):
            if event.get("error") or event.get("errors") or event.get("type") == "error":
                raise ValueError("Meta AI error")
            if event.get("type") == "patch":
                for op in event.get("operations", []):
                    if op.get("path") == "/sections/0/view_model/primitive/text":
                        if op.get("op") == "delta":
                            text += op["value"]
                        elif op.get("op") == "replace":
                            text = op["value"]
            else:
                sections = (event.get("response") or event).get("sections") or []
                snapshot = "".join(_section_text(s) for s in sections)
                if event.get("type") == "final" or ("type" not in event and sections):
                    if not snapshot:
                        raise ValueError("Empty Meta AI response")
                    yield snapshot
                    return
                if event.get("type") == "full" and snapshot:
                    text = snapshot
        if text:
            yield text


class MuseSparkWeb(web.WebChat):
    models = MODELS
    provider = "muse-spark-web"

    def __init__(self):
        super().__init__()
        self._tokens = {}
        self._locks = WeakValueDictionary()

    def _discard(self, key):
        if cached := self._tokens.pop(key, None):
            cached[1].cancel()

    async def close_profile(self, credential_id):
        await super().close_profile(credential_id)
        for key in list(self._tokens):
            if key[0] == credential_id:
                self._discard(key)

    async def close(self):
        await super().close()
        for key in list(self._tokens):
            self._discard(key)

    async def validate_credentials(self, ctx):
        try:
            async with asyncio.timeout(ctx.timeout):
                await _prepare(ctx)
            return True, "OK", len(MODELS)
        except RouterException as exc:
            return False, exc.message, 0
        except Exception:
            return False, "Проверьте сессию Meta AI, прокси и Playwright Chromium", 0

    def stream_chat(self, request, ctx):
        return self._stream(request, ctx)

    async def _connect(self, stack, ctx, request, turn, conversation, req):
        from curl_cffi import CurlECode, CurlError
        from curl_cffi.requests import AsyncSession

        key = None
        if (not ctx.credentials.get("authorization") and ctx.extra_config.get("credential_id")
                and ctx.extra_config.get("muse_scope")):
            key = self._key(ctx, request, turn.model, None)
        loop = asyncio.get_running_loop()
        generation = self._generation
        session = await stack.enter_async_context(AsyncSession())

        async def upgrade(headers, token):
            params = {"x-dgw-appid": "1522763855472543", "x-dgw-appversion": "1.0.0", "x-dgw-authtype": "15:0",
                      "x-dgw-version": "5", "x-dgw-uuid": "0", "x-dgw-tier": "prod", "Authorization": token,
                      "x-dgw-app-origin": "meta.ai", "x-dgw-app-clippy-request-id": req, "x-dgw-app-clippy-async": "true"}
            url = "wss://gateway.meta.ai/ws/clippy?" + urlencode(params)
            return await stack.enter_async_context(session.ws_connect(
                url, headers=headers, proxy=ctx.proxy_url or "", allow_redirects=False, timeout=ctx.timeout,
            ))

        # Only hold the per-scope lock through the handshake, not the answer.
        lock = self._locks.setdefault(key, asyncio.Lock()) if key else nullcontext()
        async with lock:
            cached = self._tokens.get(key)
            if cached and cached[1].when() > loop.time():
                headers, token = await _prepare(ctx, turn.model, conversation, cached[0].get_secret_value())
                if (self._tokens.get(key) is cached and cached[1].when() > loop.time()
                        and key == self._key(ctx, request, turn.model, None)):
                    try:
                        return await upgrade(headers, token)
                    except CurlError as exc:
                        # Never retry a send, only an explicitly rejected WS upgrade.
                        if exc.code != CurlECode.HTTP_RETURNED_ERROR or not re.search(r"upgrade: (401|403)\b", str(exc)):
                            raise
                conversation = None  # The thread and mode have already been prepared.
            if cached and self._tokens.get(key) is cached:
                self._discard(key)
            headers, token = await _prepare(ctx, turn.model, conversation)
            socket = await upgrade(headers, token)
            if key and generation == self._generation:
                key = self._key(ctx, request, turn.model, None)  # after cookie rotation
                self._discard(key)
                if len(self._tokens) >= 64:
                    self._discard(next(iter(self._tokens)))
                # ponytail: opaque tokens, cap reuse at two minutes until Meta exposes expiry.
                timer = loop.call_later(120, self._tokens.pop, key, None, context=Context())
                self._tokens[key] = SecretStr(token), timer
            return socket

    async def snapshots(self, request, ctx, turn):
        req = str(uuid.uuid4())
        conversation = None
        if turn.thread:
            prompt = turn.followup or request.messages[-1].content
        else:
            turn.thread = conversation = _conversation()
            prompt = turn.prompt
        frames = _frames(prompt, turn.thread, req)
        try:
            async with AsyncExitStack() as stack:
                async with asyncio.timeout(ctx.timeout):
                    socket = await self._connect(stack, ctx, request, turn, conversation, req)
                object.__setattr__(request, "_upstream_submission_started", True)
                for frame in frames:
                    await socket.send_bytes(frame)
                async with aclosing(_answer(socket, ctx.timeout)) as source:
                    async for text in source:
                        yield text
        except RouterException:
            raise
        except ImportError:
            raise RouterException("Muse Spark Web: нужны curl-cffi и Playwright Chromium", ErrorCategory.INVALID_REQUEST) from None
        except TimeoutError:
            raise RouterException("Meta AI: тайм-аут", ErrorCategory.TIMEOUT, replay_safe=False) from None
        except Exception:
            # Never propagate the WS URL: its query contains the session token.
            raise RouterException("Meta AI: ошибка GraphQL или WebSocket", ErrorCategory.UPSTREAM_5XX, replay_safe=False) from None
