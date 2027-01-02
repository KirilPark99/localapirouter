"""Synthetic route quota diagnostics and one deadline across keys/nested routes."""
import asyncio
import json
import time
from types import SimpleNamespace as NS
from unittest.mock import AsyncMock

import pytest

from app.core.circuit_breaker import CircuitBreaker
from app.core.errors import RouterException, ErrorCategory as Cat, normalize_upstream_error
from app.routing.engine import RoutingEngine as Router
from app.schemas.chat import ChatCompletionRequest, ChatMessage
import app.routing.engine as routing


@pytest.fixture
def route(monkeypatch):
    breaker=CircuitBreaker()
    monkeypatch.setattr(routing,'circuit_breaker',breaker)
    provider=NS(id=71001,name='Synthetic',slug='synthetic',enabled=True,adapter_type='google',
                base_url='https://invalid.test',configuration={},extra_headers={})
    model=NS(id=71001,provider_id=provider.id,enabled=True,available=True,provider_model_id='model-a',
             display_name='model-a',canonical_slug='synthetic/model-a',reasoning_effort=None,temperature=None,capabilities={},max_output_tokens=10)
    creds=[NS(id=i,name=f'fixture-{i}',enabled=True,provider_id=provider.id,encrypted_api_key='fixture',proxy=None,
              rpm_limit=None,tpm_limit=None,max_concurrency=None)
           for i in (71001,71002)]
    class DB:
        async def execute(self,query):return NS(scalars=lambda:NS(all=lambda:list(creds)))
    cand=NS(is_active=True,candidate_type='model',target_profile_id=None,target_profile=None,
            provider=provider,model=model,credential_id=None,credential_group=None,priority_order=0,
            thinking_effort=None,temperature=None)
    profile=NS(id=71001,slug='root',name='Root',enabled=True,candidates=[cand],strategy='priority',
               randomize_keys=False,retry_count=0,timeout_seconds=.06,fallback_conditions=None,
               thinking_effort=None,temperature=None)
    monkeypatch.setattr(routing.RoutingService,'get_profile_by_slug',AsyncMock(return_value=profile))
    monkeypatch.setattr(Router,'_order_candidates',lambda *args:args[1])
    monkeypatch.setattr(routing,'decrypt_secret',lambda _: 'synthetic')
    monkeypatch.setattr(routing.CredentialService,'module_runtime_configuration',lambda *args:{})
    monkeypatch.setattr(routing.LogService,'record_request_log',AsyncMock())
    monkeypatch.setattr(routing.LogService,'start_dispatch',lambda *args,**kwargs:None)
    monkeypatch.setattr(routing.LogService,'finish_dispatch',lambda *args:None)
    monkeypatch.setattr(routing.LogService,'dispatch_usage',lambda *args:None)
    async def reserve(c,p,m,request):return NS(finish=lambda *args:None),request,None
    monkeypatch.setattr(Router,'_reserve_dispatch',reserve)
    async def invoke(stream):
        req=ChatCompletionRequest(model='route/root',messages=[ChatMessage(role='user',content='offline')])
        operation=(Router._handle_priority_stream if stream else Router._handle_priority_route)(
            DB(),req,req.model,None,'req_synthetic',time.perf_counter())
        if stream:return [chunk async for chunk in operation]
        return await operation
    return NS(breaker=breaker,provider=provider,model=model,creds=creds,profile=profile,cand=cand,
              db=DB(),invoke=invoke,logs=routing.LogService.record_request_log)


@pytest.mark.asyncio
@pytest.mark.parametrize('stream',[False,True])
@pytest.mark.parametrize('state,category,status',[('rate',Cat.RATE_LIMIT,429),('invalid',Cat.AUTH_ERROR,401),
                                                  ('disabled',Cat.MODEL_NOT_FOUND,503)])
async def test_unavailable_pool_retains_reason_without_upstream(route,monkeypatch,stream,state,category,status):
    for cred in route.creds:
        if state=='disabled':cred.enabled=False
        else:route.breaker.record_failure(cred.id,Cat.RATE_LIMIT if state=='rate' else Cat.AUTH_ERROR,
                    retry_after=25,error_message='offline',model_id=route.model.provider_model_id)
    def forbidden(*args):raise AssertionError('No upstream call is allowed')
    monkeypatch.setattr(routing,'get_adapter',forbidden)
    with pytest.raises(RouterException) as caught:await route.invoke(stream)
    assert caught.value.category==category and caught.value.status_code==status
    if state=='rate':assert 0<caught.value.retry_after<=25
    logged=route.logs.call_args.kwargs
    assert logged['status_code']==status and logged['error_category']==category.value
    assert 'No enabled credential available' not in str(logged['attempts'])


