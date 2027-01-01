from datetime import datetime, timedelta, timezone
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from app.core import circuit_breaker as breaker
from app.core.crypto import encrypt_secret
from app.core.database import AsyncSessionLocal
from app.core.errors import ErrorCategory
from app.models.entities import Provider, ProviderCredential
from app.services import credential_service as service
from app.schemas.entities import CredentialUpdate


@pytest.mark.asyncio
async def test_probe_rotation_and_restart(monkeypatch):
    class Clock(datetime):
        current = datetime(2026, 1, 1, tzinfo=timezone.utc)

        @classmethod
        def now(cls, tz=None):
            return cls.current

    monkeypatch.setattr(breaker, 'datetime', Clock)
    cb = breaker.CircuitBreaker()
    monkeypatch.setattr(service, 'circuit_breaker', cb)
    adapter = AsyncMock()
    adapter.validate_credentials.return_value = (True, 'ok', 1)
    monkeypatch.setattr(service, 'get_adapter', lambda _: adapter)
    api = service.CredentialService
    async with AsyncSessionLocal() as db:
        p = Provider(name='test', slug=uuid4().hex, adapter_type='custom_module',
                     base_url='https://fixture.invalid', configuration={'module_id': 'kimi_web'})
        db.add(p)
        await db.flush()
        profiles = [ProviderCredential(provider_id=p.id, name=name, encrypted_api_key=encrypt_secret('{}'),
                                      key_fingerprint=uuid4().hex, masked_key='test') for name in 'abc']
        db.add_all(profiles)
        await db.commit()
        a, b, c = (item.id for item in profiles)
        await cb.restore(db)
        cb.record_failure(b, ErrorCategory.RATE_LIMIT, 1, quota_project='projects/123')
        cb.record_failure(a, ErrorCategory.RATE_LIMIT, 300, 'private', 'A', quota_project='projects/123',
                          quota_limits=[{'scope':'project','retry_after':60}, {'scope':'model','retry_after':300}])
        await cb.flush()
        Clock.current += timedelta(seconds=45)
        cb.record_failure(a, ErrorCategory.RATE_LIMIT, 5, model_id='A')
        cb.record_failure(a, ErrorCategory.AUTH_ERROR)
        await cb.flush()
        assert (await api.test_credential(db, a)).success
        assert cb.availability_error(a, 'B').retry_after == 15
        assert cb.availability_error(b, 'A').retry_after == 15
        assert cb.is_available(c, 'A')[0]
        await api.update_credential(db, a, CredentialUpdate(api_key='{"access_token":"new"}'))
        Clock.current += timedelta(seconds=30)
        fresh = breaker.CircuitBreaker()
        await fresh.restore(db)
        assert fresh.availability_error(a, 'A').retry_after == 225
        assert fresh.is_available(a, 'B')[0] and fresh.is_available(b, 'A')[0]
        assert fresh.get_status(a)['last_generation_at'] is None
        Clock.current += timedelta(seconds=225)
        assert fresh.is_available(a, 'A')[0]
        fresh.record_success(a, 'A')
        fresh.record_failure(a, ErrorCategory.RATE_LIMIT, 123, quota_scope='credential')
        await fresh.flush()
        monkeypatch.setattr(service, 'circuit_breaker', fresh)
        await api.reset_circuit_breaker(db, a)
        await cb.restore(db)
        assert cb.is_available(a, 'B')[0]
        assert cb.get_status(a)['last_generation_at'] == Clock.current
