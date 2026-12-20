"""Admin-contract checks for fix90; all DB rows belong to the isolated pytest DB."""
import uuid
from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI
from pydantic import ValidationError
from sqlalchemy import select

from app.api.deps import get_current_admin
from app.api.admin import settings as settings_api, providers, credentials, proxies, logs, dashboard, models
from app.core.config import settings
from app.core.crypto import encrypt_secret, compute_fingerprint
from app.core.database import AsyncSessionLocal
from app.models.entities import Provider, ProviderCredential, DiscoveredModel, RequestLog
from app.schemas.entities import CredentialCreate, CredentialUpdate, ProviderCreate, RouterApiKeyCreate, RouterApiKeyUpdate, DiscoveredModelUpdate
from app.services.credential_service import CredentialService
from app.services.api_key_service import ApiKeyService
from app.services.model_discovery_service import ModelDiscoveryService


def app():
    a=FastAPI()
    for route in [settings_api.router,providers.router,credentials.router,proxies.router,logs.router,dashboard.router,models.router]:a.include_router(route,prefix='/api/admin')
    a.dependency_overrides[get_current_admin]=lambda:'synthetic-admin'
    return a


async def provider(db,auth_type='bearer',configuration=None):
    p=Provider(name='synthetic',slug='fix90-'+uuid.uuid4().hex,adapter_type='openai',base_url='https://fixture.invalid',auth_type=auth_type,configuration=configuration or {})
    db.add(p);await db.commit();await db.refresh(p);return p


async def credential(db,p):
    return await CredentialService.create_credential(db,CredentialCreate(provider_id=p.id,name='synthetic',api_key='synthetic-'+uuid.uuid4().hex,rpm_limit=5,tpm_limit=10,max_concurrency=2))


@pytest.mark.asyncio
@pytest.mark.parametrize('value,expected', [('false',False),(False,False),('true',True)])
async def test_p11_settings_boolean_contract(value,expected,monkeypatch):
    monkeypatch.setattr(settings,'LOG_REQUEST_CONTENT',True)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app()),base_url='http://fixture') as client:
        r=await client.post('/api/admin/settings',json={'log_request_content':value})
        assert r.status_code==200 and r.json()['log_request_content'] is expected
        bad=await client.post('/api/admin/settings',json={'log_request_content':{'not':'bool'}})
        assert bad.status_code==422 and settings.LOG_REQUEST_CONTENT is expected


@pytest.mark.asyncio
async def test_p32_key_read_preserves_empty_judge_allowlist():
    async with AsyncSessionLocal() as db:
        key=await ApiKeyService.create_key(db,RouterApiKeyCreate(name='synthetic',allowed_judges=[]))
        assert key.allowed_judges==[]
        again=await ApiKeyService.list_keys(db)
        assert next(k for k in again if k.id==key.id).allowed_judges==[]


@pytest.mark.asyncio
@pytest.mark.parametrize('raw',['','   ','no-key','none','empty','keyless'])
async def test_p43_bearer_rejects_blank_credentials_but_keyless_is_explicit(raw):
    async with AsyncSessionLocal() as db:
        p=await provider(db)
        with pytest.raises(ValueError):await CredentialService.create_credential(db,CredentialCreate(provider_id=p.id,name='synthetic',api_key=raw))
        existing=await credential(db,p)
        with pytest.raises(ValueError):await CredentialService.update_credential(db,existing.id,CredentialUpdate(api_key=raw))
        await db.rollback()
        none=await provider(db,auth_type='none')
        keyless=await CredentialService.create_credential(db,CredentialCreate(provider_id=none.id,name='synthetic-keyless',api_key=raw))
        assert keyless.masked_key=='(Keyless / No Auth)'


@pytest.mark.asyncio
async def test_p45_nullable_credential_limits_reset_only_when_present():
    async with AsyncSessionLocal() as db:
        p=await provider(db);c=await credential(db,p)
        kept=await CredentialService.update_credential(db,c.id,CredentialUpdate(name='renamed'))
        assert (kept.rpm_limit,kept.tpm_limit,kept.max_concurrency)==(5,10,2)
        cleared=await CredentialService.update_credential(db,c.id,CredentialUpdate(rpm_limit=None,tpm_limit=None,max_concurrency=None))
        assert (cleared.rpm_limit,cleared.tpm_limit,cleared.max_concurrency)==(None,None,None)


@pytest.mark.asyncio
async def test_p46_duplicate_provider_is409_and_rollback_keeps_session_usable():
    body={'name':'synthetic','slug':'fix90-'+uuid.uuid4().hex,'adapter_type':'openai','base_url':'https://fixture.invalid'}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app(),raise_app_exceptions=False),base_url='http://fixture') as client:
        assert (await client.post('/api/admin/providers',json=body)).status_code==201
        duplicate=await client.post('/api/admin/providers',json=body)
        assert duplicate.status_code==409
        assert (await client.get('/api/admin/providers')).status_code==200


@pytest.mark.asyncio
@pytest.mark.parametrize('path',['/api/admin/logs','/api/admin/logs/summary','/api/admin/dashboard/detailed-stats'])
async def test_p47_bad_log_date_rejected_instead_of_widening_query(path):
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app(),raise_app_exceptions=False),base_url='http://fixture') as client:
        r=await client.get(path,params={'start_date':'garbage-date'})
        assert r.status_code==422