@pytest.mark.asyncio
@pytest.mark.parametrize('stream',[False,True])
@pytest.mark.parametrize('nested',[False,True])
@pytest.mark.parametrize('flush_delay',[0, .030])
async def test_one_timeout_for_all_fallback_keys_and_nested_routes(route,monkeypatch,stream,nested,flush_delay):
    # Persistence between attempts can consume the remaining budget independently of the adapter.
    clock = [0.0]
    monkeypatch.setattr(routing, 'time', NS(monotonic=lambda: clock[0], perf_counter=time.perf_counter))
    async def flush():
        clock[0] += flush_delay
    monkeypatch.setattr(route.breaker, 'flush', flush)
    calls=[]
    stopped=[]
    async def chat(**kwargs):
        calls.append(kwargs['timeout'])
        if len(calls)==1:
            clock[0] += .035
            raise RouterException('temporary',Cat.UPSTREAM_5XX)
        try:await asyncio.sleep(.045)
        except asyncio.CancelledError:
            stopped.append(True)
            raise
        return NS(usage=None)
    async def chunks(**kwargs):
        await chat(**kwargs)
        yield 'data: [DONE]\n\n'
    adapter=NS(chat_completions=chat,stream_chat=chunks,normalize_error=normalize_upstream_error)
    monkeypatch.setattr(routing,'get_adapter',lambda _:adapter)
    if nested:
        child=NS(**{**vars(route.profile),'id':71002,'slug':'child','name':'Child','timeout_seconds':5})
        route.profile.candidates=[NS(is_active=True,candidate_type='profile',target_profile_id=child.id,
                                    target_profile=child,priority_order=0)]
        monkeypatch.setattr(routing.RoutingService,'get_profile_by_slug',AsyncMock(side_effect=lambda db,slug:
                            child if slug=='route/child' else route.profile))
    with pytest.raises(RouterException) as caught:await route.invoke(stream)
    assert caught.value.category==Cat.TIMEOUT and caught.value.status_code==504
    expected = 1 if flush_delay else 2
    assert len(calls) == expected and bool(stopped) == (expected == 2)
    if stream:
        # HTTP keeps the full idle window; the outer pre-output deadline still cancels this call.
        assert calls==[5 if nested else route.profile.timeout_seconds]*expected
    else:
        assert calls == pytest.approx([.060, .025][:expected])
    assert route.logs.call_args.kwargs['status_code']==504


@pytest.mark.asyncio
@pytest.mark.parametrize('stream',[False,True])
async def test_project_quota_skips_other_models_but_allows_another_project(route,monkeypatch,stream):
    other=NS(**{**vars(route.model),'id':71002,'provider_model_id':'model-b','display_name':'model-b'})
    route.profile.candidates=[route.cand,NS(**{**vars(route.cand),'model':other,'priority_order':1})]
    calls=[]
    # Project identity must be learned, never inferred from an email/group/provider.
    route.breaker.record_failure(route.creds[0].id,Cat.RATE_LIMIT,retry_after=.000001,
        model_id='unrelated-old-model',quota_scope='model',quota_project='generativelanguage.googleapis.com:project:123')
    async def chat(**kwargs):
        calls.append((kwargs['model_id'],kwargs['api_key']))
        if len(calls)==1:
            raise RouterException('Project regional RPM exhausted',Cat.RATE_LIMIT,retry_after=30,
                quota_scope='project',quota_project='generativelanguage.googleapis.com:project:123')
        raise RouterException('Different project model quota',Cat.RATE_LIMIT,retry_after=30,quota_scope='model')
    async def chunks(**kwargs):
        await chat(**kwargs)
        yield 'unreachable'
    monkeypatch.setattr(routing,'get_adapter',lambda _:NS(chat_completions=chat,stream_chat=chunks,
                                                        normalize_error=normalize_upstream_error))
    with pytest.raises(RouterException) as caught:await route.invoke(stream)
    assert caught.value.category==Cat.RATE_LIMIT
    assert len(calls)==3  # first project once, unknown/other project once per model.
    assert route.breaker.availability_error(route.creds[0].id,'model-b').status_code==429


