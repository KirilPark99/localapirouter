"""Agent login checks: synthetic accounts and isolated fixtures, never host auth files."""
import asyncio
import hashlib
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import parse_qs, urlencode, urlsplit
import uuid

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy import select, func, delete
from app.api.admin.modules import router
from app.api.deps import get_current_admin
from app.core.database import AsyncSessionLocal, engine
from app.core.crypto import decrypt_secret, encrypt_secret
from app.models.entities import Provider, ProviderCredential, Proxy
from app.modules.base import ModuleManifest
from app.modules.loader import LoadedModule, ModuleLoader
from app.services import module_oauth, profile_login


class Element:
    def __init__(self, kind='button', secret=False):
        self.info = dict(tag='input' if kind != 'button' else 'button', type=kind, label='Safe fixture',
                         requires_user=secret, fillable=kind == 'email')
        self.values = []
    async def is_visible(self): return True
    async def is_enabled(self): return True
    async def evaluate(self, _): return dict(self.info)
    async def click(self, **_): self.values.append('click')
    async def fill(self, value, **_): self.values.append(value)
    async def dispose(self): pass


class Browser:
    def __init__(self):
        self.chromium = self
        self.closed = False
        self.url = 'about:blank'
        self.elements = [Element(), Element('email'), Element('password', True), Element('text', True)]
        self.authenticated = False
    async def start(self): return self
    async def launch(self, **kw): self.launch_args = kw; return self
    async def new_context(self, **kw): self.context_args = kw; return self
    async def route(self, _, callback): self.route_handler = callback
    async def new_page(self): return self
    async def goto(self, url, **_): self.url = url
    def is_closed(self): return self.closed
    async def query_selector_all(self, _): return self.elements
    async def query_selector(self, _): return None
    async def evaluate(self, _): return self.authenticated
    async def storage_state(self):
        return {'cookies': [dict(name='__Secure-next-auth.session-token', value='synthetic-cookie-never-expose', domain='.chatgpt.com',
                                 path='/', expires=-1, httpOnly=True, secure=True, sameSite='Lax'),
                            dict(name='google-cookie', value='synthetic-google-secret', domain='.google.com',
                                 path='/', expires=-1, httpOnly=True, secure=True, sameSite='Lax')], 'origins': []}
    async def close(self): self.closed = True
    async def stop(self): self.closed = True


@pytest.fixture
async def login(monkeypatch):
    from conftest import TEST_DB_PATH
    assert Path(engine.url.database).resolve() == Path(TEST_DB_PATH).resolve()
    assert Path(AsyncSessionLocal.kw['bind'].url.database).resolve() == Path(TEST_DB_PATH).resolve()
    monkeypatch.setenv('MYAIROUTER_ENABLE_PROFILE_LOGIN', '1')
    manifests = {mid: LoadedModule(manifest=ModuleManifest(id=mid, name=mid)) for mid in profile_login.MODULES}
    monkeypatch.setattr(ModuleLoader, '_modules', manifests)
    for mid in ('agy_cli', 'codex_cli'):
        monkeypatch.setitem(module_oauth.CONFIG, mid, {**module_oauth.CONFIG[mid], 'port': 0})
    browsers = []
    def fake_browser():
        result = Browser(); browsers.append(result); return result
    monkeypatch.setattr(profile_login, '_playwright', fake_browser)
    calls = []
    def token_endpoint(req):
        calls.append(req)
        assert req.method == 'POST' and str(req.url) in {module_oauth.CONFIG[m]['token'] for m in ('agy_cli','codex_cli')}
        return httpx.Response(200, json={'access_token': 'synthetic-access-never-expose', 'refresh_token': 'synthetic-refresh-never-expose'})
    token_client = httpx.AsyncClient(transport=httpx.MockTransport(token_endpoint))
    async def token_transport(**kw):
        assert kw['proxy_url'] == 'http://unit.invalid:3128'
        return token_client
    monkeypatch.setattr(module_oauth.http_client_manager, 'get_client', token_transport)
    created_providers = []
    async with AsyncSessionLocal() as db:
        original_profiles = set((await db.scalars(select(ProviderCredential.id))).all())
        for mid in profile_login.MODULES:
            existing = await db.scalar(select(Provider).where(Provider.slug == 'module_' + mid))
            if not existing:
                existing = Provider(name=mid, slug='module_' + mid, adapter_type='custom_module', base_url='module://' + mid)
                db.add(existing)
                await db.flush()
                created_providers.append(existing.id)
        proxy = Proxy(name='synthetic-login-' + uuid.uuid4().hex, scheme='http', host='unit.invalid', port=3128, enabled=True)
        db.add(proxy)
        await db.commit()
        proxy_id = proxy.id
    app = FastAPI(); app.include_router(router, prefix='/api/admin')
    app.dependency_overrides[get_current_admin] = lambda: 'synthetic-admin'
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://test') as client:
        try:
            yield SimpleNamespace(client=client, browsers=browsers, proxy_id=proxy_id, app=app, token_calls=calls)
        finally:
            await module_oauth.close_all()
            await token_client.aclose()
            assert Path(engine.url.database).resolve() == Path(TEST_DB_PATH).resolve()
            async with AsyncSessionLocal() as db:
                await db.execute(delete(ProviderCredential).where(ProviderCredential.id.not_in(original_profiles)))
                if created_providers:
                    await db.execute(delete(Provider).where(Provider.id.in_(created_providers)))
                await db.execute(delete(Proxy).where(Proxy.id == proxy_id))
                await db.commit()