@pytest.fixture
async def audit_client():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app()), base_url='http://fixture') as client:
        yield client


async def test_invalid_proxy_assignment_preserves_binding(audit_client):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
    proxy = await audit_client.post('/api/admin/proxies', json={'name':'local', 'host':'localhost', 'port':1080})
    proxy_id = proxy.json()['id']
    path = '/api/admin/credentials'
    payload = {'name':'fixture', 'provider_id':p.id, 'api_key':uuid.uuid4().hex, 'proxy_id':proxy_id}
    cid = (await audit_client.post(path, json=payload)).json()['id']
    bulk = path + '/bulk-assign-proxy'
    assert (await audit_client.post(bulk, json={'credential_ids':[cid]})).status_code == 422
    for bad in (-1, 0, False, 2**31, 2**64):
        data = {'proxy_id':bad}
        assert (await audit_client.put(f'{path}/{cid}', json=data)).status_code in (400, 422)
        assert (await audit_client.post(bulk, json={**data, 'credential_ids':[cid]})).status_code in (400, 422)
        assert (await audit_client.post(path, json={**payload, **data, 'api_key':uuid.uuid4().hex})).status_code in (400, 422)
    assert (await audit_client.put(f'{path}/{cid}', json={'notes':'ok'})).json()['proxy_id'] == proxy_id
    cleared = (await audit_client.put(f'{path}/{cid}', json={'proxy_id':None})).json()
    assert cleared['proxy_id'] is None and cleared['proxy_name'] is None
    assigned = (await audit_client.put(f'{path}/{cid}', json={'proxy_id':proxy_id})).json()
    assert (assigned['proxy_id'], assigned['proxy_name']) == (proxy_id, 'local')
    async with AsyncSessionLocal() as db:
        loaded = await CredentialService.get_credential(db, cid)
        assert loaded.proxy.id == proxy_id
        cleared, = await CredentialService.bulk_assign_proxy(db, [cid], None)
        assert cleared.proxy_id is None and cleared.proxy_name is None and loaded.proxy is None


async def test_key_edits_check_other_credentials(audit_client):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
        other = await credential(db, p)
    path = '/api/admin/credentials'
    key = uuid.uuid4().hex
    payload = {'provider_id':p.id, 'name':'first', 'api_key':key}
    cid = (await audit_client.post(path, json=payload)).json()['id']
    assert (await audit_client.put(f'{path}/{cid}', json={'api_key':key})).status_code == 200
    clash = await audit_client.put(f'{path}/{other.id}', json={'api_key':f' {key} '})
    assert clash.status_code == 400 and key not in clash.text
    async with AsyncSessionLocal() as db:
        row = await db.get(ProviderCredential, other.id)
        assert row.key_fingerprint != compute_fingerprint(key)
        # Simulate duplicates saved by an older version.
        row.key_fingerprint = compute_fingerprint(key)
        await db.commit()
    assert (await audit_client.post(path, json=payload)).status_code == 400


async def test_proxy_input_validation(audit_client):
    path = '/api/admin/proxies'
    good = {'name':'local', 'host':'localhost', 'port':1080}
    pid = (await audit_client.post(path, json=good)).json()['id']
    for change in ({'host':'  '}, {'host':'http://:90'}, {'host':'localhost:oops'}, {'port':70000}, {'port':0}):
        assert (await audit_client.post(path, json={**good, **change})).status_code == 422
        assert (await audit_client.put(f'{path}/{pid}', json=change)).status_code == 422
    saved = (await audit_client.put(f'{path}/{pid}', json={'name':'renamed'})).json()
    assert (saved['host'], saved['port']) == ('localhost', 1080)
    for raw in ('http://[', 'http://localhost:x', 'socks5://localhost:70000', 'http://localhost:0', ':80', 'localhost:no', 'u:p@localhost:bad'):
        assert (await audit_client.post(path+'/parse', json={'raw':raw})).status_code == 400
    parsed = await audit_client.post(path+'/parse', json={'raw':'socks5://[::1]:1080'})
    assert parsed.json()['host'] == '::1'
    for raw in ('localhost:1080', 'u:p@localhost:1080', 'localhost:1080:u:p', 'socks5://localhost'):
        result = await audit_client.post(path+'/parse', json={'raw':raw})
        assert (result.json()['host'], result.json()['port']) == ('localhost', 1080)
    from app.services.proxy_service import ProxyService
    assert await ProxyService.resolve_host_country('   ') == (None, None)


async def test_batch_temperature_rejects_invalid_without_clearing(audit_client):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
        model = await ModelDiscoveryService.add_model_manually(db, p.id, None, 'temp', '')
    path = '/api/admin/models/batch-update'
    ids = {'model_ids':[model.id]}
    assert (await audit_client.post(path, json={**ids, 'temperature':0.4})).status_code == 200
    for bad in (3, -0.1, 'bad', 'NaN', True):
        result = await audit_client.post(path, json={**ids, 'temperature':bad, 'enabled':False})
        assert result.status_code in (400, 422)
    assert (await audit_client.post(path, json={**ids, 'is_visible':True})).status_code == 200
    async with AsyncSessionLocal() as db:
        row = await db.get(DiscoveredModel, model.id)
        assert row.temperature == 0.4 and row.enabled
    assert (await audit_client.post(path, json={**ids, 'temperature':None})).status_code == 200
    async with AsyncSessionLocal() as db:
        assert (await db.get(DiscoveredModel, model.id)).temperature is None


