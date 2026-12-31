"""Point64: actual handler refresh persists rotated JSON through encrypted storage."""
import asyncio,base64,json,struct,time,uuid
from urllib.parse import parse_qs
from unittest.mock import patch
import httpx,pytest
from app.core.database import AsyncSessionLocal
from app.core.crypto import encrypt_secret,decrypt_secret
from app.core.circuit_breaker import circuit_breaker, CredentialStatus
from app.core.errors import ErrorCategory
from app.models.entities import Provider,ProviderCredential
from app.schemas.entities import CredentialUpdate
from app.services.credential_service import CredentialService
from modules.codex_cli.handler import CodexCliAdapter
from modules.grok_builder_cli.handler import GrokBuilderCliAdapter
from modules.kimi_web.handler import KimiWebAdapter, frame_connect_message

@pytest.mark.asyncio
@pytest.mark.parametrize('module_id,cls',[('codex_cli',CodexCliAdapter),('grok_builder_cli',GrokBuilderCliAdapter)])
@pytest.mark.parametrize('nested',[False,True])
async def test_p64_rotated_refresh_survives_fresh_handler_and_is_never_plaintext(module_id,cls,nested,monkeypatch):
    payload={'access_token':'synthetic-old-access','refresh_token':'synthetic-old-refresh','auto_detect_local':False,'untouched':'keep'}
    if nested:
        data={'tokens':{'access_token':payload['access_token'],'refresh_token':payload['refresh_token'],'account_id':'synthetic-account'}} if module_id=='codex_cli' else {'synthetic':{'key':payload['access_token'],'refresh_token':payload['refresh_token'],'email':'synthetic@example.invalid'}}
        payload['auth_json']=json.dumps(data)
    async with AsyncSessionLocal() as db:
        p=Provider(name='synthetic',slug='refresh-'+uuid.uuid4().hex,adapter_type='custom_module',base_url='https://fixture.invalid',configuration={'module_id':module_id})
        db.add(p);await db.flush()
        c=ProviderCredential(provider_id=p.id,name='synthetic',encrypted_api_key=encrypt_secret(json.dumps(payload)),key_fingerprint=uuid.uuid4().hex,masked_key='synthetic',metadata_json={'health':'keep'})
        db.add(c);await db.commit();cid=c.id
        configuration=CredentialService.module_runtime_configuration(p,c)
        assert configuration['credential_id']==cid and callable(configuration['persist_credentials'])
    calls=[]
    async def transport(request):
        fields=parse_qs(request.content.decode());calls.append(fields['refresh_token'][0])
        return httpx.Response(200,json={'access_token':'synthetic-new-access','refresh_token':'synthetic-rotated-refresh','expires_in':3600})
    handler=cls()
    monkeypatch.setattr(handler,'create_http_client',lambda ctx:httpx.AsyncClient(transport=httpx.MockTransport(transport)))
    from app.modules.base import ModuleExecutionContext
    ctx=ModuleExecutionContext(credentials=payload,extra_config=configuration)
    await asyncio.gather(handler._get_valid_access_token(ctx),handler._get_valid_access_token(ctx))
    assert calls==['synthetic-old-refresh']
    async with AsyncSessionLocal() as db:
        fresh=await CredentialService.get_credential(db,cid)
        assert fresh is not None
        stored=json.loads(decrypt_secret(fresh.encrypted_api_key))
        assert stored['refresh_token']=='synthetic-rotated-refresh' and stored['untouched']=='keep'
        assert fresh.metadata_json=={'health':'keep'} and 'synthetic-new-access' not in fresh.encrypted_api_key
        if nested:
            auth=json.loads(stored['auth_json']);entry=auth['tokens'] if module_id=='codex_cli' else auth['synthetic']
            assert entry['refresh_token']=='synthetic-rotated-refresh'
            assert entry.get('key',entry.get('access_token'))=='synthetic-new-access'
        configuration=CredentialService.module_runtime_configuration(fresh.provider,fresh)
    restarted=cls();monkeypatch.setattr(restarted,'create_http_client',lambda ctx:httpx.AsyncClient(transport=httpx.MockTransport(transport)))
    await restarted._get_valid_access_token(ModuleExecutionContext(credentials=stored,extra_config=configuration))
    assert calls[-1]=='synthetic-rotated-refresh'