@pytest.mark.asyncio
@pytest.mark.parametrize('stage', ['preparation', 'dispatch'])
@pytest.mark.parametrize('delay,expected', [(2.2, '3'), (None, None), (float('inf'), None)])
async def test_http_error_exposes_valid_retry_after(route, monkeypatch, stage, delay, expected):
    import httpx
    from fastapi import FastAPI
    from app.api.v1 import router as api
    from app.api.deps import get_inference_key_dep
    error=RouterException('Quota temporarily unavailable',Cat.RATE_LIMIT,retry_after=delay)
    async def prepare(payload,*args):
        if stage=='preparation':raise error
        return payload, {'is_fusion':False,'is_judge':False,'skip_response_cache':True}
    monkeypatch.setattr(api,'_prepare_chat_payload',prepare)
    monkeypatch.setattr(api.RoutingEngine,'route_chat_completions',AsyncMock(side_effect=error))
    app=FastAPI();app.include_router(api.router)
    app.dependency_overrides[get_inference_key_dep]=lambda:None
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url='http://fixture') as client:
        response=await client.post('/v1/chat/completions',json={'model':'route/root','messages':[{'role':'user','content':'offline'}]})
    assert response.status_code==429
    assert response.headers.get('Retry-After')==expected
    assert response.json()['error'].get('retry_after')==(int(expected) if expected else None)


@pytest.mark.asyncio
@pytest.mark.parametrize('stream',[False,True])
async def test_expired_budget_after_reservation_refunds_without_dispatch(route,monkeypatch,stream):
    calls=[];finished=[];settled=[]
    async def reserve(c,p,m,request):
        await asyncio.sleep(.025)
        async def settle(*args,**kwargs):settled.append(kwargs)
        return NS(finish=lambda *args:finished.append(True)),request,NS(finish=settle)
    async def chat(**kwargs):
        calls.append(True)
        return NS(usage=None)
    async def chunks(**kwargs):
        calls.append(True)
        yield 'data: [DONE]\n\n'
    monkeypatch.setattr(Router,'_reserve_dispatch',reserve)
    adapter=NS(chat_completions=chat,stream_chat=chunks,normalize_error=normalize_upstream_error)
    kwargs={'request':ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')]),'timeout':.01}
    with pytest.raises(RouterException) as caught:
        if stream:_=[chunk async for chunk in Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,**kwargs)]
        else:await Router._dispatch_chat(adapter,route.creds[0],route.provider,route.model,**kwargs)
    assert caught.value.category==Cat.TIMEOUT
    assert not calls and finished and settled[-1]['dispatched'] is False
    assert route.breaker.availability_error(route.creds[0].id,route.model.provider_model_id) is None


@pytest.mark.asyncio
@pytest.mark.parametrize('state,expected',[('rate',Cat.RATE_LIMIT),('invalid',Cat.AUTH_ERROR),('disabled',Cat.MODEL_NOT_FOUND)])
async def test_jev_profile_preserves_empty_pool_reason(route,monkeypatch,state,expected):
    from app.jev.engine import JevEngine
    from app.schemas.jev import JevRequest
    import app.jev.engine as jev
    monkeypatch.setattr(jev,'circuit_breaker',route.breaker)
    for cred in route.creds:
        if state=='disabled':cred.enabled=False
        else:route.breaker.record_failure(cred.id,Cat.RATE_LIMIT if state=='rate' else Cat.AUTH_ERROR,
                                         retry_after=20,model_id=route.model.provider_model_id)
    request=JevRequest(model='route/root',state='offline',questions={'q':{'type':'noul'}})
    with pytest.raises(RouterException) as caught:
        await JevEngine._handle_profile_decision(route.db,request,request.model,None,'req_synthetic',time.perf_counter())
    assert caught.value.category==expected
    if state=='rate':assert 0<caught.value.retry_after<=20