async def test_analytics_last_calendar_bucket(audit_client):
    for step, size in [('hour', 24), ('day', 1)]:
        result = await audit_client.get('/api/admin/dashboard/detailed-stats', params={
            'start_date':'9999-12-31', 'end_date':'9999-12-31', 'granularity':step})
        assert result.status_code == 200 and len(result.json()['timeline']) == size
    wide = await audit_client.get('/api/admin/dashboard/detailed-stats', params={
        'start_date':'9998-01-01', 'end_date':'9999-12-31', 'granularity':'hour'})
    assert wide.status_code == 422


async def seed_audit_logs(rows):
    marker = 'backend-audit-' + uuid.uuid4().hex
    async with AsyncSessionLocal() as db:
        db.add_all([RequestLog(request_id=f'{marker}-{i}', requested_model=marker,
            created_at=timestamp, status=status, status_code=code, mode='JUDGE')
            for i, (timestamp, status, code) in enumerate(rows)])
        await db.commit()
    return marker


@pytest.mark.parametrize('period,hours', [('24h', 24), ('7d', 168), ('30d', 720)])
async def test_analytics_rolling_windows_include_current_bucket(audit_client, monkeypatch, period, hours):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2025, 3, 5, 10, 15, tzinfo=tz)

    monkeypatch.setattr('app.services.log_service.datetime', Clock)
    now = Clock.now(timezone.utc)
    marker = await seed_audit_logs([(now - timedelta(minutes=1), 'SUCCESS', 200),
        (now - timedelta(hours=hours), 'SUCCESS', 200),
        (now - timedelta(hours=hours, seconds=1), 'FAILED', 500)])
    res = await audit_client.get('/api/admin/dashboard/detailed-stats',
        params={'period': period, 'filter_type': 'model', 'filter_value': marker})
    assert res.status_code == 200
    data = res.json()
    assert data['summary']['total_requests'] == 2
    assert data['summary']['failed_requests'] == 0
    assert data['timeline'][-1]['requests'] == 1
    assert data['comparison']['requests_change_pct'] == 100


async def test_judge_fallback_statuses_are_successes_in_analytics_and_logs(audit_client):
    now = datetime.now(timezone.utc)
    marker = await seed_audit_logs([(now, status, 200) for status in
        ('SUCCESS', 'JUDGE_FALLBACK_SUCCESS', 'OVERFLOW_FALLBACK_SUCCESS')])
    res = await audit_client.get('/api/admin/dashboard/detailed-stats',
        params={'filter_type': 'model', 'filter_value': marker})
    assert res.status_code == 200
    summary = res.json()['summary']
    assert (summary['successful_requests'], summary['failed_requests'], summary['fallback_requests']) == (3, 0, 2)
    res = await audit_client.get('/api/admin/logs', params={'model': marker, 'has_fallback': True})
    assert {r['status'] for r in res.json()} == {'JUDGE_FALLBACK_SUCCESS', 'OVERFLOW_FALLBACK_SUCCESS'}
    assert res.headers['X-Total-Count'] == '2'
    res = await audit_client.get('/api/admin/logs/summary', params={'model': marker})
    assert res.json()['total_fallback_rescued'] == 2


async def test_log_ranges_normalize_equivalent_offsets(audit_client):
    marker = await seed_audit_logs([(datetime(2025, 3, 5, 10, tzinfo=timezone.utc), 'SUCCESS', 200)])
    for start, end in [('09:55:00Z', '10:05:00Z'), ('11:55:00+02:00', '12:05:00+02:00')]:
        params = {'model': marker, 'start_date': f'2025-03-05T{start}', 'end_date': f'2025-03-05T{end}'}
        res = await audit_client.get('/api/admin/logs', params=params)
        assert len(res.json()) == 1 and res.headers['X-Total-Count'] == '1'
        res = await audit_client.get('/api/admin/logs/summary', params=params)
        assert res.json()['total_requests'] == 1


@pytest.mark.parametrize('bound', ['start_date', 'end_date'])
async def test_analytics_applies_single_date_bound(audit_client, bound):
    old = datetime(2025, 3, 4, 12, tzinfo=timezone.utc)
    marker = await seed_audit_logs([(old, 'SUCCESS', 200), (old + timedelta(days=2), 'SUCCESS', 200)])
    res = await audit_client.get('/api/admin/dashboard/detailed-stats', params={bound: '2025-03-05',
        'filter_type': 'model', 'filter_value': marker})
    assert res.status_code == 200 and res.json()['summary']['total_requests'] == 1


@pytest.mark.parametrize('params', [{'limit':-1}, {'limit':0}, {'limit':501}, {'offset':-1}])
async def test_log_pagination_rejects_invalid_bounds(audit_client, params):
    assert (await audit_client.get('/api/admin/logs', params=params)).status_code == 422


