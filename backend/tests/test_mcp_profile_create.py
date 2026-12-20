"""Module profile creation via MCP: synthetic HTTP and isolated admin API only."""
import json
from pathlib import Path
import uuid

import httpx
import pytest

pytest.importorskip('mcp')
from mcp.shared.memory import create_connected_server_and_client_session
from app.mcp_server import create_server

TOKEN = 'synthetic-admin-session'
SECRET = 'opaque-synthetic-key-never-return'
BASE = {'module_id':'fixture', 'name':'New profile', 'fields':{'api_key':SECRET}, 'proxy_id':7}


def module():
    return {'manifest':{'id':'fixture','name':'Fixture','version':'1','fields':[
        {'key':'api_key','label':'API key','type':'password','required':True,'default':SECRET},
        {'key':'settings','label':'Settings','type':'textarea','required':False,'default':SECRET}]},'status':'ready'}


def profile():
    return {'id':19,'module_id':'fixture','name':'New profile','enabled':True,
            'status':'HEALTHY','priority':1,'weight':1,'proxy_id':7,
            'fields':{'api_key':SECRET},'notes':SECRET,'encrypted_api_key':SECRET}


def server(handler, enabled=True):
    return create_server(base_url='http://127.0.0.1:8000',token=TOKEN,
                         transport=httpx.MockTransport(handler),enable_profile_create=enabled)


def responder(calls):
    def handle(req):
        calls.append(req)
        assert req.headers['Authorization'] == 'Bearer '+TOKEN
        if req.url.path == '/api/admin/modules': return httpx.Response(200,json=[module()])
        if req.url.path == '/api/admin/proxies':
            assert req.url.params['resolve_country']=='false'
            return httpx.Response(200,json=[{'id':7,'enabled':True}])
        if req.method=='POST': return httpx.Response(201,json=profile())
        return httpx.Response(200,json=[profile()])
    return handle


@pytest.mark.asyncio
async def test_creation_is_separate_opt_in(monkeypatch):
    monkeypatch.delenv('MYAIROUTER_ENABLE_PROFILE_CREATE',raising=False)
    ordinary=create_server(base_url='http://127.0.0.1:8000',token=TOKEN)
    async with create_connected_server_and_client_session(ordinary) as client:
        tools={t.name for t in (await client.list_tools()).tools}
        assert 'create_module_profile' not in tools and len(tools)==9
    monkeypatch.setenv('MYAIROUTER_ENABLE_PROFILE_CREATE','1')
    enabled=create_server(base_url='http://127.0.0.1:8000',token=TOKEN)
    async with create_connected_server_and_client_session(enabled) as client:
        tools={t.name:t for t in (await client.list_tools()).tools}
        assert len(tools)==11 and {'create_module_profile','get_module_profile_schema'} <= tools.keys()
        assert tools['create_module_profile'].annotations.readOnlyHint is False
        assert tools['create_module_profile'].annotations.idempotentHint is False
        assert tools['get_module_profile_schema'].annotations.readOnlyHint is True
        assert tools['create_module_profile'].outputSchema


@pytest.mark.asyncio
async def test_schema_and_create_use_existing_api_then_verify_readback():
    calls=[]
    async with create_connected_server_and_client_session(server(responder(calls))) as client:
        schema=await client.call_tool('get_module_profile_schema',{'module_id':'fixture'})
        assert not schema.isError, schema
        assert SECRET not in schema.model_dump_json() and 'default' not in schema.model_dump_json()
        assert schema.structuredContent['fields'][0]['key']=='api_key'
        made=await client.call_tool('create_module_profile',BASE)
        assert not made.isError, made
        assert made.structuredContent['id']==19 and made.structuredContent['proxy_id']==7
        assert SECRET not in made.model_dump_json() and 'fields' not in made.structuredContent
    writes=[r for r in calls if r.method=='POST']
    assert len(writes)==1 and writes[0].url.path=='/api/admin/modules/fixture/profiles'
    body=json.loads(writes[0].content)
    assert body['fields']==BASE['fields'] and body['name']=='New profile' and body['proxy_id']==7
    assert calls[-1].method=='GET' and calls[-1].url.path=='/api/admin/modules/fixture/profiles'


@pytest.mark.asyncio
@pytest.mark.parametrize('change',[
    {'module_id':'../bad'}, {'name':''}, {'name':'   '}, {'proxy_id':True}, {'proxy_id':0},
    {'priority':0}, {'weight':101}, {'rpm_limit':0}, {'fields':SECRET},
    {'fields':{'_login_proxy_pin':SECRET}}, {'fields':{'unknown':SECRET}},
    {'fields':{}}, {'fields':{'api_key':None}}, {'fields':{'api_key':''}},
    {'profile_id':1}, {'fields':{'api_key':SECRET,'settings':float('inf')}},
])
async def test_invalid_input_never_writes_or_echoes_secrets(change,caplog):
    calls=[]
    async with create_connected_server_and_client_session(server(responder(calls))) as client:
        # JSON wire cannot encode infinity; this case reaches the callable directly below.
        if isinstance(change.get('fields'),dict) and change['fields'].get('settings')==float('inf'):
            tool=server(responder(calls))._tool_manager.get_tool('create_module_profile')
            from mcp.server.fastmcp.exceptions import ToolError
            with pytest.raises(ToolError):
                await tool.fn(None,**{**BASE,**change})
        else:
            result=await client.call_tool('create_module_profile',{**BASE,**change})
            assert result.isError
            assert SECRET not in result.model_dump_json()
    assert not any(r.method=='POST' for r in calls)
    assert SECRET not in caplog.text