@pytest.mark.asyncio
@pytest.mark.parametrize('path',['direct','direct_stream','audio'])
@pytest.mark.parametrize('state,expected',[('rate',Cat.RATE_LIMIT),('invalid',Cat.AUTH_ERROR),('disabled',Cat.MODEL_NOT_FOUND)])
async def test_direct_and_audio_empty_pools_retain_quota_reason(route,path,state,expected):
    from pathlib import Path
    import uuid
    from conftest import TEST_DB_PATH
    from sqlalchemy import delete
    from app.core.database import AsyncSessionLocal,engine
    from app.models.entities import Provider,ProviderCredential,DiscoveredModel
    from app.services.audio_service import AudioService,TranscriptionRequest
    assert Path(engine.url.database).resolve()==Path(TEST_DB_PATH).resolve()
    assert Path(AsyncSessionLocal.kw['bind'].url.database).resolve()==Path(TEST_DB_PATH).resolve()
    slug='quota-fixture-'+uuid.uuid4().hex[:8]
    async with AsyncSessionLocal() as db:
        provider=Provider(name=slug,slug=slug,base_url='http://unit.invalid',adapter_type='openai')
        db.add(provider);await db.flush()
        cred=ProviderCredential(provider_id=provider.id,name='fixture',encrypted_api_key='fixture',
                                key_fingerprint=uuid.uuid4().hex,masked_key='fixture',enabled=state!='disabled')
        model=DiscoveredModel(provider_id=provider.id,provider_model_id='whisper-1' if path=='audio' else 'model',
                              canonical_slug=slug+'/model',display_name='fixture',enabled=True,available=True)
        db.add_all([cred,model]);await db.commit();pid,cid=provider.id,cred.id
        if state!='disabled':route.breaker.record_failure(cid,Cat.RATE_LIMIT if state=='rate' else Cat.AUTH_ERROR,
                                                          retry_after=20,model_id=model.provider_model_id)
        try:
            with pytest.raises(RouterException) as caught:
                if path=='audio':
                    await AudioService.transcribe(db,TranscriptionRequest(model=model.canonical_slug),b'fixture','fixture.wav',
                                                   'audio/wav',request_id='req_synthetic')
                else:
                    request=ChatCompletionRequest(model=model.canonical_slug,messages=[ChatMessage(role='user',content='offline')])
                    operation=(Router._handle_direct_stream if path=='direct_stream' else Router._handle_direct_route)(
                        db,request,request.model,None,'req_synthetic',time.perf_counter(),record_log=False)
                    if path=='direct_stream':_=[chunk async for chunk in operation]
                    else:await operation
            assert caught.value.category==expected
            if state=='rate':assert 0<caught.value.retry_after<=20 and caught.value.retry_headers
        finally:
            await db.execute(delete(DiscoveredModel).where(DiscoveredModel.provider_id==pid))
            await db.execute(delete(ProviderCredential).where(ProviderCredential.provider_id==pid))
            await db.execute(delete(Provider).where(Provider.id==pid));await db.commit()


@pytest.mark.asyncio
async def test_native_jev_expired_reservation_does_not_submit(route,monkeypatch):
    from app.jev.engine import JevEngine
    from app.schemas.jev import JevRequest
    from app.services.quota_service import QuotaService
    from app.core.admission import admission
    calls=[];settled=[];released=[]

    async def reserve(*args,**kwargs):
        await asyncio.sleep(.025)
        async def settle(*args,**kwargs):settled.append(kwargs)
        return NS(finish=settle),args[2]
    async def upstream(*args,**kwargs):calls.append(True);return {},None
    monkeypatch.setattr(JevEngine,'_is_native_jev_provider',lambda *a:True)
    monkeypatch.setattr(JevEngine,'_call_native_jev_upstream',upstream)
    monkeypatch.setattr(QuotaService,'reserve_dispatch',reserve)
    monkeypatch.setattr(admission,'reserve',lambda *a,**kw:NS(finish=lambda:released.append(True)))
    request=JevRequest(model='fixture',state='offline',questions={'q':{'type':'noul'}})
    with pytest.raises(RouterException) as caught:
        await JevEngine._dispatch_decision(route.creds[0],route.provider,route.model,request,None,.01)
    assert caught.value.category==Cat.TIMEOUT
    assert not calls and released and settled[-1]['dispatched'] is False