@pytest.mark.parametrize('override', [{'provider_model_id':'  '}, {'provider_model_id':123},
    {'model_type':'unknown'}, {'context_length':-1}, {'max_output_tokens':-1}])
async def test_manual_model_rejects_invalid_input(audit_client, override):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
    res = await audit_client.post('/api/admin/models/manual',
        json={'provider_id': p.id, 'provider_model_id': 'example', **override})
    assert res.status_code == 422


async def test_manual_model_rejects_duplicate_in_same_scope(audit_client):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
        c = await credential(db, p)
    path = '/api/admin/models/manual'
    payload = {'provider_id': p.id, 'provider_model_id': 'example'}
    assert (await audit_client.post(path, json=payload)).status_code == 201
    duplicate = await audit_client.post(path, json={**payload, 'provider_model_id': f' {p.slug}/example '})
    assert duplicate.status_code == 409
    assert (await audit_client.post(path, json={**payload, 'credential_id': c.id})).status_code == 201


@pytest.mark.parametrize('bulk', [False, True])
async def test_model_type_edits_reset_jev_and_audio_metadata(audit_client, bulk):
    async with AsyncSessionLocal() as db:
        p = await provider(db)
        model = await ModelDiscoveryService.add_model_manually(db, p.id, None, 'example-voice', '', model_type='tts')
    for kind in ('jev', 'openai'):
        data = {'model_type': kind}
        if bulk:
            response = await audit_client.post('/api/admin/models/batch-update', json={**data, 'model_ids':[model.id]})
        else:
            response = await audit_client.put(f'/api/admin/models/{model.id}', json=data)
        assert response.status_code == 200
        async with AsyncSessionLocal() as db:
            saved = await ModelDiscoveryService.get_model_read(db, model.id)
        assert saved is not None
        expected = ['/chat/completions'] + (['/v1/systemone'] if kind == 'jev' else [])
        assert saved.supported_endpoints == expected
        assert saved.capabilities['system_one'] is (kind == 'jev')
        assert saved.capabilities['text_to_speech'] is False


@pytest.mark.asyncio
async def test_p48_manual_model_credential_belongs_to_provider():
    async with AsyncSessionLocal() as db:
        first=await provider(db);other=await provider(db);c=await credential(db,first)
        with pytest.raises(ValueError):await ModelDiscoveryService.add_model_manually(db,other.id,c.id,'foreign-model','synthetic')
        with pytest.raises(ValueError):await ModelDiscoveryService.add_model_manually(db,other.id,99999999,'missing-model','synthetic')
        result=await ModelDiscoveryService.add_model_manually(db,first.id,c.id,'correct-model','synthetic')
        assert result.provider_id==first.id and result.credential_id==c.id


@pytest.mark.asyncio
async def test_preference_endpoint_validation_preserves_current_selection():
    from app.services.provider_service import ProviderService
    async with AsyncSessionLocal() as db:
        own=await provider(db);other=await provider(db);c=await credential(db,own)
        first=DiscoveredModel(provider_id=own.id,provider_model_id='own',canonical_slug='fixture/own',display_name='Own')
        foreign=DiscoveredModel(provider_id=other.id,provider_model_id='foreign',canonical_slug='fixture/foreign',display_name='Foreign')
        db.add_all([first,foreign]);await db.commit()
        cid,mid,fid,pid,other_pid=c.id,first.id,foreign.id,own.id,other.id
        await CredentialService.set_model_preferences(db,cid,[mid])
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app(),raise_app_exceptions=False),base_url='http://fixture') as client:
        for credential_id,model_ids in [(cid,[fid]),(cid,[mid,mid]),(cid,[99999999]),(99999999,[mid])]:
            result=await client.post(f'/api/admin/credentials/{credential_id}/preferences',json={'model_ids':model_ids})
            assert result.status_code==400 and result.json()['detail']
            async with AsyncSessionLocal() as db:
                current=await CredentialService.get_credential(db,cid)
                assert [pref.model_id for pref in current.model_preferences]==[mid]
        assert (await client.post(f'/api/admin/credentials/{cid}/preferences',json={'model_ids':[]})).status_code==200
    async with AsyncSessionLocal() as db:
        assert not (await CredentialService.get_credential(db,cid)).model_preferences
        await ProviderService.delete_provider(db,pid)
        await ProviderService.delete_provider(db,other_pid)


@pytest.mark.parametrize('field',['input_price_per_1m','output_price_per_1m'])
def test_p50_pricing_nonnegative_finite_or_unknown(field):
    for value in [-1,float('nan'),float('inf')]:
        with pytest.raises(ValidationError):DiscoveredModelUpdate(**{field:value})
    assert getattr(DiscoveredModelUpdate(**{field:None}),field) is None
    assert getattr(DiscoveredModelUpdate(**{field:0}),field)==0