@pytest.mark.asyncio
async def test_missing_arguments_do_not_echo_other_secret_fields(caplog):
    calls=[]
    async with create_connected_server_and_client_session(server(responder(calls))) as client:
        for missing in ('name','module_id','proxy_id','fields'):
            result=await client.call_tool('create_module_profile',{k:v for k,v in BASE.items() if k!=missing})
            assert result.isError and SECRET not in result.model_dump_json()
    assert SECRET not in caplog.text and calls==[]


@pytest.mark.asyncio
@pytest.mark.parametrize('failure',['disabled_proxy','missing_proxy','not_ready','unknown_module','rejected','redirect','readback_missing','readback_mismatch'])
async def test_failed_preflight_or_ambiguous_write_is_not_retried(failure):
    calls=[]
    normal=responder(calls)
    def handle(req):
        if req.url.path=='/api/admin/modules':
            row=module()
            if failure=='not_ready': row['status']='error'
            if failure=='unknown_module': return httpx.Response(200,json=[])
            return httpx.Response(200,json=[row])
        if req.url.path=='/api/admin/proxies':
            if failure=='missing_proxy': return httpx.Response(200,json=[])
            if failure=='disabled_proxy': return httpx.Response(200,json=[{'id':7,'enabled':False}])
        if req.method=='POST' and failure in ('rejected','redirect'):
            calls.append(req)
            return httpx.Response(422 if failure=='rejected' else 307,json={'detail':SECRET},headers={'Location':'https://evil.invalid'})
        if req.method=='GET' and req.url.path.endswith('/profiles'):
            if failure=='readback_missing': return httpx.Response(200,json=[])
            if failure=='readback_mismatch': return httpx.Response(200,json=[{**profile(),'proxy_id':None}])
        return normal(req)
    async with create_connected_server_and_client_session(server(handle)) as client:
        result=await client.call_tool('create_module_profile',BASE)
        assert result.isError and SECRET not in result.model_dump_json()
    assert sum(r.method=='POST' for r in calls)==int(failure in ('rejected','redirect','readback_missing','readback_mismatch'))


@pytest.mark.asyncio
async def test_create_policy_allows_only_exact_profile_post_paths():
    from inspect import getclosurevars
    from mcp.server.fastmcp.exceptions import ToolError
    calls=[]
    for enabled in (False,True):
        srv=server(responder(calls),enabled)
        request=getclosurevars(srv._tool_manager.get_tool('project_status').fn).nonlocals['get']
        pairs=[('PUT','/api/admin/modules/fixture/profiles/19'),('DELETE','/api/admin/modules/fixture/profiles/19'),
               ('POST','/api/admin/credentials'),('POST','/api/admin/modules/reload'),
               ('POST','/api/admin/modules/fixture/profiles/19/test'),
               ('POST','/api/admin/modules/../profiles'),('POST','https://evil.invalid/profiles')]
        if not enabled:pairs.append(('POST','/api/admin/modules/fixture/profiles'))
        for method,path in pairs:
            with pytest.raises(ToolError,match='not allowed'):
                await request(None,path,method=method)
    assert calls==[]


@pytest.mark.asyncio
async def test_oversized_credentials_fail_before_http():
    calls=[]
    async with create_connected_server_and_client_session(server(responder(calls))) as client:
        result=await client.call_tool('create_module_profile',{**BASE,'fields':{'api_key':SECRET*(100_000)}})
        assert result.isError and SECRET not in result.model_dump_json()
    assert calls==[]