@pytest.mark.asyncio
@pytest.mark.parametrize('module_id,cls',[('codex_cli',CodexCliAdapter),('grok_builder_cli',GrokBuilderCliAdapter)])
async def test_replacing_cli_account_invalidates_tokens_but_rotation_keeps_singleflight(module_id,cls,monkeypatch):
    from app.modules.base import ModuleExecutionContext
    from app.modules.loader import ModuleLoader
    from app.schemas.entities import CredentialUpdate
    from app.services.provider_service import ProviderService
    handler=cls()
    monkeypatch.setattr(ModuleLoader,'_adapters',{module_id:handler})
    first={'access_token':'synthetic-old-access','refresh_token':'synthetic-first-refresh','auto_detect_local':False}
    second={'access_token':'synthetic-other-access','refresh_token':'synthetic-second-refresh','auto_detect_local':False}
    calls=[]
    def upstream(request):
        token=parse_qs(request.content.decode())['refresh_token'][0];calls.append(token)
        return httpx.Response(200,json={'access_token':token+'-access','refresh_token':token+'-rotated','expires_in':3600})
    monkeypatch.setattr(handler,'create_http_client',lambda ctx:httpx.AsyncClient(transport=httpx.MockTransport(upstream)))
    async with AsyncSessionLocal() as db:
        p=Provider(name='synthetic',slug='replace-'+uuid.uuid4().hex,adapter_type='custom_module',base_url='https://fixture.invalid',configuration={'module_id':module_id})
        db.add(p);await db.flush()
        c=ProviderCredential(provider_id=p.id,name='synthetic',encrypted_api_key=encrypt_secret(json.dumps(first)),key_fingerprint=uuid.uuid4().hex,masked_key='synthetic')
        db.add(c);await db.commit();cid=c.id
        configuration=CredentialService.module_runtime_configuration(p,c)
    ctx=ModuleExecutionContext(credentials=first,extra_config=configuration)
    results=await asyncio.gather(handler._get_valid_access_token(ctx),handler._get_valid_access_token(ctx))
    assert calls==['synthetic-first-refresh'] and results[0][0]=='synthetic-first-refresh-access'
    async with AsyncSessionLocal() as db:
        await CredentialService.update_credential(db,cid,CredentialUpdate(api_key=json.dumps(second)))
        fresh=await CredentialService.get_credential(db,cid)
        assert fresh is not None
        configuration=CredentialService.module_runtime_configuration(fresh.provider,fresh)
    ctx=ModuleExecutionContext(credentials=second,extra_config=configuration)
    assert (await handler._get_valid_access_token(ctx))[0]=='synthetic-second-refresh-access'
    assert (await handler._get_valid_access_token(ctx))[0]=='synthetic-second-refresh-access'
    assert calls==['synthetic-first-refresh','synthetic-second-refresh']
    # An in-flight refresh from the old account must not overwrite a manual replacement.
    started, release=asyncio.Event(),asyncio.Event()
    async def delayed(request):
        started.set();await release.wait();return upstream(request)
    handler._token_cache[str(cid)]['expires_at']=0
    monkeypatch.setattr(handler,'create_http_client',lambda ctx:httpx.AsyncClient(transport=httpx.MockTransport(delayed)))
    pending=asyncio.create_task(handler._get_valid_access_token(ctx))
    await asyncio.wait_for(started.wait(),2)
    replacement={**second,'refresh_token':'synthetic-final-refresh'}
    async with AsyncSessionLocal() as db:
        await CredentialService.update_credential(db,cid,CredentialUpdate(api_key=json.dumps(replacement)))
    release.set()
    with pytest.raises(ValueError,match='changed during refresh'):
        await pending
    monkeypatch.setattr(handler,'create_http_client',lambda ctx:httpx.AsyncClient(transport=httpx.MockTransport(upstream)))
    async with AsyncSessionLocal() as db:
        fresh=await CredentialService.get_credential(db,cid)
        assert fresh is not None
        configuration=CredentialService.module_runtime_configuration(fresh.provider,fresh)
    ctx=ModuleExecutionContext(credentials=replacement,extra_config=configuration)
    assert (await handler._get_valid_access_token(ctx))[0]=='synthetic-final-refresh-access'
    async with AsyncSessionLocal() as db:
        fresh=await CredentialService.get_credential(db,cid)
        assert fresh is not None
        assert json.loads(decrypt_secret(fresh.encrypted_api_key))['refresh_token']=='synthetic-final-refresh-rotated'
        await CredentialService.delete_credential(db,cid)
        await ProviderService.delete_provider(db,p.id)
    assert str(cid) not in handler._token_cache