@pytest.mark.asyncio
async def test_p52_nullable_key_limits_reset_only_when_present():
    from datetime import datetime,timezone,timedelta
    async with AsyncSessionLocal() as db:
        key=await ApiKeyService.create_key(db,RouterApiKeyCreate(name='synthetic',rate_limit_rpm=5,rate_limit_tpm=10,request_limit=2,expiration_date=datetime.now(timezone.utc)+timedelta(hours=1)))
        kept=await ApiKeyService.update_key(db,key.id,RouterApiKeyUpdate(name='renamed'))
        assert (kept.rate_limit_rpm,kept.rate_limit_tpm,kept.request_limit)==(5,10,2) and kept.expiration_date
        cleared=await ApiKeyService.update_key(db,key.id,RouterApiKeyUpdate(rate_limit_rpm=None,rate_limit_tpm=None,request_limit=None,expiration_date=None))
        assert (cleared.rate_limit_rpm,cleared.rate_limit_tpm,cleared.request_limit,cleared.expiration_date)==(None,None,None,None)


@pytest.mark.asyncio
async def test_p53_zero_quota_denies_null_is_unlimited():
    async with AsyncSessionLocal() as db:
        denied=await ApiKeyService.create_key(db,RouterApiKeyCreate(name='zero',request_limit=0))
        valid,_,message=await ApiKeyService.authenticate_key(db,denied.raw_api_key)
        assert not valid and 'limit' in message.lower()
        allowed=await ApiKeyService.create_key(db,RouterApiKeyCreate(name='null',request_limit=None))
        assert (await ApiKeyService.authenticate_key(db,allowed.raw_api_key))[0]


@pytest.mark.asyncio
async def test_module_profile_settings_types_masks_and_ownership(monkeypatch, tmp_path):
    import json
    from app.api.admin import modules
    from app.core.crypto import decrypt_secret, mask_secret
    from app.modules.base import ModuleManifest
    from app.modules.loader import ModuleLoader, LoadedModule
    manifest = ModuleManifest.model_validate({'id':'fixture_web', 'name':'Fixture', 'version':'1.0',
        'fields':[{'key':'storage_state','label':'Storage','type':'password'}]})
    monkeypatch.setattr(ModuleLoader, '_modules', {'fixture_web':LoadedModule(manifest=manifest)})
    monkeypatch.setattr(ModuleLoader, '_adapters', {})
    monkeypatch.setattr(ModuleLoader, 'sync_with_db', AsyncMock(side_effect=AssertionError('GET must not sync files')))
    a=FastAPI();a.include_router(modules.router,prefix='/api/admin')
    a.dependency_overrides[get_current_admin]=lambda:'synthetic-admin'
    async with AsyncSessionLocal() as db:
        p=Provider(name='fixture',slug='module_fixture_web',adapter_type='custom_module',base_url='module://fixture_web',configuration={'module_id':'fixture_web'})
        db.add(p);await db.commit()
    state={'cookies':[], 'origins':[{'value':'original • state'}]}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=a),base_url='http://fixture') as client:
        body={'name':'fixture','fields':{'storage_state':state,'locale':'en','access_token':'synthetic-token-old-A'},'group_name':'group',
            'rpm_limit':5,'tpm_limit':50,'max_concurrency':2,'quota_rules':[{'period':'hour','requests':3}]}
        r=await client.post('/api/admin/modules/fixture_web/profiles',json=body)
        assert r.status_code==201
        ident=r.json()['id'];url=f'/api/admin/modules/fixture_web/profiles/{ident}'
        listed=(await client.get('/api/admin/modules/fixture_web/profiles')).json()[0]
        assert listed['group_name']=='group' and listed['quota_rules'][0]['requests']==3
        assert (listed['rpm_limit'],listed['tpm_limit'],listed['max_concurrency'])==(5,50,2)
        masked=listed['fields']['storage_state']
        assert masked==mask_secret(str(state))
        assert (await client.put(url,json={'fields':{'storage_state':masked,'locale':'ru'}})).status_code==200
        async with AsyncSessionLocal() as db:
            c=await db.get(ProviderCredential,ident)
            assert json.loads(decrypt_secret(c.encrypted_api_key))=={'storage_state':state,'locale':'ru','access_token':'synthetic-token-old-A'}
        stale_token=listed['fields']['access_token']
        async with AsyncSessionLocal() as db:
            c=await db.get(ProviderCredential,ident)
            values=json.loads(decrypt_secret(c.encrypted_api_key))
            values['access_token']='synthetic-token-new-B'
            await CredentialService.update_credential(db,ident,CredentialUpdate(api_key=json.dumps(values)))
        response=await client.put(url,json={'fields':{'access_token':stale_token,'locale':'unchanged'}})
        assert response.status_code==409
        async with AsyncSessionLocal() as db:
            assert json.loads(decrypt_secret((await db.get(ProviderCredential,ident)).encrypted_api_key))['access_token']=='synthetic-token-new-B'
        assert (await client.put(url,json={'fields':{},'notes':'settings-only'})).status_code==200
        async with AsyncSessionLocal() as db:
            legacy=await CredentialService.create_credential(db,CredentialCreate(provider_id=p.id,name='legacy',api_key='synthetic-legacy-secret'))
        listed_legacy=next(row for row in (await client.get('/api/admin/modules/fixture_web/profiles')).json() if row['id']==legacy.id)
        assert listed_legacy['fields']['api_key']==mask_secret('synthetic-legacy-secret')
        assert (await client.put(f'/api/admin/modules/fixture_web/profiles/{legacy.id}',json={'fields':{'api_key':'synthetic-replacement-secret'}})).status_code==200
        async with AsyncSessionLocal() as db:
            assert json.loads(decrypt_secret((await db.get(ProviderCredential,legacy.id)).encrypted_api_key))['api_key']=='synthetic-replacement-secret'
        changed={'cookies':[], 'origins':[{'value':'edited • state'}]}
        assert (await client.put(url,json={'fields':{'storage_state':changed},'rpm_limit':None})).status_code==200
        assert (await client.get('/api/admin/modules')).status_code==200
        async with AsyncSessionLocal() as db:
            c=await db.get(ProviderCredential,ident)
            assert json.loads(decrypt_secret(c.encrypted_api_key))['storage_state']==changed and c.rpm_limit is None
        for method,suffix,payload in [('put','',{'name':'wrong'}),('put','/notes',{'notes':'wrong'}),
                                      ('delete','',None),('post','/test',None),('post','/sync-models',None),('post','/export',None)]:
            response=await client.request(method,f'/api/admin/modules/foreign/profiles/{ident}'+suffix,json=payload)
            assert response.status_code==404
        assert (await client.put(url,json={'quota_rules':[{'scope':'profile','model':'route/foo','requests':1}]})).status_code==422
        async with AsyncSessionLocal() as db:
            c=await db.get(ProviderCredential,ident);c.encrypted_api_key='invalid-synthetic-ciphertext';await db.commit()
        response=await client.put(url,json={'fields':{'locale':'must-not-replace-secret'}})
        assert response.status_code==400
        async with AsyncSessionLocal() as db:
            assert (await db.get(ProviderCredential,ident)).encrypted_api_key=='invalid-synthetic-ciphertext'
            from app.services.provider_service import ProviderService
            await ProviderService.delete_provider(db,p.id)