@pytest.mark.asyncio
async def test_jev_profile_keys_share_deadline(route,monkeypatch):
    from app.jev.engine import JevEngine
    from app.schemas.jev import JevRequest
    import app.jev.engine as jev
    clock=[0.0];timeouts=[]
    route.profile.timeout_seconds=.1
    monkeypatch.setattr(jev,'decrypt_secret',lambda _:'synthetic')
    monkeypatch.setattr(jev,'circuit_breaker',route.breaker)
    monkeypatch.setattr(jev,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter))
    monkeypatch.setattr(Router,'_dispatch_deadline',lambda timeout:clock[0]+timeout)
    async def dispatch(*args,**kwargs):
        timeouts.append(args[5]);clock[0]+=.06
        raise RouterException('synthetic timeout',Cat.TIMEOUT,status_code=504)
    monkeypatch.setattr(JevEngine,'_dispatch_decision',dispatch)
    request=JevRequest(model='route/root',state='offline',questions={'q':{'type':'noul'}})
    with pytest.raises(RouterException) as caught:
        await JevEngine._handle_profile_decision(route.db,request,request.model,None,'req_synthetic',time.perf_counter())
    assert caught.value.category==Cat.TIMEOUT
    assert timeouts==pytest.approx([.1,.04])


@pytest.mark.asyncio
@pytest.mark.parametrize('path',['dispatch','direct','priority','nested'])
@pytest.mark.parametrize('delta',[
    {'content':'token'}, {'reasoning_content':'thought'}, {'reasoning':'thought'},
    {'reasoning_details':[{'type':'reasoning.text','text':'thought'}]},
    {'tool_calls':[{'index':0,'function':{'arguments':' '}}]},
    {'function_call':{'arguments':' '}},
])
async def test_progressing_stream_outlives_start_budget(route,monkeypatch,path,delta):
    clock=[0.0];calls=[];closed=[]
    monkeypatch.setattr(routing,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter,time=time.time))
    route.profile.timeout_seconds=.05
    monkeypatch.setattr(routing.settings,'DEFAULT_TIMEOUT_SECONDS',.05)
    async def chunks(**kwargs):
        calls.append(kwargs['timeout'])
        try:
            if path in ('priority','nested') and len(calls)==1:
                clock[0]+=.04
                raise RouterException('safe pre-output failure',Cat.UPSTREAM_5XX)
            for step in range(6):
                clock[0]+=.001 if step==0 else .02
                yield 'data: '+json.dumps({'choices':[{'delta':delta}]})+'\n\n'
            yield 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
            yield 'data: [DONE]\n\n'
        finally:closed.append(True)
    adapter=NS(stream_chat=chunks,normalize_error=normalize_upstream_error)
    monkeypatch.setattr(routing,'get_adapter',lambda _:adapter)
    if path=='nested':
        child=NS(**{**vars(route.profile),'id':71002,'slug':'child'})
        route.profile.candidates=[NS(is_active=True,candidate_type='profile',target_profile_id=child.id,
                                    target_profile=child,priority_order=0)]
        monkeypatch.setattr(routing.RoutingService,'get_profile_by_slug',AsyncMock(side_effect=lambda db,slug:
                            child if slug=='route/child' else route.profile))
    if path in ('priority','nested'):
        frames=await route.invoke(True)
    else:
        request=ChatCompletionRequest(model='synthetic/model-a',messages=[ChatMessage(role='user',content='offline')],stream=True)
        if path=='direct':
            route.creds[0].provider=route.provider
            route.model.input_price_per_1m=route.model.output_price_per_1m=0
            monkeypatch.setattr(Router,'_get_candidate_credentials_for_model',AsyncMock(return_value=[(route.creds[0],route.model)]))
            source=Router._handle_direct_stream(route.db,request,request.model,None,'req_synthetic',time.perf_counter(),record_log=False)
        else:
            source=Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,
                                           request=request,timeout=.005,idle_timeout=.05)
        frames=[frame async for frame in source]
    assert frames[-1]=='data: [DONE]\n\n'
    assert calls==pytest.approx([.05]*(2 if path in ('priority','nested') else 1))
    assert len(closed)==len(calls) and clock[0]>.05


