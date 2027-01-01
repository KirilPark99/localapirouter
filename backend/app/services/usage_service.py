"""Per-key usage aggregates; only root RequestLog rows of the authenticated key."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import RequestLog, RouterApiKey

_SUCCESS = ("SUCCESS", "FUSION_SUCCESS", "FALLBACK_SUCCESS", "JUDGE_FALLBACK_SUCCESS", "OVERFLOW_FALLBACK_SUCCESS")


def _parse(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("Invalid ISO timestamp")
    if parsed.tzinfo is None:
        raise ValueError("Timestamps must include a timezone")
    return parsed.astimezone(timezone.utc)


async def usage_summary(db: AsyncSession, key_id: int, start: str = None, end: str = None) -> dict:
    end_at = _parse(end) or datetime.now(timezone.utc)
    start_at = _parse(start) or (end_at - timedelta(days=1))
    if start_at >= end_at:
        raise ValueError("start must be before end")
    if end_at - start_at > timedelta(days=366):
        raise ValueError("Range must not exceed 366 days")

    # Only client-facing rows of this key. Child rows share the root request_id prefix (<root>_judge,
    # or record_log=False inside Fusion/Judge); exclude explicit child markers and local cache from tokens.
    rows = (await db.scalars(select(RequestLog).where(
        RequestLog.router_key_id == key_id,
        RequestLog.created_at >= start_at.replace(tzinfo=None),
        RequestLog.created_at < end_at.replace(tzinfo=None),
        RequestLog.mode.in_(("DIRECT", "PRIORITY", "FUSION", "JUDGE", "JEV", "CACHE")),
    ))).all()
    root_ids = {r.request_id for r in rows if r.mode != "CACHE"}
    root_rows = [r for r in rows if r.mode != "CACHE"
                 and not any(r.request_id.startswith(parent + "_") and parent != r.request_id for parent in root_ids if len(r.request_id) > len(parent) + 1)]

    cache_rows = [r for r in rows if r.mode == "CACHE" or r.status == "CACHE"]
    cache_ids = {r.request_id for r in cache_rows}
    cache_hits = sum(1 for r in rows if r.request_id in cache_ids)
    gen_rows = [r for r in root_rows if r.request_id not in cache_ids]

    total = len(gen_rows) + cache_hits
    succeeded = sum(1 for r in gen_rows if r.status in _SUCCESS)
    failed = len(gen_rows) - succeeded

    measured_in = estimated_in = measured_out = estimated_out = 0
    missing_usage = 0
    input_sum = output_sum = cached_sum = reasoning_sum = 0
    cost_sum = 0.0
    for r in gen_rows:
        meta = r.metadata_json if isinstance(r.metadata_json, dict) else {}
        u = (meta.get("telemetry") or {}).get("usage") if isinstance(meta.get("telemetry"), dict) else None
        src = u.get("source") if isinstance(u, dict) else None
        reported = isinstance(u, dict) and (u.get("input_tokens") is not None or u.get("output_tokens") is not None)
        measured = src == "upstream" and reported
        input_sum += r.input_tokens or 0
        output_sum += r.output_tokens or 0
        cached_sum += r.cached_tokens or 0
        reasoning_sum += r.reasoning_tokens or 0
        cost_sum += r.estimated_cost_usd or 0.0
        if measured:
            measured_in += r.input_tokens or 0
            measured_out += r.output_tokens or 0
        elif r.status in _SUCCESS:
            estimated_in += r.input_tokens or 0
            estimated_out += r.output_tokens or 0
            if not reported and (r.input_tokens or r.output_tokens) == 0:
                missing_usage += 1

    # Quotas and current counters for this key (limit context).
    key = await db.get(RouterApiKey, key_id)
    quotas = []
    if key is not None:
        from app.services.quota_service import QuotaService
        try:
            quotas = await QuotaService.usage(db, key)
        except Exception:
            quotas = []

    return {
        "object": "usage",
        "router_key_id": key_id,
        "start": start_at.isoformat(),
        "end": end_at.isoformat(),
        "requests": {
            "total": total, "succeeded": succeeded, "failed": failed, "cache_hits": cache_hits,
            "missing_usage": missing_usage,
        },
        "tokens": {
            "input": input_sum, "output": output_sum, "cached": cached_sum,
            "reasoning": reasoning_sum, "total": input_sum + output_sum,
            "measured": {"input": measured_in, "output": measured_out},
            "estimated": {"input": estimated_in, "output": estimated_out},
        },
        "cache": {"requests": cache_hits, "cached_tokens": cached_sum},
        "estimated_cost_usd": round(cost_sum, 8),
        "quotas": quotas,
        "limits_note": "Quotas are current live counters (not restricted to the queried period).",
        "note": "Tokens/cost count root client requests only (child calls and cache hits are not double-counted); 'measured' vs 'estimated' reflects upstream usage reporting.",
    }