@pytest.mark.asyncio
async def test_file_backed_token_callback_and_all_config_edits_survive_sync(monkeypatch, tmp_path):
    import json
    from app.core.crypto import decrypt_secret
    from app.modules.base import ModuleManifest
    from app.modules.loader import ModuleLoader, LoadedModule
    from app.modules.profile_loader import sync_profiles_from_disk
    manifest=ModuleManifest(id='codex_cli',name='Fixture Codex',version='1.0')
    monkeypatch.setattr(ModuleLoader,'_modules',{'codex_cli':LoadedModule(manifest=manifest)})
    monkeypatch.setattr(ModuleLoader,'_adapters',{})
    source=tmp_path/'codex_cli'/'account.json';source.parent.mkdir()
    payload={'module':'codex_cli','name':'file callback fixture','fields':{'access_token':'synthetic-old','refresh_token':'synthetic-old-refresh','auto_detect_local':False}}
    source.write_text(json.dumps(payload))
    async with AsyncSessionLocal() as db:
        p=Provider(name='fixture',slug='module_codex_cli',adapter_type='custom_module',base_url='module://codex_cli',configuration={'module_id':'codex_cli'})
        db.add(p);await db.commit()
        assert not (await sync_profiles_from_disk(db,tmp_path))['errors']
        c=(await db.scalars(select(ProviderCredential).where(ProviderCredential.provider_id==p.id))).one()
        ident=c.id
        configuration=CredentialService.module_runtime_configuration(p,c)
    await configuration['persist_credentials']({'access_token':'synthetic-new','refresh_token':'synthetic-new-refresh'})
    async with AsyncSessionLocal() as db:
        await sync_profiles_from_disk(db,tmp_path)
    async with AsyncSessionLocal() as db:
        c=await CredentialService.get_credential(db,ident)
        assert c is not None
        assert json.loads(decrypt_secret(c.encrypted_api_key))['refresh_token']=='synthetic-new-refresh'
        assert 'access_token' not in c.metadata_json
        await CredentialService.bulk_assign_group(db,[ident],'new group')
        await CredentialService.bulk_assign_proxy(db,[ident],None)
        await CredentialService.update_credential_notes(db,ident,'new notes')
        m=DiscoveredModel(provider_id=c.provider_id,provider_model_id='fixture',canonical_slug='codex_cli/fixture',display_name='fixture')
        db.add(m);await db.commit()
        await CredentialService.set_model_preferences(db,ident,[m.id])
        await sync_profiles_from_disk(db,tmp_path)
    async with AsyncSessionLocal() as db:
        c=await CredentialService.get_credential(db,ident)
        assert c is not None
        assert (c.group_name,c.notes)==('new group','new notes')
        assert len(c.model_preferences)==1
        assert json.loads(decrypt_secret(c.encrypted_api_key))['access_token']=='synthetic-new'
        from app.services.backup_service import BackupService
        backup = await BackupService.export_data(db, provider_ids=[c.provider_id], passphrase='synthetic-profile-backup-password')
        result = await BackupService.import_data(db, backup, 'synthetic-profile-backup-password',
            skip_duplicate_credentials=False, auto_discover_models=False)
        assert result['success'] and result['updated_credentials']==1
        await sync_profiles_from_disk(db,tmp_path)
    async with AsyncSessionLocal() as db:
        c=await CredentialService.get_credential(db,ident)
        assert c is not None and c.metadata_json['_file_db_owned']
        assert json.loads(decrypt_secret(c.encrypted_api_key))['refresh_token']=='synthetic-new-refresh'
        assert (c.group_name,c.notes)==('new group','new notes')
        from app.services.provider_service import ProviderService
        await ProviderService.delete_provider(db,c.provider_id)