@pytest.mark.asyncio
@pytest.mark.parametrize('active',[False,True])
@pytest.mark.parametrize('junk',[
    ': ping\n\n',
    'data: {"choices":[{"delta":{"role":"assistant"}}]}\n\n',
    'data: {"choices":[]}\n\n',
    'data: {"choices":[{"delta":{"content":"","reasoning_content":""}}]}\n\n',
    'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":""}}]}}]}\n\n',
    'data: {"choices":[{"delta":{"reasoning_details":[{"type":"reasoning.text","index":0}]}}]}\n\n',
])
async def test_nonprogress_frames_do_not_extend_stream_deadline(route,monkeypatch,active,junk):
    clock=[0.0];calls=[];closed=[]
    monkeypatch.setattr(routing,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter))
    async def chunks(**kwargs):
        calls.append(True)
        try:
            if active:yield 'data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}\n\n'
            for _ in range(10):
                clock[0]+=.02
                yield junk
        finally:closed.append(True)
    adapter=NS(stream_chat=chunks,normalize_error=normalize_upstream_error)
    request=ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')])
    with pytest.raises(RouterException) as caught:
        _=[frame async for frame in Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,
                                                            request=request,timeout=.05,retry_count=3)]
    assert caught.value.category==Cat.TIMEOUT and len(calls)==1 and closed
    if active:
        assert 'idle' in caught.value.message.lower() and not caught.value.replay_safe


@pytest.mark.asyncio
@pytest.mark.parametrize('ending',['idle','eof','cancel'])
async def test_stream_failure_releases_reservations_without_replay(route,monkeypatch,ending):
    closed=[];released=[];settled=[];entered=asyncio.Event();calls=[]
    async def reserve(c,p,m,request):
        async def settle(*args,**kwargs):settled.append(kwargs)
        return NS(finish=lambda *args:released.append(True)),request,NS(finish=settle)
    async def chunks(**kwargs):
        calls.append(True)
        try:
            yield 'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'
            entered.set()
            if ending!='eof':await asyncio.Event().wait()
        finally:closed.append(True)
    monkeypatch.setattr(Router,'_reserve_dispatch',reserve)
    adapter=NS(stream_chat=chunks,normalize_error=normalize_upstream_error)
    request=ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')])
    source=Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,
                                   request=request,timeout=.05,retry_count=3)
    assert 'partial' in await anext(source)
    if ending=='cancel':
        consumer=asyncio.create_task(anext(source))
        await entered.wait();consumer.cancel()
        with pytest.raises(asyncio.CancelledError):await consumer
    else:
        with pytest.raises(RouterException) as caught:await anext(source)
        assert caught.value.category==(Cat.TIMEOUT if ending=='idle' else Cat.UPSTREAM_5XX)
        assert not caught.value.replay_safe
    assert len(calls)==1 and closed and released
    assert settled[-1]['dispatched'] is True and settled[-1]['success'] is False


@pytest.mark.asyncio
async def test_http_stream_uses_full_idle_window_not_remaining_route_budget(route,monkeypatch):
    import httpx
    from app.adapters.openai import GenericOpenAIAdapter,http_client_manager
    clock=[0.0];reads=[];clients=[];closed=[]
    monkeypatch.setattr(routing,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter))
    class Wire(httpx.AsyncByteStream):
        async def __aiter__(self):
            for step in range(5):
                clock[0]+=.001 if step==0 else .02
                await asyncio.sleep(0)
                yield b'data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}\n\n'
            yield b'data: [DONE]\n\n'
        async def aclose(self):closed.append(True)
    def upstream(request):
        reads.append(request.extensions['timeout']['read'])
        return httpx.Response(200,stream=Wire(),headers={'content-type':'text/event-stream'})
    async def get_client(*,proxy_url,timeout):
        client=httpx.AsyncClient(transport=httpx.MockTransport(upstream),timeout=timeout)
        clients.append(client);return client
    monkeypatch.setattr(http_client_manager,'get_client',get_client)
    request=ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')])
    try:
        frames=[frame async for frame in Router._dispatch_stream(GenericOpenAIAdapter(),route.creds[0],route.provider,route.model,
            base_url='https://fixture.invalid',api_key='fixture',model_id='fixture',request=request,
            extra_headers={},configuration={},proxy_url=None,timeout=.005,idle_timeout=.05)]
        assert frames[-1]=='data: [DONE]\n\n' and reads==[.05] and closed
    finally:
        for client in clients:await client.aclose()