@pytest.mark.asyncio
@pytest.mark.parametrize('mid', ['agy_cli', 'codex_cli', 'chatgpt_web'])
async def test_browser_login_creates_new_encrypted_profile_bound_to_proxy(login, mid):
    base = f'/api/admin/modules/{mid}/agent-login'
    async with AsyncSessionLocal() as db:
        before = await db.scalar(select(func.count(ProviderCredential.id)))
    response = await login.client.post(base + '/start', json={'name': 'Synthetic new profile', 'proxy_id': login.proxy_id})
    assert response.status_code == 200, response.text
    state = response.json(); sid = state['session_id']; url = base + '/' + sid
    assert state['proxy_id'] == login.proxy_id and state['needs_user'] is True
    assert not {'auth_url', 'tokens', 'storage_state', 'proxy_url', 'cookie'} & state.keys()
    browser = login.browsers[-1]
    assert browser.launch_args['proxy'] == {'server': 'http://unit.invalid:3128'}
    assert '--proxy-bypass-list=<-loopback>' in browser.launch_args['args']
    assert browser.context_args['service_workers'] == 'block' and 'storage_state' not in browser.context_args
    assert (await login.client.post(url + '/save', json={})).status_code == 409
    if mid == 'chatgpt_web':
        browser.authenticated = True
    else:
        session = module_oauth.sessions[sid]
        callback = session.redirect_uri + '?' + urlencode({'state': session.state, 'code': 'synthetic-code'})
        outcome = []
        route = SimpleNamespace(request=SimpleNamespace(url=callback), fulfill=lambda **kw: _collect(outcome, kw))
        await browser.route_handler(route)
        assert outcome[0]['status'] == 200
        assert len(login.token_calls) == 1
    assert (await login.client.get(url)).json()['status'] == 'authorized'
    saved = await login.client.post(url + '/save', json={})
    assert saved.status_code == 200, saved.text
    assert saved.json()['proxy_id'] == login.proxy_id and saved.json()['name'] == 'Synthetic new profile'
    assert browser.closed and sid not in module_oauth.sessions
    assert (await login.client.post(url + '/save', json={})).status_code == 404
    assert not any(s in saved.text for s in ('synthetic-access-never-expose','synthetic-cookie-never-expose'))
    async with AsyncSessionLocal() as db:
        cred = await db.get(ProviderCredential, saved.json()['id'])
        assert await db.scalar(select(func.count(ProviderCredential.id))) == before + 1
        fields = json.loads(decrypt_secret(cred.encrypted_api_key))
        assert fields['_login_proxy_pin'] == hashlib.sha256(b'http://unit.invalid:3128').hexdigest()
        assert not cred.metadata_json
        if mid == 'chatgpt_web':
            assert 'synthetic-cookie-never-expose' in fields['storage_state']
            assert 'synthetic-google-secret' not in fields['storage_state']
        else:
            assert fields['access_token'] == 'synthetic-access-never-expose'
            assert fields['auto_detect_local'] == 'false'