@pytest.mark.asyncio
async def test_lingling_proxy_pool_crud_and_portable_roundtrip(monkeypatch, tmp_path):
    import json
    from app.api.admin import modules
    from app.core.crypto import decrypt_secret
    from app.modules.base import ModuleManifest
    from app.modules.loader import ModuleLoader, LoadedModule
    from app.modules.profile_loader import export_profile_to_file, sync_profiles_from_disk
    from app.models.entities import Proxy
    from app.services.backup_service import BackupService, decrypt_payload
    from app.services.proxy_service import ProxyService
    from app.services.provider_service import ProviderService
    manifest = ModuleManifest(id='lingling', name='Lingling fixture', version='1.0')
    monkeypatch.setattr(ModuleLoader, '_modules', {'lingling': LoadedModule(manifest=manifest)})
    monkeypatch.setattr(ModuleLoader, '_adapters', {})
    a = FastAPI(); a.include_router(modules.router, prefix='/api/admin')
    a.dependency_overrides[get_current_admin] = lambda: 'synthetic-admin'
    async with AsyncSessionLocal() as db:
        p = Provider(name='fixture', slug='module_lingling', adapter_type='custom_module',
                     base_url='module://lingling', configuration={'module_id': 'lingling'})
        one = Proxy(name='pool-first', scheme='socks5', host='one.invalid', port=1080,
                    enabled=True, encrypted_username=encrypt_secret('fixture-user'),
                    encrypted_password=encrypt_secret('fixture-password'))
        two = Proxy(name='pool-second', scheme='https', host='two.invalid', port=443, enabled=True)
        off = Proxy(name='pool-disabled', scheme='http', host='off.invalid', port=8080, enabled=False)
        db.add_all([p, one, two, off]); await db.commit()
        pid, ids, disabled_id = p.id, [two.id, one.id], off.id
    base = '/api/admin/modules/lingling/profiles'
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=a), base_url='http://fixture') as client:
        for invalid in ([True], [0], [99999999], [disabled_id], [ids[0], ids[0]], '1,2'):
            r = await client.post(base, json={'name':'bad', 'fields':{'transport_mode':'proxy', 'proxy_ids':invalid}})
            assert r.status_code == 422
        r = await client.post(base, json={'name':'pool', 'proxy_id':ids[1], 'fields':{
            'transport_mode':'proxy', 'proxy_policy':'priority', 'proxy_ids':ids}})
        assert r.status_code == 201
        cid = r.json()['id']
        listed = (await client.get(base)).json()[0]
        assert listed['fields']['proxy_ids'] == ids
        assert (await client.put(f'{base}/{cid}', json={'fields':{'proxy_ids':[disabled_id]}, 'notes':'must-not-save'})).status_code == 422
        assert (await client.get(base)).json()[0]['notes'] is None
        assert (await client.put(f'{base}/{cid}', json={'fields':{'proxy_policy':'balance'}})).status_code == 200
        assert (await client.get(base)).json()[0]['fields']['proxy_ids'] == ids
    async with AsyncSessionLocal() as db:
        urls = await ProxyService.resolve_proxy_pool(db, ids)
        assert urls[0] == 'https://two.invalid:443' and 'fixture-user:fixture-password@one.invalid:1080' in urls[1]
        backup = await BackupService.export_data(db, [pid], passphrase='synthetic-pool-backup-password')
        data = decrypt_payload(backup, 'synthetic-pool-backup-password')
        exported_fields = json.loads(data['credentials'][0]['api_key'])
        assert 'proxy_ids' not in exported_fields and len(exported_fields['proxy_refs']) == 2
        omitted = decrypt_payload(await BackupService.export_data(db, [pid], include_proxies=False,
            passphrase='synthetic-pool-backup-password'), 'synthetic-pool-backup-password')
        assert json.loads(omitted['credentials'][0]['api_key'])['proxy_ids'] == []
        out = await export_profile_to_file(db, cid, 'lingling', target_profiles_dir=tmp_path)
        document = json.loads(__import__('pathlib').Path(out['file_path']).read_text())
        assert 'proxy_ids' not in document['fields'] and len(document['fields']['proxy_refs']) == 2
        assert 'proxy_id' not in document and document['proxy_ref'] == {
            'scheme':'socks5', 'host':'one.invalid', 'port':1080}
        assert 'proxy_ref' not in document['fields']
        # Force different destination IDs without touching production storage.
        await ProviderService.delete_provider(db, pid)
        from sqlalchemy import delete
        await db.execute(delete(Proxy).where(Proxy.id.in_(ids + [disabled_id])))
        db.add_all([Proxy(id=ident, name=f'collision-{ident}', scheme='http',
                         host=f'collision-{ident}.invalid', port=8000) for ident in ids])
        db.add(Proxy(id=10000, name='unrelated', scheme='http', host='unrelated.invalid', port=8000))
        await db.commit()
        result = await BackupService.import_data(db, backup, 'synthetic-pool-backup-password', auto_discover_models=False)
        assert result['success'] and result['imported_credentials'] == 1
        c = (await db.scalars(select(ProviderCredential).join(Provider).where(Provider.slug=='module_lingling'))).one()
        fields = json.loads(decrypt_secret(c.encrypted_api_key))
        assert fields['proxy_ids'] != ids and len(fields['proxy_ids']) == 2 and 'proxy_refs' not in fields
        assert await ProxyService.resolve_proxy_pool(db, fields['proxy_ids']) == urls
        # A portable disk export resolves those same endpoints, not old numeric IDs.
        result = await sync_profiles_from_disk(db, tmp_path)
        assert not result['errors']
        await db.refresh(c)
        assert json.loads(decrypt_secret(c.encrypted_api_key))['proxy_ids'] == fields['proxy_ids']
        destination_id = fields['proxy_ids'][1]
        assert c.proxy_id == destination_id and c.proxy_id != ids[1]
        assert ProxyService.build_proxy_url(await db.get(Proxy, c.proxy_id)) == urls[1]
        path = __import__('pathlib').Path(out['file_path'])
        original_secret, original_proxy = c.encrypted_api_key, c.proxy_id
        count = len((await db.scalars(select(ProviderCredential).where(ProviderCredential.provider_id == c.provider_id))).all())
        # Source IDs collide with unrelated destination endpoints: reject both
        # updates and creates without partially saving credentials or controls.
        for name in ('pool', 'rejected-new'):
            for numeric in ('proxy_id', 'proxy_ids'):
                invalid = json.loads(json.dumps(document))
                invalid.update(name=name, notes='must-not-save', priority=9)
                if numeric == 'proxy_id':
                    invalid.pop('proxy_ref')
                    invalid['proxy_id'] = ids[1]
                else:
                    invalid['fields'].pop('proxy_refs')
                    invalid['fields']['proxy_ids'] = ids
                path.write_text(json.dumps(invalid))
                result = await sync_profiles_from_disk(db, tmp_path)
                assert result['errors'] and result['created'] == result['updated'] == 0
                await db.refresh(c)
                assert (c.encrypted_api_key, c.proxy_id, c.notes, c.priority) == (original_secret, original_proxy, None, 1)
                assert len((await db.scalars(select(ProviderCredential).where(ProviderCredential.provider_id == c.provider_id))).all()) == count
        invalid = json.loads(json.dumps(document))
        invalid.update(notes='must-not-save', proxy_ref={'scheme':'http', 'host':'missing.invalid', 'port':8080})
        path.write_text(json.dumps(invalid))
        result = await sync_profiles_from_disk(db, tmp_path)
        assert result['errors'] and result['updated'] == 0
        await db.refresh(c)
        assert (c.encrypted_api_key, c.proxy_id, c.notes) == (original_secret, original_proxy, None)
        # Old Tor files omit proxy controls; omission preserves the DB setting,
        # while an explicit null clears it (and is exported as null).
        old = {'module':'lingling', 'name':'pool', 'fields':{'transport_mode':'tor'}}
        path.write_text(json.dumps(old))
        result = await sync_profiles_from_disk(db, tmp_path)
        assert not result['errors']
        await db.refresh(c)
        assert c.proxy_id == destination_id
        old['proxy_ref'] = None
        path.write_text(json.dumps(old))
        result = await sync_profiles_from_disk(db, tmp_path)
        assert not result['errors']
        await db.refresh(c)
        assert c.proxy_id is None
        exported = await export_profile_to_file(db, c.id, 'lingling', target_profiles_dir=tmp_path)
        cleared = json.loads(__import__('pathlib').Path(exported['file_path']).read_text())
        assert cleared['proxy_ref'] is None and 'proxy_id' not in cleared
        (path.parent / 'old-tor.json').write_text(json.dumps({'module':'lingling', 'name':'old-tor', 'fields':{'transport_mode':'tor'}}))
        result = await sync_profiles_from_disk(db, tmp_path)
        assert not result['errors'] and result['created'] == 1
        old_tor = await db.scalar(select(ProviderCredential).where(ProviderCredential.provider_id == c.provider_id, ProviderCredential.name == 'old-tor'))
        assert old_tor.proxy_id is None
        old_tor.encrypted_api_key = encrypt_secret(json.dumps({'transport_mode':'tor', 'proxy_ids':[99999999]}))
        await db.commit()
        exported = await export_profile_to_file(db, old_tor.id, 'lingling', target_profiles_dir=tmp_path)
        dormant = json.loads(__import__('pathlib').Path(exported['file_path']).read_text())
        assert 'proxy_ids' not in dormant['fields'] and dormant['fields']['proxy_refs'] == []
        assert dormant['proxy_ref'] is None
        await ProviderService.delete_provider(db, c.provider_id)
        await db.execute(delete(Proxy).where((Proxy.id >= 10000) | Proxy.id.in_(ids))); await db.commit()
