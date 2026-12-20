"""Owned, proxy-bound browser login; authentication material stays in the backend."""
import asyncio
from contextlib import suppress
import json
import os
import re
import secrets

from urllib.parse import urlsplit

from fastapi import HTTPException
from sqlalchemy import select
from app.models.entities import Provider, Proxy
from app.modules.loader import ModuleLoader
from app.services import module_oauth
from app.services.proxy_service import ProxyService
from app.security.credential_masker import redact_credentials
from modules.chatgpt_web.handler import _playwright, playwright_proxy, first_party, read_storage_state

MODULES = ('agy_cli', 'codex_cli', 'chatgpt_web')
CHATGPT_URL = 'https://chatgpt.com/'
AUTH_ROOTS = ('google.com', 'openai.com', 'chatgpt.com', 'microsoftonline.com', 'live.com', 'apple.com')
ELEMENT_INFO = """el => ({tag:el.tagName.toLowerCase(), type:el.getAttribute('type')||'',
 label:(el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.textContent||el.getAttribute('name')||el.tagName).trim().slice(0,160),
 requires_user:el.matches('input') && (el.type==='password'||el.autocomplete==='one-time-code'||
 /password|passwd|otp|captcha|verification|code|pin/i.test([el.name,el.id,el.autocomplete].join(' '))),
 fillable:el.matches('input') && (el.type==='email'||el.autocomplete==='username')})"""
SESSION_CHECK = """async () => {
 if(location.origin!=='https://chatgpt.com') return false;
 const r=await fetch('/api/auth/session',{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!r.ok || !r.headers.get('content-type')?.includes('application/json')) return false;
 const s=await r.json();
 return !!(s && s.user && typeof s.user==='object' && !Array.isArray(s.user) && Object.keys(s.user).length &&
 !s.error && (s.expires==null || typeof s.expires==='string' && Date.parse(s.expires)>Date.now()));
}"""


def _allowed(url):
    parsed = urlsplit(url)
    return parsed.scheme == 'https' and not parsed.username and not parsed.password and parsed.port in (None, 443) and any(
        parsed.hostname == root or (parsed.hostname or '').endswith('.' + root) for root in AUTH_ROOTS)


async def _proxy(db, proxy_id):
    proxy = await db.get(Proxy, proxy_id, populate_existing=True)
    if not proxy or not proxy.enabled:
        raise HTTPException(409, 'Selected login proxy is missing or disabled')
    # Reuse address validation without a network/geolocation probe.
    urls = await ProxyService.resolve_proxy_pool(db, [proxy_id])
    try:
        playwright_proxy(urls[0])
    except Exception:
        raise HTTPException(422, 'Browser requires HTTP(S) or unauthenticated SOCKS5 proxy') from None
    return urls[0]


