import asyncio
import json
import uuid

import httpx
import pytest

from app.core.circuit_breaker import circuit_breaker
from app.core.crypto import decrypt_secret, encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory, RouterException
from app.models.entities import Provider, ProviderCredential
from app.modules.base import ModuleExecutionContext
from app.schemas.chat import ChatCompletionRequest
from app.services.credential_service import CredentialService
from modules.codex_cli.handler import CodexCliAdapter

pytestmark = pytest.mark.asyncio


def wire(monkeypatch, adapter, reply):
    monkeypatch.setattr(adapter, 'create_http_client', lambda ctx: httpx.AsyncClient(transport=httpx.MockTransport(reply)))


@pytest.mark.parametrize('primary,secondary,delay', [(100,43,130), (43,100,920), (100,100,920), (0,0,85)])
async def test_windows(monkeypatch, primary, secondary, delay):
    adapter = CodexCliAdapter()
    ctx = ModuleExecutionContext(credentials={'access_token':'dummy'}, extra_config={'credential_id':98765})
    req = ChatCompletionRequest(model='test', messages=[{'role':'user','content':'hi'}])
    calls = []
    headers = {'x-codex-primary-used-percent':str(primary), 'x-codex-secondary-used-percent':str(secondary),
               'x-codex-primary-window-minutes':'300', 'x-codex-secondary-window-minutes':'10080',
               'x-codex-primary-reset-after-seconds':'130', 'x-codex-secondary-reset-after-seconds':'920'}
    def reply(request):
        calls.append(request.method)
        if len(calls) == 1:
            return httpx.Response(200, headers=headers, text='data: {"type":"response.completed"}\n\n')
        return httpx.Response(429, headers={**headers, 'Retry-After':'85'})
    wire(monkeypatch, adapter, reply)
    try:
        await adapter.chat_completions(req, ctx)
        circuit_breaker.record_success(98765, 'test')
        assert circuit_breaker.is_available(98765, 'other')[0] == (max(primary, secondary) < 100)
        data = await adapter.get_subscription_limits(ctx)
        assert [(w.remaining_percent,w.window_seconds) for w in data.limits] == [(100-primary,18000),(100-secondary,604800)]
        with pytest.raises(RouterException) as err:
            await anext(adapter.stream_chat(req, ctx))
        assert err.value.retry_after == delay and calls == ['POST','POST']
        assert err.value.quota_scope == 'credential'
    finally:
        circuit_breaker.reset(98765)


async def test_dynamic_models(monkeypatch):
    adapter = CodexCliAdapter()
    ctx = ModuleExecutionContext(credentials={'access_token':'dummy'},extra_config={'credential_id':300})
    calls = []
    async def respond(request):
        calls.append(request)
        await asyncio.sleep(0)
        if len(calls) == 1:
            return httpx.Response(200, headers={'ETag':'"1"'}, json={'models':[
                {'slug':'gpt-new', 'visibility':'hide', 'supported_in_api':True, 'context_window':50000,
                 'max_output_tokens':700, 'supported_reasoning_levels':[{'effort':'low'}],
                 'input_modalities':['text','image'], 'supports_tools':True, 'service_tiers':['fast']},
                {'slug':'restricted', 'supported_in_api':False}]})
        return httpx.Response(304 if len(calls)==2 else 500)
    wire(monkeypatch, adapter, respond)
    left, right = await asyncio.gather(adapter.list_models(ctx), adapter.list_models(ctx))
    assert len(calls)==1 and left==right and calls[0].url.path.endswith('/codex/models')
    model, = left
    assert model.provider_model_id=='gpt-new' and (model.context_length,model.max_output_tokens)==(50000,700)
    caps = model.capabilities
    assert caps['vision'] and caps['tools'] and caps['reasoning_efforts']==['low'] and caps['service_tiers']==['fast']
    assert caps['visibility']=='hide' and caps['catalog_source']=='live'
    assert (await adapter.list_models(ctx))[0].capabilities['catalog_source']=='live'
    assert calls[1].headers['if-none-match']=='"1"'
    assert (await adapter.list_models(ctx))[0].capabilities['catalog_source']=='cached'
    ctx.extra_config['credential_id']=301
    fallback = await adapter.list_models(ctx)
    assert fallback[0].capabilities['catalog_source']=='manifest' and any(m.provider_model_id=='gpt-6.3-astra' for m in fallback)
    assert 'if-none-match' not in calls[-1].headers


@pytest.mark.parametrize('status', [200,400])
async def test_refresh_race(monkeypatch,status):
    adapter = CodexCliAdapter()
    original = {'access_token':'before','refresh_token':'old','account_id':'account'}
    async with AsyncSessionLocal() as db:
        p = Provider(name='test',slug=uuid.uuid4().hex,adapter_type='custom_module',base_url='https://fixture.invalid',configuration={'module_id':'codex_cli'})
        db.add(p)
        await db.flush()
        c = ProviderCredential(provider_id=p.id,name='test',masked_key='test',key_fingerprint='test',encrypted_api_key=encrypt_secret(json.dumps(original)))
        db.add(c)
        await db.commit()
        ctx = ModuleExecutionContext(credentials=original,extra_config=CredentialService.module_runtime_configuration(p,c))
        async def reply(request):
            c.encrypted_api_key = encrypt_secret(json.dumps({**original,'access_token':'winner','refresh_token':'rotated'}))
            await db.commit()
            return httpx.Response(status,json={'error':'invalid_grant'} if status==400 else {'access_token':'loser'})
        wire(monkeypatch,adapter,reply)
        assert await adapter._get_valid_access_token(ctx)==('winner','account')
        await db.refresh(c)
        assert json.loads(decrypt_secret(c.encrypted_api_key))['access_token']=='winner'
        c.enabled=False
        await db.commit()
        with pytest.raises(ValueError):
            await adapter._get_valid_access_token(ctx)


async def test_refresh_failure(monkeypatch):
    adapter=CodexCliAdapter()
    async def fail(fields):
        raise ValueError('cannot persist')
    ctx=ModuleExecutionContext(credentials={'refresh_token':'before'},extra_config={'credential_id':7,'persist_credentials':fail})
    wire(monkeypatch,adapter,lambda _: httpx.Response(200,json={'access_token':'uncommitted'}))
    with pytest.raises(ValueError):
        await adapter._get_valid_access_token(ctx)
    assert not adapter._token_cache
    wire(monkeypatch,adapter,lambda _: httpx.Response(400,json={'error':'temporarily_unavailable'}))
    with pytest.raises(RouterException) as err:
        await adapter._get_valid_access_token(ctx)
    assert err.value.category!=ErrorCategory.AUTH_ERROR