def _kimi_jwt(exp):
    payload = base64.urlsafe_b64encode(json.dumps({'exp': exp}).encode()).rstrip(b'=').decode()
    return f"eyJhbGciOiJub25lIn0.{payload}.fixture"


@pytest.mark.asyncio
async def test_kimi_refresh_rotates_persists_and_unblocks_breaker():
    from app.modules.base import ModuleExecutionContext
    payload = {
        'access_token': _kimi_jwt(time.time() - 10),
        'refresh_token': 'synthetic-kimi-refresh',
        'locale': 'keep',
    }
    async with AsyncSessionLocal() as db:
        p = Provider(name='synthetic', slug='kimi-refresh-' + uuid.uuid4().hex, adapter_type='custom_module',
                     base_url='https://fixture.invalid', configuration={'module_id': 'kimi_web'})
        db.add(p)
        await db.flush()
        c = ProviderCredential(provider_id=p.id, name='synthetic',
                               encrypted_api_key=encrypt_secret(json.dumps(payload)),
                               key_fingerprint=uuid.uuid4().hex, masked_key='synthetic',
                               metadata_json={'keep': 'yes'})
        db.add(c)
        await db.commit()
        cid = c.id
        configuration = CredentialService.module_runtime_configuration(p, c)
    assert callable(configuration.get('persist_credentials'))

    calls = []
    new_access = _kimi_jwt(time.time() + 900)

    def upstream(request):
        assert request.method == 'GET' and str(request.url) == 'https://www.kimi.ai/api/auth/token/refresh'
        assert request.headers['authorization'] == 'Bearer synthetic-kimi-refresh'
        calls.append(request.headers['authorization'])
        return httpx.Response(200, json={'access_token': new_access, 'refresh_token': 'synthetic-kimi-rotated'})

    handler = KimiWebAdapter()
    handler.create_http_client = lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    ctx = ModuleExecutionContext(credentials=payload, extra_config=configuration)
    circuit_breaker.record_failure(cid, ErrorCategory.AUTH_ERROR, error_message='expired')
    assert circuit_breaker.get_status(cid)['status'] == CredentialStatus.INVALID
    async with handler.create_http_client(ctx) as client:
        results = await asyncio.gather(
            handler._get_access_token(ctx, client),
            handler._get_access_token(ctx, client),
        )
    assert results == [new_access, new_access]
    assert calls == ['Bearer synthetic-kimi-refresh']
    assert circuit_breaker.get_status(cid)['status'] == CredentialStatus.HEALTHY
    assert circuit_breaker.is_available(cid)[0]
    assert ctx.credentials['refresh_token'] == 'synthetic-kimi-rotated'

    async with AsyncSessionLocal() as db:
        fresh = await CredentialService.get_credential(db, cid)
        assert fresh is not None
        stored = json.loads(decrypt_secret(fresh.encrypted_api_key))
        assert stored == {**payload, 'access_token': new_access, 'refresh_token': 'synthetic-kimi-rotated'}
        assert fresh.metadata_json == {'keep': 'yes'}
        configuration = CredentialService.module_runtime_configuration(fresh.provider, fresh)
    restarted = KimiWebAdapter()
    restarted.create_http_client = lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    ctx_restart = ModuleExecutionContext(credentials=stored, extra_config=configuration)
    async with restarted.create_http_client(ctx_restart) as client:
        assert await restarted._get_access_token(ctx_restart, client) == new_access
    assert calls == ['Bearer synthetic-kimi-refresh']