class BrowserLogin:
    def __init__(self, sid, session, name):
        self.sid, self.session, self.name = sid, session, name
        self.manager = self.browser = self.context = self.page = None
        self.elements, self.snapshot_id, self.location = [], None, None
        self.lock, self.closed = asyncio.Lock(), False

    async def open(self):
        self.manager = await _playwright().start()
        launch = dict(headless=False, proxy=playwright_proxy(self.session.proxy_url), args=[
            '--proxy-bypass-list=<-loopback>', '--disable-quic',
            '--force-webrtc-ip-handling-policy=disable_non_proxied_udp'])
        executable = os.environ.get('MYAIROUTER_LOGIN_BROWSER_EXECUTABLE')
        if executable:
            launch['executable_path'] = executable
        self.browser = await self.manager.chromium.launch(**launch)
        self.context = await self.browser.new_context(accept_downloads=False, service_workers='block')
        await self.context.route('**/*', self.route)
        self.page = await self.context.new_page()
        await self.page.goto(self.session.auth_url, wait_until='domcontentloaded', timeout=30000)

    async def route(self, route):
        request = route.request
        url, expected = urlsplit(request.url), urlsplit(self.session.redirect_uri)
        if expected.scheme and (url.scheme, url.netloc, url.path) == (expected.scheme, expected.netloc, expected.path):
            try:
                await module_oauth.exchange(self.session, request.url)
                await route.fulfill(status=200, content_type='text/html', body='<p>Return to MyAIrouter.</p>')
            except HTTPException:
                await route.fulfill(status=400, body='OAuth callback rejected')
            return
        # Only this owned browser handles the loopback callback. Never proxy it to another machine.
        if url.scheme != 'https' or (request.is_navigation_request() and not _allowed(request.url)):
            await route.abort()
        else:
            await route.continue_()

    async def ensure_proxy(self, db):
        if await _proxy(db, self.session.proxy_id) != self.session.proxy_url:
            raise HTTPException(409, 'Login proxy changed; cancel this session and start again')

    async def authorize_web(self):
        if self.session.module_id != 'chatgpt_web' or not self.page or self.page.is_closed():
            return
        if urlsplit(self.page.url).netloc != 'chatgpt.com':
            return
        if await self.page.evaluate(SESSION_CHECK) is True:
            state = await self.context.storage_state()
            state = {'cookies': [c for c in state['cookies'] if first_party(c.get('domain'))],
                     'origins': [o for o in state['origins'] if urlsplit(o.get('origin', '')).scheme == 'https' and first_party(urlsplit(o.get('origin', '')).hostname)]}
            if len(json.dumps(state).encode()) > 2 * 1024 * 1024:
                raise HTTPException(422, 'Browser login state is too large')
            state = read_storage_state({'storage_state': state})
            self.session.tokens = {'storage_state': json.dumps(state), 'cookie': ''}
            self.session.status = 'authorized'
        else:
            self.session.tokens.clear()
            self.session.status = 'pending'

    async def snapshot(self, db):
        await self.ensure_proxy(db)
        if self.closed or not self.page or self.page.is_closed():
            raise HTTPException(409, 'Login browser is closed; cancel and start again')
        await self.authorize_web()
        for handle, _ in self.elements:
            with suppress(Exception):
                await handle.dispose()
        self.elements = []
        self.snapshot_id = secrets.token_urlsafe(16)
        self.location = self.page.url
        origin = urlsplit(self.location)
        public = {'session_id': self.sid, 'module_id': self.session.module_id, 'proxy_id': self.session.proxy_id,
                  'name': self.name, 'status': self.session.status, 'expires_in': self.session.public()['expires_in'],
                  'origin': f'{origin.scheme}://{origin.netloc}' if _allowed(self.location) else None,
                  'snapshot_id': self.snapshot_id, 'needs_user': False, 'elements': []}
        if self.session.status != 'pending':
            return public
        handles = await self.page.query_selector_all('button,a,input,select,[role="button"],[role="link"]')
        for handle in handles:
            if len(self.elements) >= 100:
                await handle.dispose()
                continue
            if not await handle.is_visible():
                await handle.dispose()
                continue
            info = await handle.evaluate(ELEMENT_INFO)
            index = len(self.elements)
            self.elements.append((handle, info))
            public['elements'].append({'id': index, **{k: info[k] for k in ('tag', 'type', 'requires_user')},
                                       'label': redact_credentials(info['label'])[0]})
            public['needs_user'] |= info['requires_user']
        public['needs_user'] |= bool(await self.page.query_selector('iframe[title*="challenge" i],iframe[title*="captcha" i]'))
        return public

    async def action(self, db, snapshot_id, element_id, action, email):
        await self.ensure_proxy(db)
        if (self.closed or not self.page or self.page.is_closed() or snapshot_id != self.snapshot_id or
                self.page.url != self.location or self.session.status != 'pending' or
                not 0 <= element_id < len(self.elements)):
            raise HTTPException(409, 'Stale login snapshot; read the browser state again')
        handle, original = self.elements[element_id]
        if not await handle.is_visible() or not await handle.is_enabled() or await handle.evaluate(ELEMENT_INFO) != original:
            raise HTTPException(409, 'Login element changed; read the browser state again')
        if original['requires_user']:
            raise HTTPException(409, 'Passwords, verification codes and CAPTCHA require user input in the login browser')
        if action == 'fill_email':
            if not original['fillable'] or not email or not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
                raise HTTPException(422, 'Only a valid email can be filled; secrets must be entered outside MCP')
        elif action != 'click' or email is not None:
            raise HTTPException(422, 'Unsupported login action')
        self.snapshot_id = None
        if action == 'click':
            await handle.click(timeout=5000)
        else:
            await handle.fill(email, timeout=5000)
        return await self.snapshot(db)

    async def close(self):
        if self.closed:
            return
        self.closed = True
        self.elements, self.snapshot_id = [], None
        for resource, method in ((self.context, 'close'), (self.browser, 'close'), (self.manager, 'stop')):
            if resource is not None:
                with suppress(Exception, asyncio.CancelledError):
                    await asyncio.wait_for(getattr(resource, method)(), 5)