@pytest.mark.asyncio
@pytest.mark.parametrize('mid',['lingling','freebuff','chatgpt_web','claude_web'])
@pytest.mark.parametrize('stream',[True,False])
async def test_native_module_does_not_cap_progressing_stream(route,monkeypatch,mid,stream):
    import httpx
    from app.adapters.module_adapter import CustomModuleAdapter,ModuleLoader
    closed=[];credentials={};streams=[];responses=[]
    if mid=='lingling':
        import test_lingling_module as fixture
        events=fixture.wire()
        events[3:4]=[events[3]]*6
        for kind,props in events:
            if kind=='message.part.updated' and props['part'].get('id')=='prt_text' and props['part'].get('text'):
                props['part']['text']='OK'*6
        class SlowEvents(fixture.Events):
            async def __aiter__(self):
                for kind,props in self.events:
                    if kind=='message.part.delta':await asyncio.sleep(.025)
                    yield ('data: '+json.dumps({'type':kind,'properties':props})+'\n\n').encode()
        monkeypatch.setattr(fixture,'Events',SlowEvents)
        adapter,_,streams=fixture.install(monkeypatch,events)
        model=fixture.MODEL
    elif mid=='freebuff':
        import test_freebuff as fixture
        module=fixture.load();adapter=module.FreebuffAdapter();model='fixture-free'
        async def runtime(ctx):return {'url':'http://127.0.0.1:1234','token':'synthetic'}
        monkeypatch.setattr(adapter,'_runtime',runtime)
        class Wire(httpx.AsyncByteStream):
            async def __aiter__(self):
                for _ in range(6):
                    await asyncio.sleep(.025)
                    yield b'data: {"choices":[{"index":0,"delta":{"content":"token"},"finish_reason":null}]}\n\n'
                yield b'data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\n'
                yield b'data: [DONE]\n\n'
            async def aclose(self):closed.append(True)
        real_client=httpx.AsyncClient
        monkeypatch.setattr(module,'_client',lambda runtime,timeout:real_client(
            transport=httpx.MockTransport(lambda req:httpx.Response(200,headers={'content-type':'text/event-stream'},stream=Wire())),
            trust_env=False,timeout=timeout))
    elif mid=='claude_web':
        import test_claude_web_offline as fixture
        model=fixture.MODEL;credentials={'cookie':'synthetic-session'}
        items=fixture.events();items[2:3]=[items[2]]*6
        class SlowResponse(fixture.Response):
            async def aiter_content(self):
                try:
                    for item in items:
                        if item['type']=='content_block_delta':await asyncio.sleep(.025)
                        yield fixture.wire([item])
                finally:self.reader_closed=True
        response=SlowResponse();adapter,_,responses=fixture.fake_module(completion=response)
    else:
        import test_chatgpt_web_offline as fixture
        module=fixture.load_handler();adapter=module.ChatGPTWebAdapter();model='gpt-5-6'
        credentials={'cookie':'__Secure-next-auth.session-token=synthetic'}
        class Page:
            url='https://chatgpt.com/';main_frame=object()
            async def expose_binding(self,name,callback):self.callback=callback
            async def goto(self,*args,**kwargs):pass
            async def evaluate(self,*args):
                source={'page':self,'frame':self.main_frame}
                await self.callback(source,{'type':'send_activated'})
                await self.callback(source,{'type':'accepted'})
                message={'id':'fixture-stream','author':{'role':'assistant'},'content':{'content_type':'text','parts':['']},
                         'status':'in_progress','end_turn':False}
                for step in range(6):
                    await asyncio.sleep(.025)
                    message['content']['parts']=['t'*(step+1)]
                    await self.callback(source,{'type':'chunk','text':'event: message\ndata: '+json.dumps({'message':message})+'\n\n'})
                message.update(status='finished_successfully',end_turn=True)
                await self.callback(source,{'type':'chunk','text':'event: message\ndata: '+json.dumps({'message':message})+'\n\n'})
                return {'finished':True}
        class Browser:
            @property
            def chromium(self):return self
            async def start(self):return self
            async def launch(self,**kwargs):return self
            async def new_context(self,**kwargs):return self
            async def new_page(self):return Page()
            async def close(self):closed.append(True)
            async def stop(self):closed.append(True)
        browser=Browser()
        monkeypatch.setattr(module,'_playwright',lambda:browser)
    monkeypatch.setattr(ModuleLoader,'get_adapter',lambda name:adapter)
    request=ChatCompletionRequest(model=model,messages=[ChatMessage(role='user',content='offline')],stream=stream)
    kwargs=dict(base_url='http://fixture.invalid',api_key=json.dumps(credentials),model_id=model,request=request,
                extra_headers={},configuration={'module_id':mid},proxy_url=None,timeout=.1)
    if stream:
        frames=[frame async for frame in Router._dispatch_stream(CustomModuleAdapter(),route.creds[0],route.provider,route.model,
                                                                **kwargs,idle_timeout=.1)]
        assert frames[-1]=='data: [DONE]\n\n'
        assert sum(bool(choice.get('delta',{}).get('content')) for frame in frames[:-1]
                   for choice in json.loads(frame[6:]).get('choices') or [])>=6
    else:
        # Moving the total timer out of streaming must not unbound ordinary completions.
        with pytest.raises(RouterException) as caught:
            await CustomModuleAdapter().chat_completions(**kwargs)
        assert caught.value.category==(Cat.UPSTREAM_5XX if mid=='freebuff' else Cat.TIMEOUT)
    if mid=='lingling':assert streams and all(stream.closed for stream in streams)
    elif mid=='claude_web':assert responses and all(response.closed for response in responses)
    else:assert closed