@pytest.mark.asyncio
async def test_kimi_401_refreshes_once_before_stream():
    from app.modules.base import ModuleExecutionContext
    from app.schemas.chat import ChatCompletionRequest
    old = 'opaque-old-access'
    new = _kimi_jwt(time.time() + 900)
    seen_auth = []
    refresh_calls = []

    def upstream(request):
        if request.method == 'GET' and str(request.url) == 'https://www.kimi.ai/api/auth/token/refresh':
            refresh_calls.append(request.headers['authorization'])
            return httpx.Response(200, json={'access_token': new, 'refresh_token': 'rotated-refresh'})
        assert request.method == 'POST' and str(request.url).endswith('ChatService/Chat')
        seen_auth.append(request.headers.get('authorization'))
        if request.headers.get('authorization') == f'Bearer {old}':
            return httpx.Response(401, json={'code': 'unauthenticated'})
        assert request.headers.get('authorization') == f'Bearer {new}'
        content = (frame_connect_message({'op': 'append', 'mask': 'block.text.content',
                                          'block': {'text': {'content': 'ok'}}})
                   + struct.pack('>BI', 2, 2) + b'{}')
        return httpx.Response(200, content=content)

    handler = KimiWebAdapter()
    handler.create_http_client = lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(upstream))
    ctx = ModuleExecutionContext(credentials={'access_token': old, 'refresh_token': 'refresh-1'},
                                 extra_config={'credential_id': 'synthetic-kimi-401'})
    request = ChatCompletionRequest(model='kimi-k2.8', messages=[{'role': 'user', 'content': 'hi'}])
    output = ''.join([chunk async for chunk in handler.stream_chat(request, ctx)])
    assert 'ok' in output and output.endswith('data: [DONE]\n\n')
    assert seen_auth == [f'Bearer {old}', f'Bearer {new}']
    assert refresh_calls == ['Bearer refresh-1']
    assert ctx.credentials['refresh_token'] == 'rotated-refresh'


@pytest.mark.asyncio
async def test_kimi_successful_profile_test_clears_invalid_breaker(monkeypatch):
    import app.services.credential_service as credential_module
    async with AsyncSessionLocal() as db:
        p = Provider(name='synthetic', slug='kimi-test-' + uuid.uuid4().hex, adapter_type='custom_module',
                     base_url='https://fixture.invalid', configuration={'module_id': 'kimi_web'})
        db.add(p)
        await db.flush()
        c = ProviderCredential(provider_id=p.id, name='synthetic',
                               encrypted_api_key=encrypt_secret(json.dumps({'access_token': 'fixture'})),
                               key_fingerprint=uuid.uuid4().hex, masked_key='synthetic')
        db.add(c)
        await db.commit()
        cid = c.id

        class FakeAdapter:
            async def validate_credentials(self, **kwargs):
                return True, 'ok', 3

        monkeypatch.setattr(credential_module, 'get_adapter', lambda adapter_type: FakeAdapter())
        circuit_breaker.record_failure(cid, ErrorCategory.AUTH_ERROR, error_message='expired')
        assert circuit_breaker.get_status(cid)['status'] == CredentialStatus.INVALID
        result = await credential_module.CredentialService.test_credential(db, cid)
        assert result.success is True and result.models_found == 3
        assert circuit_breaker.get_status(cid)['status'] == CredentialStatus.HEALTHY
        assert circuit_breaker.is_available(cid)[0]