async def _collect(items, value): items.append(value)


@pytest.mark.asyncio
@pytest.mark.parametrize('mid', ['agy_cli', 'codex_cli', 'chatgpt_web'])
async def test_shared_oauth_save_cannot_bypass_agent_profile_rules(login, mid):
    base = f'/api/admin/modules/{mid}/agent-login'
    state = (await login.client.post(base+'/start', json={'name':'Original name','proxy_id':login.proxy_id})).json()
    sid = state['session_id']
    if mid == 'chatgpt_web':
        login.browsers[-1].authenticated = True
        assert (await login.client.get(base+'/'+sid)).json()['status']=='authorized'
    else:
        session = module_oauth.sessions[sid]
        await module_oauth.exchange(session, session.redirect_uri+'?'+urlencode({'state':session.state,'code':'synthetic-code'}))
    shared = f'/api/admin/modules/{mid}/oauth/{sid}/save'
    payload = {'name':'Original name','proxy_id':login.proxy_id}
    async with AsyncSessionLocal() as db:
        provider = await db.scalar(select(Provider).where(Provider.slug=='module_'+mid))
        existing_secret = encrypt_secret(json.dumps({'access_token':'synthetic-existing'}))
        existing = ProviderCredential(provider_id=provider.id,name='Existing unchanged',encrypted_api_key=existing_secret,
                                      key_fingerprint=uuid.uuid4().hex,masked_key='fixture')
        db.add(existing)
        await db.commit()
        existing_id = existing.id
    for extra in ({'profile_id':existing_id}, {'name':'Changed name'}, {'fields':{'auth_json':'injected'}}):
        rejected = await login.client.post(shared,json={**payload,**extra})
        assert rejected.status_code == 409, rejected.text
    saved = await login.client.post(shared,json=payload)
    assert saved.status_code == 200, saved.text
    assert saved.json()['id'] != existing_id
    async with AsyncSessionLocal() as db:
        existing = await db.get(ProviderCredential,existing_id)
        assert existing.name == 'Existing unchanged' and existing.encrypted_api_key == existing_secret
        cred = await db.get(ProviderCredential,saved.json()['id'])
        fields = json.loads(decrypt_secret(cred.encrypted_api_key))
        assert fields['_login_proxy_pin'] == hashlib.sha256(b'http://unit.invalid:3128').hexdigest()
    await module_oauth.close_all()
    assert login.browsers[-1].closed


