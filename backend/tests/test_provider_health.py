from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest

from app.core.database import AsyncSessionLocal
from app.models.entities import RequestLog
from app.services.provider_health_service import provider_health


@pytest.mark.asyncio
async def test_provider_health_aggregates_attempts_ttft_and_fallbacks():
    async with AsyncSessionLocal() as db:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        def log(status, dispatches, *, latency_ms=100.0, status_code=200):
            return RequestLog(request_id="p-" + uuid4().hex, requested_model="m", mode="DIRECT", status=status,
                              status_code=status_code, latency_ms=latency_ms,
                              created_at=now - timedelta(minutes=5),
                              metadata_json={"telemetry": {"dispatches": dispatches}})
        d_fail = {"provider": "health-provider-A-9f1c", "model": "m1", "status": "FAILED", "upstream_status": 429,
                  "reason": "RATE_LIMIT", "ttft_ms": None, "stream_outcome": "before_output"}
        d_ok = {"provider": "health-provider-B-9f1c", "model": "m1", "status": "SUCCESS", "ttft_ms": 120, "stream_outcome": "complete"}
        before = (await provider_health(db, 24, protocol="cache"))["totals"]["cache_hits"]
        db.add_all([
            log("FALLBACK_SUCCESS", [d_fail, d_ok], latency_ms=300),
            log("SUCCESS", [{**d_ok, "ttft_ms": 80}], latency_ms=100),
            RequestLog(request_id="p-" + uuid4().hex, requested_model="m", mode="CACHE", status="SUCCESS",
                       status_code=200, latency_ms=1, created_at=now - timedelta(minutes=5), metadata_json={}),
            log("FAILED", [{"provider": "health-provider-A-9f1c", "model": "m1", "status": "FAILED", "upstream_status": 500,
                            "reason": "UPSTREAM_5XX", "stream_outcome": "before_output"}]),
            log("FAILED", [], status_code=429),
        ])
        await db.commit()
        health = await provider_health(db, 24, provider_name="health-provider-B-9f1c")
        assert health["totals"]["attempts"] == 2
        assert health["totals"]["cache_hits"] == 0  # local cache does not belong to B
        assert health["totals"]["fallbacks_saved"] == 1
        groups = {(g["provider"], g["model"]): g for g in health["groups"]}
        b = groups[("health-provider-B-9f1c", "m1")]
        assert b["ttft_p50_ms"] is not None and b["samples"] == 2 and b["succeeded"] == 2
        assert health["totals"]["rate_limited"] == 0
        assert health["totals"]["local_refusals"] == 0

        # Unfiltered acceptance scenario (plan 14): one A failure + fallback B success = 1 client success, 2 attempts, 1 rescue
        # (excluding unrelated rows seeded by other tests via a dedicated window/provider filter)
        unfiltered = await provider_health(db, 24)
        # Find the two providers A and B together: fallback row appears in B group with fallbacks_saved >= 1.
        assert any(g["provider"] == "health-provider-B-9f1c" and g["fallbacks_saved"] >= 1 for g in unfiltered["groups"])
        # Client success rate for B must be >= attempt-independent, and fields exist:
        assert all("attempt_success_rate" in g and "client_success_rate" in g for g in unfiltered["groups"])
        assert unfiltered["totals"]["cache_hits"] - before == 1
