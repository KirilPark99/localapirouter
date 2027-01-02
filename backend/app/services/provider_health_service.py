"""Provider health derived passively from stored request telemetry; no provider calls, no prompt/response reads."""
from datetime import datetime, timedelta, timezone
from math import ceil

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Provider, RequestLog
from app.services.log_service import SUCCESS_STATUSES, FALLBACK_STATUSES

_TRANSPORT = {"PROXY_ERROR", "NETWORK_ERROR", "TIMEOUT", "COOLDOWN"}


def _percentile(values, q):
    if not values:
        return None
    ordered = sorted(values)
    return ordered[max(0, min(len(ordered) - 1, ceil(q * len(ordered)) - 1))]


def _group(groups, provider, model, credential_id=None, protocol="chat"):
    key = (provider or "unknown", model or "unknown", credential_id, protocol)
    if key not in groups:
        groups[key] = {
            "provider": key[0], "model": key[1], "credential_id": credential_id, "protocol": protocol,
            "requests": 0, "succeeded": 0, "client_failures": 0, "cache_hits": 0, "fallbacks_saved": 0,
            "attempts": 0, "attempt_successes": 0, "provider_failures": 0, "rate_limited": 0,
            "transport_failures": 0, "local_refusals": 0, "cancelled": 0, "client_errors": 0,
            "unknown": 0, "truncated": 0, "last_success_at": None, "_latencies": [], "_ttfts": [],
        }
    return groups[key]


def _attempt_kind(d) -> str:
    status = d.get("status")
    reason = str(d.get("reason") or "")
    if status == "SUCCESS":
        return "success"
    if status == "CANCELLED":
        return "cancelled"
    scope = str(d.get("scope") or "")
    sent = bool((d.get("stream_events") or {}).get("sent")) if isinstance(d.get("stream_events"), dict) else True
    if scope == "local" or d.get("stream_outcome") == "local_refused" or (d.get("upstream_status") is None and not sent):
        return "local_refusal"
    if d.get("upstream_status") == 429 or "RATE_LIMIT" in reason:
        return "rate_limited"
    if reason in _TRANSPORT or d.get("stream_outcome") == "truncated" or (d.get("upstream_status") is None and status == "FAILED"):
        return "transport"
    if status == "FAILED":
        code = d.get("upstream_status")
        if isinstance(code, int) and 400 <= code < 500 and code not in (408, 409):
            return "client_error"
        return "provider"
    return "unknown"


