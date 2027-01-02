from uuid import uuid4

import pytest

from app.core.database import AsyncSessionLocal
from app.core.crypto import encrypt_secret
from app.models.entities import Provider, ProviderCredential, RequestLog
from app.services.log_service import LogService
from app.services.provider_health_service import provider_health


@pytest.mark.asyncio
async def test_health_and_log_filters_follow_the_same_attempt():
    tag = uuid4().hex
    async with AsyncSessionLocal() as db:
        a, b = [Provider(name=f'{tag}-{n}', slug=uuid4().hex, adapter_type='openai',
                         base_url='https://example.invalid', configuration={}) for n in ('a', 'b')]
        db.add_all([a, b])
        await db.flush()
        x, y = [ProviderCredential(provider_id=p.id, name=uuid4().hex,
                                    encrypted_api_key=encrypt_secret('fixture'), key_fingerprint=uuid4().hex,
                                    masked_key='*') for p in (a, b)]
        db.add_all([x, y])
        await db.flush()
        first = {'provider': a.name, 'provider_id': a.id, 'credential_id': x.id,
                 'model': tag + '-first', 'status': 'FAILED', 'upstream_status': 429, 'stream': True}
        last = {'provider': b.name, 'provider_id': b.id, 'credential_id': y.id,
                'model': tag + '-last', 'status': 'SUCCESS', 'upstream_status': 200, 'stream': False}
        db.add_all([
            RequestLog(request_id=tag, requested_model=tag, upstream_model=last['model'], mode='PRIORITY',
                       status='FALLBACK_SUCCESS', status_code=200, resolved_provider_id=b.id,
                       resolved_credential_id=y.id, metadata_json={'stream': False, 'telemetry': {'dispatches': [first, last]}}),
            RequestLog(request_id=tag + '-legacy', requested_model=tag + '-legacy', mode='DIRECT',
                       status='OVERFLOW_FALLBACK_SUCCESS', status_code=200, resolved_provider_id=b.id,
                       resolved_credential_id=y.id, metadata_json={'stream': True, 'telemetry': {
                           'dispatches': [{'model': tag + '-legacy', 'status': 'SUCCESS'}]}}),
            RequestLog(request_id=tag + '-cancel', requested_model=tag + '-cancel', mode='DIRECT',
                       status='CANCELLED', status_code=499, resolved_provider_id=b.id,
                       resolved_credential_id=y.id, metadata_json={'telemetry': {'dispatches': [
                           {**last, 'model': tag + '-cancel', 'status': 'CANCELLED'}]}}),
        ])
        await db.commit()

        failed = await provider_health(db, credential_id=x.id)
        group = next(g for g in failed['groups'] if g['model'] == first['model'])
        assert (group['attempts'], group['rate_limited'], group['requests'], group['succeeded']) == (1, 1, 0, 0)
        assert failed['totals']['cache_hits'] == 0
        legacy = await provider_health(db, provider_id=b.id, credential_id=y.id, model=tag + '-legacy', protocol='stream')
        assert legacy['totals']['succeeded'] == 1
        assert legacy['groups'][0]['timeline'].count(1.0) == 1
        cancelled = await provider_health(db, model=tag + '-cancel')
        assert cancelled['totals']['cancelled'] == cancelled['groups'][0]['cancelled'] == 1

        filters = dict(credential_id=x.id, provider_id=a.id, model=first['model'], status_code=429)
        assert [r.request_id for r in await LogService.list_logs(db, **filters)] == [tag]
        assert await LogService.count_logs(db, **filters) == 1
        assert await LogService.count_logs(db, **filters, is_stream=True) == 1
        assert await LogService.count_logs(db, **filters, is_stream=False) == 0
        assert await LogService.count_logs(db, provider_id=a.id, model=first['model'], is_stream=True) == 1
        assert await LogService.count_logs(db, model=tag + '-legacy', is_stream=True) == 1
        assert (await LogService.get_logs_summary(db, **filters)).total_requests == 1
        assert await LogService.count_logs(db, **{**filters, 'model': last['model']}) == 0
        assert await LogService.count_logs(db, search=tag, status_code=429) == 0