@pytest.mark.asyncio
async def test_slow_consumer_does_not_spend_upstream_idle_window(route,monkeypatch):
    clock=[0.0];closed=[]
    monkeypatch.setattr(routing,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter))
    async def chunks(**kwargs):
        try:
            for _ in range(3):
                clock[0]+=.01
                yield 'data: {"choices":[{"delta":{"content":"token"}}]}\n\n'
            yield 'data: [DONE]\n\n'
            await asyncio.Event().wait()  # A terminal frame must not require peer socket closure.
        finally:closed.append(True)
    adapter=NS(stream_chat=chunks,normalize_error=normalize_upstream_error)
    request=ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')])
    frames=[]
    async for frame in Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,request=request,timeout=.05):
        frames.append(frame);clock[0]+=1
    assert frames[-1]=='data: [DONE]\n\n' and closed


@pytest.mark.asyncio
@pytest.mark.parametrize('reported', [None, 0, 7])
async def test_stream_tokens_ignore_frame_count(route, monkeypatch, reported):
    route.model.input_price_per_1m = route.model.output_price_per_1m = 0

    async def chunks(**kwargs):
        for piece in parts:
            yield 'data: ' + json.dumps({'choices': [{'delta': {'content': piece}}]}) + '\n\n'
        yield 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        if reported is not None:
            usage = dict(prompt_tokens=11, completion_tokens=reported, total_tokens=11 + reported)
            yield 'data: ' + json.dumps({'choices': [], 'usage': usage}) + '\n\n'
        yield 'data: [DONE]\n\n'

    monkeypatch.setattr(routing, 'get_adapter', lambda _: NS(stream_chat=chunks, normalize_error=normalize_upstream_error))
    for parts in (['hello world!'], list('hello world!')):
        frames = await route.invoke(True)
        expected = 4 if reported is None else reported
        assert [json.loads(f[6:])['usage']['completion_tokens'] for f in frames if '"usage"' in f] == [expected]
        assert route.logs.await_args.kwargs['output_tokens'] == expected


@pytest.mark.asyncio
async def test_empty_completed_stream_preserves_trailing_usage_after_start_deadline(route,monkeypatch):
    clock=[0.0]
    monkeypatch.setattr(routing,'time',NS(monotonic=lambda:clock[0],perf_counter=time.perf_counter))
    async def chunks(**kwargs):
        clock[0]=.04
        yield 'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        clock[0]=.07
        yield 'data: {"choices":[],"usage":{"prompt_tokens":2,"completion_tokens":0,"total_tokens":2}}\n\n'
        yield 'data: [DONE]\n\n'
    adapter=NS(stream_chat=chunks,normalize_error=normalize_upstream_error)
    request=ChatCompletionRequest(model='fixture',messages=[ChatMessage(role='user',content='offline')])
    frames=[frame async for frame in Router._dispatch_stream(adapter,route.creds[0],route.provider,route.model,
                                                            request=request,timeout=.05)]
    assert frames[-1]=='data: [DONE]\n\n' and '"usage"' in frames[1]


@pytest.mark.asyncio
async def test_stream_after_first_chunk_does_not_replay_on_route_timeout(route,monkeypatch):
    calls=[];closed=[]
    async def chunks(**kwargs):
        calls.append(True)
        try:
            yield 'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'
            await asyncio.Event().wait()
        finally:closed.append(True)
    monkeypatch.setattr(routing,'get_adapter',lambda _:NS(stream_chat=chunks,normalize_error=normalize_upstream_error))
    with pytest.raises(RouterException) as caught:await route.invoke(True)
    assert caught.value.category==Cat.TIMEOUT and len(calls)==1 and closed
