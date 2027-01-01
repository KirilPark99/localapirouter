import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import select

from app.api.deps import get_inference_key_dep
from app.api.v1.router import router
from app.core.database import AsyncSessionLocal
from app.models.entities import RequestLog, RouterApiKey
from app.schemas.entities import RouterApiKeyCreate
from app.services.api_key_service import ApiKeyService
from app.services.usage_service import usage_summary


@pytest.mark.asyncio
async def test_usage_aggregates_only_own_key_and_valid_period():
    async with AsyncSessionLocal() as db:
        key = await ApiKeyService.get_key(db, (await ApiKeyService.create_key(db, RouterApiKeyCreate(name="u-" + uuid4().hex))).id)
        other = await ApiKeyService.create_key(db, RouterApiKeyCreate(name="o-" + uuid4().hex))
        now = datetime.now(timezone.utc)
        async def log(key_id, status, usage, mode="DIRECT"):
            db.add(RequestLog(request_id="r-" + uuid4().hex, router_key_id=key_id, requested_model="m", mode=mode,
                              status=status, status_code=200, input_tokens=usage[0], output_tokens=usage[1], cached_tokens=usage[2],
                              estimated_cost_usd=usage[3], created_at=now - timedelta(minutes=1)))
        await log(key.id, "SUCCESS", (10, 4, 0, 0.5))
        await log(key.id, "CACHE", (8, 2, 6, 0.1))
        await log(key.id, "FAILED", (2, 0, 0, 0.0))
        await log(other.id, "SUCCESS", (99, 99, 0, 9.0))
        db.add(RequestLog(request_id="r-" + uuid4().hex, router_key_id=key.id, requested_model="m", mode="DIRECT",
                          status="SUCCESS", status_code=200, created_at=now - timedelta(days=3)))
        await db.commit()
        start, end = (now - timedelta(hours=1)).isoformat(), (now + timedelta(minutes=1)).isoformat()
        summary = await usage_summary(db, key.id, start, end)
        assert summary["requests"]["total"] == 3
        assert summary["requests"]["succeeded"] == 1
        assert summary["requests"]["failed"] == 1
        assert summary["requests"]["cache_hits"] == 1
        assert summary["tokens"]["input"] == 12 and summary["tokens"]["output"] == 4
        assert summary["cache"]["cached_tokens"] == 0  # cache row token costs not billed as generation tokens
        assert summary["estimated_cost_usd"] == pytest.approx(0.5)

        # Real cache row written by router (mode="CACHE", status="SUCCESS") counts as cache hit, not success.
        db.add(RequestLog(request_id="r-realcache", router_key_id=key.id, requested_model="m", mode="CACHE",
                          status="SUCCESS", status_code=200, input_tokens=0, output_tokens=0, created_at=now - timedelta(minutes=1)))
        # Child row (e.g. judge child) of an existing root request is not counted twice.
        root_id = (await db.scalars(__import__("sqlalchemy").select(RequestLog.request_id).where(
            RequestLog.router_key_id == key.id, RequestLog.mode == "DIRECT", RequestLog.status == "SUCCESS"))).first()
        db.add(RequestLog(request_id=root_id + "_judge", router_key_id=key.id, requested_model="m", mode="DIRECT",
                          status="SUCCESS", status_code=200, input_tokens=50, output_tokens=50, created_at=now - timedelta(minutes=1)))
        await db.commit()
        summary2 = await usage_summary(db, key.id, start, end)
        assert summary2["requests"]["cache_hits"] == 2
        assert summary2["requests"]["succeeded"] == 1
        assert summary2["tokens"]["input"] == 12
        with pytest.raises(ValueError):
            await usage_summary(db, key.id, end, start)
        with pytest.raises(ValueError):
            await usage_summary(db, key.id, "2026-01-01T00:00:00", end)
        with pytest.raises(ValueError):
            await usage_summary(db, key.id, (now - timedelta(days=400)).isoformat(), end)