async def start(db, module_id, owner, name, proxy_id):
    loaded = ModuleLoader.get_module(module_id)
    if module_id not in MODULES or not loaded or loaded.status != 'ready':
        raise HTTPException(404, 'Login module is unavailable')
    provider = await db.scalar(select(Provider).where(Provider.slug == 'module_' + module_id))
    if not provider or not provider.enabled:
        raise HTTPException(409, 'Enable and load this module before starting login')
    proxy_url = await _proxy(db, proxy_id)
    async with module_oauth.start_lock:
        # ponytail: four owned headed browsers in one API worker; shared coordination for multi-worker use.
        if sum(s.browser is not None for s in module_oauth.sessions.values()) >= 4:
            raise HTTPException(429, 'Too many open login browsers; save or cancel one first')
        if module_id == 'chatgpt_web':
            if len(module_oauth.sessions) >= 32:
                raise HTTPException(429, 'Too many pending login sessions')
            sid = secrets.token_urlsafe(32)
            session = module_oauth.OAuthSession(module_id, owner, proxy_id, proxy_url, auth_url=CHATGPT_URL)
            module_oauth.sessions[sid] = session
            async def expire():
                await asyncio.sleep(module_oauth.TTL)
                await module_oauth.cancel(sid)
            session.expiry_task = asyncio.create_task(expire())
        else:
            result = await module_oauth._start(module_id, owner, proxy_id, proxy_url, replace_existing=False)
            sid = result['session_id']
            session = module_oauth.get_session(sid, module_id, owner)
        browser = BrowserLogin(sid, session, name)
        session.browser = browser
        session.native_task = asyncio.create_task(browser.open())
        module_oauth._native_tasks.add(session.native_task)
        session.native_task.add_done_callback(module_oauth._native_tasks.discard)
    try:
        async with asyncio.timeout(35):
            await session.native_task
        async with browser.lock:
            return await browser.snapshot(db)
    except BaseException as exc:
        await module_oauth.cancel(sid)
        if isinstance(exc, (asyncio.CancelledError, HTTPException)):
            raise
        raise HTTPException(503, 'Login browser could not start; check Playwright, display and selected proxy. Direct fallback is disabled.') from None


def get(sid, module_id, owner):
    session = module_oauth.get_session(sid, module_id, owner)
    if not isinstance(session.browser, BrowserLogin):
        raise HTTPException(404, 'Agent login session not found')
    return session.browser


async def state(db, sid, module_id, owner, action=None):
    browser = get(sid, module_id, owner)
    try:
        async with browser.lock:
            if action is not None:
                return await browser.action(db, **action)
            return await browser.snapshot(db)
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(502, 'Login browser action failed; refresh its state or cancel the session') from None


async def save(db, sid, module_id, owner):
    from app.api.admin.modules import BrowserOAuthSave, save_browser_oauth
    browser = get(sid, module_id, owner)
    async with browser.lock:
        session = module_oauth.get_session(sid, module_id, owner)
        result = await save_browser_oauth(module_id, sid, BrowserOAuthSave(name=browser.name, proxy_id=session.proxy_id), db, owner)
        if session.cleanup_task:
            await asyncio.shield(session.cleanup_task)
        return result