async def provider_health(db: AsyncSession, hours: int = 24, provider_name: str | None = None,
                          provider_id: int | None = None, credential_id: int | None = None,
                          model: str | None = None, protocol: str | None = None) -> dict:
    hours = max(1, min(int(hours), 24 * 30))
    now = datetime.now(timezone.utc)
    since = (now - timedelta(hours=hours)).replace(tzinfo=None)
    provider_names = dict((await db.execute(select(Provider.id, Provider.name))).all())
    stmt = select(RequestLog.created_at, RequestLog.mode, RequestLog.status, RequestLog.status_code,
                  RequestLog.latency_ms, RequestLog.resolved_provider_id, RequestLog.resolved_credential_id,
                  RequestLog.upstream_model, RequestLog.requested_model, RequestLog.metadata_json).where(
        RequestLog.created_at >= since)
    raw_logs = (await db.execute(stmt)).all()

    groups: dict = {}
    totals = {"requests": 0, "succeeded": 0, "failed": 0, "cache_hits": 0, "local_refusals": 0,
              "fallbacks_saved": 0, "attempts": 0, "attempt_successes": 0, "provider_failures": 0,
              "rate_limited": 0, "transport_failures": 0, "cancelled": 0, "client_errors": 0,
              "truncated": 0, "unknown": 0}

    def match(d):
        if not isinstance(d, dict):
            return False
        if provider_name is not None and d.get("provider") != provider_name:
            return False
        if provider_id is not None and d.get("provider_id") != provider_id:
            return False
        if credential_id is not None and d.get("credential_id") != credential_id:
            return False
        if model is not None and d.get("model") != model:
            return False
        if protocol in ("stream", "chat") and bool(d.get("stream")) != (protocol == "stream"):
            return False
        return True

    bucket_secs = hours * 3600 / 12
    for created_at, mode, status, status_code, latency_ms, res_pid, res_cid, up_model, req_model, meta in raw_logs:
        telemetry = (meta or {}).get("telemetry") or {} if isinstance(meta, dict) else {}
        raw_dispatches = telemetry.get("dispatches") if isinstance(telemetry, dict) else None
        dispatches = raw_dispatches if isinstance(raw_dispatches, list) else []
        if mode == "CACHE" or status == "CACHE":
            if protocol in (None, "cache") and all(v is None for v in (credential_id, provider_id, provider_name, model)):
                totals["cache_hits"] += 1
                totals["requests"] += 1
                g = _group(groups, "local", "cache", None, "cache")
                g["cache_hits"] += 1
                g["requests"] += 1
            continue
        if protocol == "cache":
            continue

        legacy = {"provider": provider_names.get(res_pid), "provider_id": res_pid, "credential_id": res_cid,
                  "model": up_model or req_model, "stream": isinstance(meta, dict) and bool(meta.get("stream"))}
        if dispatches and isinstance(dispatches[-1], dict):
            dispatches = [*dispatches[:-1], {**{k: v for k, v in legacy.items() if v is not None},
                                             **{k: v for k, v in dispatches[-1].items() if v is not None}}]
        matching = [d for d in dispatches if match(d)]
        if not matching and (dispatches or not match(legacy)):
            continue

        kinds = []
        for d in matching:
            dgroup = _group(groups, d.get("provider"), d.get("model"), d.get("credential_id"),
                            "stream" if d.get("stream") else "chat")
            kind = _attempt_kind(d)
            kinds.append((kind, dgroup))
            dgroup["attempts"] += 1
            totals["attempts"] += 1
            ttft = d.get("ttft_ms")
            if isinstance(ttft, (int, float)) and ttft >= 0:
                dgroup["_ttfts"].append(float(ttft))
            field = {"success": "attempt_successes", "provider": "provider_failures",
                     "transport": "transport_failures", "rate_limited": "rate_limited",
                     "local_refusal": "local_refusals", "cancelled": "cancelled",
                     "client_error": "client_errors", "unknown": "unknown"}[kind]
            if kind != "cancelled":
                dgroup[field] += 1
                totals[field] += 1

        # Filters narrow the result, never reassign B's success to failed A.
        if matching and matching[-1] is not dispatches[-1]:
            continue
        totals["requests"] += 1
        group = kinds[-1][1] if kinds else _group(groups, legacy["provider"], legacy["model"], res_cid,
                                                  "stream" if legacy["stream"] else "chat")
        group["requests"] += 1
        if isinstance(latency_ms, (int, float)) and latency_ms > 0:
            group["_latencies"].append(float(latency_ms))
        if status == "CANCELLED" or status_code == 499:
            totals["cancelled"] += 1
            group["cancelled"] += 1
            continue
        is_ok = status in SUCCESS_STATUSES
        if created_at:
            bucket = int((created_at - since).total_seconds() // bucket_secs)
            if 0 <= bucket < 12:
                counts = group.setdefault("_timeline", [[0, 0] for _ in range(12)])[bucket]
                counts[0] += int(is_ok)
                counts[1] += 1
        if is_ok:
            totals["succeeded"] += 1
            group["succeeded"] += 1
            if created_at:
                group["last_success_at"] = max(group["last_success_at"] or "", created_at.isoformat())
            if status in FALLBACK_STATUSES or any(k != "success" for k, _ in kinds):
                totals["fallbacks_saved"] += 1
                group["fallbacks_saved"] += 1
        else:
            totals["failed"] += 1
            group["client_failures"] += 1
            if not kinds:
                field = "rate_limited" if status_code == 429 else "client_errors" if status_code and 400 <= status_code < 500 else "unknown"
                group[field] += 1
                totals[field] += 1
        if any(d.get("stream_outcome") in ("truncated", "incomplete") for d in matching):
            group["truncated"] += 1
            totals["truncated"] += 1

    result = []
    for group in groups.values():
        if group["attempts"] == 0 and group["requests"] == 0:
            continue
        ttfts = group.pop("_ttfts")
        latencies = group.pop("_latencies")
        group["latency_p50_ms"] = round(round(_percentile(latencies, 0.5), 1) if latencies else None, 1) if latencies else None
        group["latency_p95_ms"] = round(round(_percentile(latencies, 0.95), 1) if latencies else None, 1) if latencies else None
        group["ttft_p50_ms"] = round(round(_percentile(ttfts, 0.5), 1) if ttfts else None, 1) if ttfts else None
        group["ttft_p95_ms"] = round(round(_percentile(ttfts, 0.95), 1) if ttfts else None, 1) if ttfts else None
        group["samples"] = len(ttfts)
        denom = group["attempt_successes"] + group["provider_failures"] + group["transport_failures"] + group["rate_limited"]
        group["attempt_success_rate"] = round(group["attempt_successes"] / denom, 4) if denom else None
        req_denom = group["succeeded"] + group["client_failures"]
        group["client_success_rate"] = round(group["succeeded"] / req_denom, 4) if req_denom else None
        group["small_sample"] = group["attempts"] < 10
        pair = group.pop("_timeline", None)
        group["timeline"] = [(round(ok / tot, 3) if tot else None) for ok, tot in pair] if pair else []
        result.append(group)

    denom_all = totals["attempt_successes"] + totals["provider_failures"] + totals["transport_failures"] + totals["rate_limited"]
    rates = {
        "client_success_rate": round(totals["succeeded"] / (totals["succeeded"] + totals["failed"]), 4)
        if (totals["succeeded"] + totals["failed"]) else None,
        "attempt_success_rate": round(totals["attempt_successes"] / denom_all, 4) if denom_all else None,
    }
    result.sort(key=lambda item: (-item["attempts"], item["provider"], item["model"]))
    return {"hours": hours, "generated_at": now.isoformat(), "totals": totals, "rates": rates, "groups": result}
