"""Provider health derived passively from stored request telemetry; no provider calls, no prompt/response reads."""
from datetime import datetime, timedelta, timezone
from math import ceil

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.entities import Provider, RequestLog

_TRANSPORT = {"PROXY_ERROR", "NETWORK_ERROR", "TIMEOUT", "COOLDOWN"}
_OK_STATUSES = ("SUCCESS", "FALLBACK_SUCCESS", "FUSION_SUCCESS", "JUDGE_FALLBACK_SUCCESS")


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
        if provider_id is not None and d.get("provider_id") is not None and d.get("provider_id") != provider_id:
            return False
        if credential_id is not None and d.get("credential_id") is not None and d.get("credential_id") != credential_id:
            return False
        if model is not None and d.get("model") != model:
            return False
        if protocol in ("stream", "chat") and bool(d.get("stream")) != (protocol == "stream"):
            return False
        return True

    filtered = any(v is not None for v in (provider_name, provider_id, credential_id, model, protocol))
    for created_at, mode, status, status_code, latency_ms, res_pid, res_cid, up_model, req_model, meta in raw_logs:
        telemetry = (meta or {}).get("telemetry") or {} if isinstance(meta, dict) else {}
        raw_dispatches = telemetry.get("dispatches") if isinstance(telemetry, dict) else None
        dispatches = raw_dispatches if isinstance(raw_dispatches, list) else []
        if mode == "CACHE" or status == "CACHE":
            if not filtered or protocol in (None, "cache"):
                totals["cache_hits"] += 1
                totals["requests"] += 1
                g = _group(groups, "local", "cache", None, "cache")
                g["cache_hits"] += 1
                g["requests"] += 1
            continue
        if protocol == "cache":
            continue

        matching = [d for d in dispatches if match(d)]
        if filtered and not matching:
            continue

        # Attempt-level metrics aggregated into each attempt's own group.
        totals["requests"] += 1
        proto = ("stream" if any(d.get("stream") for d in matching) else "chat")
        legacy_stream = bool((meta or {}).get("stream")) if isinstance(meta, dict) else False
        legacy_proto = "stream" if legacy_stream else "chat"
        rp_name = (matching[-1].get("provider") if matching else None) or provider_names.get(res_pid)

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
            dgroup[field] += 1
            totals[field] += 1

        is_cancel = status == "CANCELLED" or status_code == 499
        is_ok = status in _OK_STATUSES
        if kinds:
            # Client-level outcome belongs to the final attempted group (no None-credential_id duplicate rows).
            rgroup = kinds[-1][1]
            rgroup["requests"] += 1
            if isinstance(latency_ms, (int, float)) and latency_ms > 0:
                rgroup["_latencies"].append(float(latency_ms))
            if is_cancel:
                rgroup["cancelled"] += 1
            elif is_ok:
                totals["succeeded"] += 1
                rgroup["succeeded"] += 1
                if created_at:
                    iso = created_at.isoformat()
                    if rgroup["last_success_at"] is None or iso > rgroup["last_success_at"]:
                        rgroup["last_success_at"] = iso
                if status in ("FALLBACK_SUCCESS", "JUDGE_FALLBACK_SUCCESS") or any(k != "success" for k, _ in kinds):
                    totals["fallbacks_saved"] += 1
                    rgroup["fallbacks_saved"] += 1
            else:
                totals["failed"] += 1
                rgroup["client_failures"] += 1
            if any(isinstance(d, dict) and d.get("stream_outcome") in ("truncated", "incomplete") for d in matching):
                rgroup["truncated"] += 1
                totals["truncated"] += 1
        else:
            if protocol in ("stream", "chat") and protocol != legacy_proto:
                totals["requests"] -= 1
                continue
            rgroup = _group(groups, rp_name, up_model or req_model, res_cid, legacy_proto)
            rgroup["requests"] += 1
            if isinstance(latency_ms, (int, float)) and latency_ms > 0:
                rgroup["_latencies"].append(float(latency_ms))
            if is_cancel:
                rgroup["cancelled"] += 1
            elif is_ok:
                totals["succeeded"] += 1
                rgroup["succeeded"] += 1
                if created_at:
                    iso = created_at.isoformat()
                    if rgroup["last_success_at"] is None or iso > rgroup["last_success_at"]:
                        rgroup["last_success_at"] = iso
            else:
                totals["failed"] += 1
                rgroup["client_failures"] += 1
                if status_code == 429:
                    rgroup["rate_limited"] += 1
                elif status_code and 400 <= status_code < 500:
                    rgroup["client_errors"] += 1
                else:
                    rgroup["unknown"] += 1

    # 12-bucket client success timeline per (provider, model) pair for compact sparkbars (no log content sent to browser).
    from collections import defaultdict
    span_seconds = max(1, int((now.replace(tzinfo=None) - since).total_seconds()))
    bucket_secs = span_seconds / 12.0
    pair_buckets = defaultdict(lambda: [[0, 0] for _ in range(12)])  # [ok, total]
    for created_at, mode, status, status_code, latency_ms, res_pid, res_cid, up_model, req_model, meta in raw_logs:
        if created_at is None or mode == "CACHE" or status == "CACHE":
            continue
        telemetry = (meta or {}).get("telemetry") or {} if isinstance(meta, dict) else {}
        dispatches = telemetry.get("dispatches") or []
        last_d = dispatches[-1] if dispatches else {}
        pname = (last_d.get("provider") if isinstance(last_d, dict) else None) or provider_names.get(res_pid) or "unknown"
        mname = (last_d.get("model") if isinstance(last_d, dict) else None) or up_model or req_model or "unknown"
        if provider_name is not None and pname != provider_name:
            continue
        if model is not None and mname != model:
            continue
        b = int(max(0, (created_at - since).total_seconds()) // bucket_secs)
        if 0 <= b < 12:
            arr = pair_buckets[(pname, mname)][b]
            arr[1] += 1
            if status in _OK_STATUSES:
                arr[0] += 1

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
        pair = pair_buckets.get((group["provider"], group["model"]))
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