@pytest.mark.asyncio
async def test_real_stdio_profile_creation_protocol_and_readback():
    import os
    import sys
    import threading
    from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
    from mcp import ClientSession,StdioServerParameters
    from mcp.client.stdio import stdio_client
    requests=[]
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            assert self.headers['Authorization']=='Bearer '+TOKEN
            requests.append(('GET',self.path))
            data=[module()] if self.path=='/api/admin/modules' else [{'id':7,'enabled':True}] if self.path.startswith('/api/admin/proxies') else [profile()]
            self.reply(data,200)
        def do_POST(self):
            assert self.path=='/api/admin/modules/fixture/profiles'
            assert self.headers['Authorization']=='Bearer '+TOKEN
            body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
            assert body['fields']==BASE['fields']
            requests.append(('POST',self.path));self.reply(profile(),201)
        def reply(self,data,status):
            payload=json.dumps(data).encode()
            self.send_response(status);self.send_header('Content-Type','application/json')
            self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
        def log_message(self,*_):pass
    backend=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    thread=threading.Thread(target=backend.serve_forever,daemon=True);thread.start()
    env={k:v for k,v in os.environ.items() if k in ('HOME','PATH','LANG','TMPDIR')}
    env.update(MYAIROUTER_URL=f'http://127.0.0.1:{backend.server_port}',MYAIROUTER_ADMIN_TOKEN=TOKEN,
               MYAIROUTER_ENABLE_PROFILE_CREATE='1',PYTHONDONTWRITEBYTECODE='1')
    params=StdioServerParameters(command=str(Path(sys.executable).parent/'myairouter-mcp'),cwd=str(Path.home()),env=env)
    try:
        async with stdio_client(params) as (read,write):
            async with ClientSession(read,write) as client:
                await client.initialize()
                tools={t.name for t in (await client.list_tools()).tools}
                assert len(tools)==11 and 'create_module_profile' in tools
                result=await client.call_tool('create_module_profile',BASE)
                assert not result.isError and result.structuredContent['id']==19
                assert SECRET not in result.model_dump_json()
    finally:
        backend.shutdown();backend.server_close();thread.join(timeout=5)
    assert not thread.is_alive()
    assert sum(method=='POST' for method,_ in requests)==1
    assert requests[-1]==('GET','/api/admin/modules/fixture/profiles')


@pytest.mark.asyncio
async def test_actual_admin_api_encrypts_and_rereads_synthetic_module_profile(monkeypatch):
    from conftest import TEST_DB_PATH
    from fastapi import FastAPI
    from sqlalchemy import select, delete
    from app.api.admin.modules import router
    from app.api.admin.proxies import router as proxies_router
    from app.core.config import settings
    from app.core.crypto import decrypt_secret
    from app.core.database import AsyncSessionLocal,engine
    from app.models.entities import Provider,ProviderCredential,Proxy
    from app.modules.loader import ModuleLoader,LoadedModule
    from app.modules.base import ModuleManifest
    from app.services.auth_service import AuthService
    assert Path(engine.url.database).resolve()==Path(TEST_DB_PATH).resolve()
    assert Path(AsyncSessionLocal.kw['bind'].url.database).resolve()==Path(TEST_DB_PATH).resolve()
    mid='mcp_create_'+uuid.uuid4().hex[:8]
    manifest=ModuleManifest(id=mid,name='Fixture',fields=[{'key':'api_key','label':'Key','type':'password'},
                                                       {'key':'settings','label':'Settings','type':'textarea','required':False}])
    monkeypatch.setattr(ModuleLoader,'_modules',{mid:LoadedModule(manifest=manifest)})
    async with AsyncSessionLocal() as db:
        provider=Provider(name='Fixture',slug='module_'+mid,adapter_type='custom_module',base_url='module://'+mid)
        proxy=Proxy(name='Fixture',scheme='http',host='unit.invalid',port=3128,enabled=True)
        db.add_all([provider,proxy]);await db.commit();pid,px=provider.id,proxy.id
    app=FastAPI();app.include_router(router,prefix='/api/admin');app.include_router(proxies_router,prefix='/api/admin')
    token=AuthService.create_access_token(settings.ADMIN_USERNAME)
    srv=create_server(base_url='http://127.0.0.1:8000',token=token,transport=httpx.ASGITransport(app=app),enable_profile_create=True)
    try:
        async with create_connected_server_and_client_session(srv) as client:
            schema=await client.call_tool('get_module_profile_schema',{'module_id':mid})
            assert not schema.isError
            for selected_proxy in (px,None):
                made=await client.call_tool('create_module_profile',{'module_id':mid,'name':'Fixture profile','proxy_id':selected_proxy,
                    'fields':{'api_key':SECRET,'settings':{'nested':[1,True,'value']}},'priority':2,'weight':3,'rpm_limit':4})
                assert not made.isError, made
                assert SECRET not in made.model_dump_json() and token not in made.model_dump_json()
                async with AsyncSessionLocal() as db:
                    cred=await db.get(ProviderCredential,made.structuredContent['id'])
                    assert cred.proxy_id==selected_proxy and cred.priority==2 and cred.weight==3 and cred.rpm_limit==4
                    assert SECRET not in cred.encrypted_api_key and not cred.metadata_json
                    assert json.loads(decrypt_secret(cred.encrypted_api_key))=={'api_key':SECRET,'settings':{'nested':[1,True,'value']}}
    finally:
        async with AsyncSessionLocal() as db:
            await db.execute(delete(ProviderCredential).where(ProviderCredential.provider_id==pid))
            await db.execute(delete(Provider).where(Provider.id==pid));await db.execute(delete(Proxy).where(Proxy.id==px));await db.commit()