@pytest.mark.asyncio
async def test_browser_actions_are_snapshot_bound_and_never_accept_secrets(login):
    base = '/api/admin/modules/codex_cli/agent-login'
    state = (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':login.proxy_id})).json()
    url = base + '/' + state['session_id']
    data = {'snapshot_id': state['snapshot_id'], 'element_id': 1, 'action': 'fill_email', 'email':'fixture@example.invalid'}
    assert (await login.client.post(url + '/action', json=data)).status_code == 200
    assert login.browsers[-1].elements[1].values == ['fixture@example.invalid']
    assert (await login.client.post(url + '/action', json=data)).status_code == 409
    state = (await login.client.get(url)).json()
    for index in (2,3):
        assert (await login.client.post(url + '/action', json={**data,'snapshot_id':state['snapshot_id'],'element_id':index})).status_code == 409
    assert (await login.client.post(url + '/action', json={**data,'snapshot_id':state['snapshot_id'],'email':'not-an-email'})).status_code == 422
    assert (await login.client.post(url + '/action', json={**data,'password':'must-not-be-accepted'})).status_code == 422
    login.browsers[-1].url = 'https://auth.openai.com/next-page'
    assert (await login.client.post(url + '/action', json={**data,'snapshot_id':state['snapshot_id']})).status_code == 409
    await login.client.delete(url)
    assert login.browsers[-1].closed


@pytest.mark.asyncio
@pytest.mark.parametrize('change', ['host','disabled','deleted'])
async def test_changed_proxy_blocks_save_and_no_direct_fallback(login, change):
    base = '/api/admin/modules/chatgpt_web/agent-login'
    state = (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':login.proxy_id})).json()
    login.browsers[-1].authenticated = True
    async with AsyncSessionLocal() as db:
        proxy = await db.get(Proxy, login.proxy_id)
        if change == 'host': proxy.host = 'changed.invalid'
        elif change == 'disabled': proxy.enabled = False
        else: await db.delete(proxy)
        await db.commit()
        count = await db.scalar(select(func.count(ProviderCredential.id)))
    url = base + '/' + state['session_id']
    assert (await login.client.post(url + '/save', json={})).status_code == 409
    async with AsyncSessionLocal() as db:
        assert await db.scalar(select(func.count(ProviderCredential.id))) == count
    await login.client.delete(url)


@pytest.mark.asyncio
async def test_auth_owner_feature_proxy_and_expiry_gates(login, monkeypatch):
    base = '/api/admin/modules/codex_cli/agent-login'
    monkeypatch.delenv('MYAIROUTER_ENABLE_PROFILE_LOGIN')
    assert (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':login.proxy_id})).status_code == 404
    monkeypatch.setenv('MYAIROUTER_ENABLE_PROFILE_LOGIN','1')
    for proxy in (None,0,-1):
        assert (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':proxy})).status_code == 422
    assert (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':9999999})).status_code == 409
    state = (await login.client.post(base + '/start', json={'name':'Fixture','proxy_id':login.proxy_id})).json()
    sid=state['session_id']; url=base+'/'+sid
    login.app.dependency_overrides[get_current_admin]=lambda:'other-admin'
    assert (await login.client.get(url)).status_code == 404
    login.app.dependency_overrides[get_current_admin]=lambda:'synthetic-admin'
    module_oauth.sessions[sid].expires_at=0
    assert (await login.client.get(url)).status_code == 410
    await module_oauth.close_all()
    assert login.browsers[-1].closed
    assert not login.token_calls


@pytest.mark.asyncio
async def test_pending_login_sessions_do_not_replace_each_other(login):
    base='/api/admin/modules/codex_cli/agent-login'
    ids=[]
    for i in range(2):
        result=await login.client.post(base+'/start',json={'name':f'Fixture {i}','proxy_id':login.proxy_id})
        assert result.status_code == 200
        ids.append(result.json()['session_id'])
    assert all(sid in module_oauth.sessions for sid in ids)
    await module_oauth.close_all()
    assert all(b.closed for b in login.browsers)


@pytest.mark.asyncio
async def test_cancelling_browser_startup_closes_owned_resources(login, monkeypatch):
    entered = asyncio.Event()
    async def blocked_launch(self, **kwargs):
        entered.set()
        await asyncio.Event().wait()
    monkeypatch.setattr(Browser, 'launch', blocked_launch)
    task = asyncio.create_task(login.client.post('/api/admin/modules/codex_cli/agent-login/start',
                                               json={'name':'Fixture','proxy_id':login.proxy_id}))
    await asyncio.wait_for(entered.wait(), 1)
    sid = next(sid for sid,s in module_oauth.sessions.items() if s.browser is not None)
    await asyncio.wait_for(module_oauth.cancel(sid), 2)
    with pytest.raises(asyncio.CancelledError):
        await task
    assert login.browsers[-1].closed and sid not in module_oauth.sessions


@pytest.mark.asyncio
async def test_proxy_listing_can_be_strictly_local_read_only(login, monkeypatch):
    from app.api.admin.proxies import router as proxies_router
    from app.services.proxy_service import ProxyService
    login.app.include_router(proxies_router, prefix='/api/admin')
    async def forbidden(*args, **kwargs):
        raise AssertionError('Read-only proxy listing must not contact geolocation services')
    monkeypatch.setattr(ProxyService, 'resolve_host_country', forbidden)
    response = await login.client.get('/api/admin/proxies', params={'resolve_country': False})
    assert response.status_code == 200
    async with AsyncSessionLocal() as db:
        assert (await db.get(Proxy, login.proxy_id)).country is None


@pytest.mark.asyncio
@pytest.mark.parametrize('mid', ['agy_cli', 'codex_cli', 'chatgpt_web'])
async def test_real_chromium_login_against_synthetic_provider_pages_only(login, monkeypatch, mid):
    import html
    from playwright.async_api import async_playwright
    original_route = profile_login.BrowserLogin.route
    calls = []
    class Manager:
        chromium = None
        async def start(self):
            self.native = await async_playwright().start()
            self.chromium = self
            return self
        async def launch(self, **kwargs):
            assert kwargs['proxy'] == {'server': 'http://127.0.0.1:1'}
            # Test only: no visible window, no account session, every provider request intercepted.
            return await self.native.chromium.launch(**{**kwargs, 'headless': True})
        async def stop(self):
            await self.native.stop()
    monkeypatch.setattr(profile_login, '_playwright', Manager)
    async with AsyncSessionLocal() as db:
        proxy = await db.get(Proxy, login.proxy_id)
        proxy.host, proxy.port = '127.0.0.1', 1
        await db.commit()
    async def fixture_route(self, route):
        url = urlsplit(route.request.url)
        expected = urlsplit(self.session.redirect_uri)
        if expected.scheme and (url.scheme,url.netloc,url.path) == (expected.scheme,expected.netloc,expected.path):
            return await original_route(self, route)
        if url.netloc == 'chatgpt.com' and url.path == '/api/auth/session':
            authenticated = await self.page.evaluate('() => window.fixtureAuthorized === true')
            await route.fulfill(json={'user': {'id': 'synthetic-user'} if authenticated else None, 'expires': '2099-01-01T00:00:00Z'})
        elif route.request.url == self.session.auth_url:
            if mid == 'chatgpt_web':
                button = '<button onclick="window.fixtureAuthorized=true;document.cookie=\'__Secure-next-auth.session-token=synthetic-chromium-cookie;Secure;Path=/\'">Continue</button>'
            else:
                button = ('<form method="get" action="'+html.escape(self.session.redirect_uri,quote=True)+'">'
                          '<input type="hidden" name="state" value="'+html.escape(self.session.state,quote=True)+'">'
                          '<input type="hidden" name="code" value="synthetic-code"><button>Continue</button></form>')
            await route.fulfill(content_type='text/html', body='<input type="email"><input type="password" value="fixture-password-not-exposed">'+button)
        else:
            # No real provider/CDN request can escape this fixture, including unexpected resources.
            await route.abort()
    monkeypatch.setattr(profile_login.BrowserLogin, 'route', fixture_route)
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda req: httpx.Response(200,json={
            'access_token':'synthetic-chromium-access','refresh_token':'synthetic-chromium-refresh'}))) as token_client:
        async def token_transport(**kwargs):
            assert kwargs['proxy_url'] == 'http://127.0.0.1:1'
            calls.append(kwargs['proxy_url'])
            return token_client
        monkeypatch.setattr(module_oauth.http_client_manager, 'get_client', token_transport)
        base=f'/api/admin/modules/{mid}/agent-login'
        response=await login.client.post(base+'/start',json={'name':'Real Chromium synthetic profile','proxy_id':login.proxy_id})
        assert response.status_code == 200, response.text
        state=response.json();sid=state['session_id'];url=base+'/'+sid
        browser=profile_login.get(sid,mid,'synthetic-admin')
        assert 'fixture-password-not-exposed' not in response.text
        password_id=next(e['id'] for e in state['elements'] if e['requires_user'])
        refused=await login.client.post(url+'/action',json={'snapshot_id':state['snapshot_id'],'element_id':password_id,'action':'click'})
        assert refused.status_code == 409
        button_id=next(e['id'] for e in state['elements'] if e['tag']=='button')
        result=await login.client.post(url+'/action',json={'snapshot_id':state['snapshot_id'],'element_id':button_id,'action':'click'})
        assert result.status_code == 200, result.text
        assert result.json()['status']=='authorized', result.text
        assert not any(s in result.text for s in ('synthetic-code','synthetic-chromium-access','synthetic-chromium-cookie'))
        saved=await login.client.post(url+'/save',json={})
        assert saved.status_code == 200, saved.text
        assert browser.closed and browser.page.is_closed()
        assert len(calls) == (0 if mid=='chatgpt_web' else 1)


@pytest.mark.asyncio
@pytest.mark.parametrize('mid', ['agy_cli', 'codex_cli', 'chatgpt_web'])
async def test_mcp_to_authenticated_admin_api_and_encrypted_profile(login, monkeypatch, mid):
    pytest.importorskip('mcp')
    from mcp.shared.memory import create_connected_server_and_client_session
    from app.mcp_server import create_server
    from app.core.config import settings
    from app.services.auth_service import AuthService
    login.app.dependency_overrides.pop(get_current_admin)
    token = AuthService.create_access_token(settings.ADMIN_USERNAME)
    transport = httpx.ASGITransport(app=login.app)
    server = create_server(base_url='http://127.0.0.1:8000', token=token,
                           transport=transport, enable_profile_login=True)
    async with create_connected_server_and_client_session(server) as client:
        async def call(tool, args):
            result = await client.call_tool(tool, args)
            assert token not in result.model_dump_json()
            for secret in ('synthetic-access-never-expose', 'synthetic-refresh-never-expose', 'synthetic-cookie-never-expose'):
                assert secret not in result.model_dump_json()
            return result
        started = await call('start_profile_login', {'module_id':mid,'name':'MCP synthetic profile','proxy_id':login.proxy_id})
        assert not started.isError, started
        state = started.structuredContent
        args = {'module_id':mid,'session_id':state['session_id']}
        assert (await call('save_profile_login',args)).isError
        action = {**args, 'snapshot_id':state['snapshot_id'], 'element_id':1,
                  'action':'fill_email', 'email':'fixture@example.invalid'}
        filled = await call('profile_login_action',action)
        assert not filled.isError, filled
        assert (await call('profile_login_action',action)).isError
        if mid == 'chatgpt_web':
            login.browsers[-1].authenticated = True
        else:
            session = module_oauth.sessions[args['session_id']]
            await module_oauth.exchange(session, session.redirect_uri + '?' + urlencode({'state':session.state,'code':'synthetic-code'}))
        authorized = await call('profile_login_state',args)
        assert not authorized.isError and authorized.structuredContent['status']=='authorized'
        saved = await call('save_profile_login',args)
        assert not saved.isError, saved
        assert saved.structuredContent['proxy_id'] == login.proxy_id
        async with AsyncSessionLocal() as db:
            cred = await db.get(ProviderCredential,saved.structuredContent['id'])
            assert cred.name == 'MCP synthetic profile' and cred.proxy_id == login.proxy_id
            assert '_login_proxy_pin' in json.loads(decrypt_secret(cred.encrypted_api_key))
        assert login.browsers[-1].closed
        assert (await call('save_profile_login',args)).isError
        pending = await call('start_profile_login',{'module_id':mid,'name':'Cancel fixture','proxy_id':login.proxy_id})
        assert not pending.isError
        cancelled = await call('cancel_profile_login',{'module_id':mid,'session_id':pending.structuredContent['session_id']})
        assert not cancelled.isError and cancelled.structuredContent == {'success':True}
        assert login.browsers[-1].closed
    denied = create_server(base_url='http://127.0.0.1:8000',token='synthetic-invalid-admin',
                           transport=transport,enable_profile_login=True)
    async with create_connected_server_and_client_session(denied) as client:
        assert (await client.call_tool('start_profile_login',{'module_id':mid,'name':'Denied','proxy_id':login.proxy_id})).isError
    assert not module_oauth.sessions


def test_login_proxy_pin_is_enforced_by_shared_module_bridge(monkeypatch):
    from app.adapters.module_adapter import CustomModuleAdapter
    from app.core.errors import RouterException
    monkeypatch.setattr(ModuleLoader,'get_adapter',lambda _: object())
    bridge=CustomModuleAdapter()
    secret=json.dumps({'access_token':'synthetic','_login_proxy_pin':hashlib.sha256(b'http://unit.invalid:3128').hexdigest()})
    _,ctx=bridge._resolve_context(secret,{'module_id':'codex_cli'},'http://unit.invalid:3128')
    assert ctx.proxy_url == 'http://unit.invalid:3128'
    for proxy in (None,'http://different.invalid:3128'):
        with pytest.raises(RouterException): bridge._resolve_context(secret,{'module_id':'codex_cli'},proxy)
