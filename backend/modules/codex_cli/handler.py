import os
import asyncio
import hashlib
from contextlib import aclosing
from datetime import datetime, timezone
import json
import time
import uuid
import base64
import logging
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional, Tuple

import httpx
from app.modules.base import BaseModuleAdapter, ModuleExecutionContext, SubscriptionLimit, SubscriptionLimits, SubscriptionResetResult, collect_chat_completion
from app.modules.responses import messages_to_input, tool_options, responses_to_chat, responses_events
from app.routing.cache_affinity import PrefixAnalyzer
from app.schemas.chat import (
    ChatCompletionRequest,
    ChatCompletionResponse,
    ChatMessage,
)
from app.adapters.base import DiscoveredModelData
from app.core.circuit_breaker import circuit_breaker
from app.core.errors import ErrorCategory, RouterException, normalize_upstream_error, parse_retry_after

logger = logging.getLogger("app.modules.codex_cli")

CODEX_TOKEN_URL = "https://auth.openai.com/oauth/token"
CODEX_RESPONSES_URL = "https://chatgpt.com/backend-api/codex/responses"
CODEX_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage"
CODEX_RESET_CREDITS_URL = "https://chatgpt.com/backend-api/wham/rate-limit-reset-credits"
CODEX_MODELS_URL = "https://chatgpt.com/backend-api/codex/models"
DEFAULT_LIMIT_DELAY_SECONDS = 60
CODEX_CLIENT_ID = "app_EMoamEEZ73f0CkXaXp7hrann"
CODEX_CLIENT_VERSION = "0.160.0"
CODEX_USER_AGENT = f"codex-cli/{CODEX_CLIENT_VERSION} (linux; x86_64)"

LOCAL_AUTH_PATHS = [
    Path.home() / ".codex" / "auth.json",
    Path.home() / ".config" / "codex" / "auth.json",
]


def _decode_jwt_payload(jwt_token: str) -> Dict[str, Any]:
    try:
        parts = jwt_token.split(".")
        if len(parts) < 2:
            return {}
        payload_b64 = parts[1]
        # Pad base64
        payload_b64 += "=" * ((4 - len(payload_b64) % 4) % 4)
        decoded_bytes = base64.urlsafe_b64decode(payload_b64.encode("utf-8"))
        return json.loads(decoded_bytes.decode("utf-8", errors="ignore"))
    except Exception:
        return {}


def _clean_str(val: Any) -> str:
    if val is None:
        return ""
    return str(val).strip()


def _get_str(d: Dict[str, Any], key: str, default: str = "") -> str:
    val = d.get(key)
    if val is None:
        return default
    return str(val).strip()


class CodexCliAdapter(BaseModuleAdapter):
    """
    Adapter for OpenAI Codex CLI (`codex`).
    Supports local token auto-discovery from ~/.codex/auth.json,
    automatic token refresh against auth.openai.com,
    and routing to ChatGPT Responses API.
    """

    def __init__(self):
        super().__init__()
        self._token_cache: Dict[str, Dict[str, Any]] = {}
        self._refresh_locks: Dict[str, asyncio.Lock] = {}
        self._reset_locks: Dict[str, asyncio.Lock] = {}
        self._subscription_snapshots: Dict[str, Dict[str, Dict[str, Any]]] = {}
        self._snapshot_saved_at: Dict[str, float] = {}
        self._model_caches: Dict[str, Dict[str, Any]] = {}
        self._catalog_locks: Dict[str, asyncio.Lock] = {}
        self._catalog_inflight: Dict[str, asyncio.Future] = {}
        self._profile_epochs: Dict[str, int] = {}

    async def close_profile(self, credential_id):
        # Keep the lock: a concurrent refresh must not acquire a replacement lock.
        key = str(credential_id)
        self._profile_epochs[key] = self._profile_epochs.get(key, 0) + 1
        self._token_cache.pop(key, None)

    def _find_local_auth_file(self) -> Optional[Path]:
        for p in LOCAL_AUTH_PATHS:
            if p.exists() and p.is_file():
                return p
        return None

    def _resolve_raw_tokens(self, ctx: ModuleExecutionContext) -> Dict[str, Any]:
        creds = ctx.credentials or {}
        auto_detect_raw = creds.get("auto_detect_local")
        if auto_detect_raw is None or auto_detect_raw == "":
            auto_detect = True
        elif isinstance(auto_detect_raw, bool):
            auto_detect = auto_detect_raw
        else:
            auto_detect = str(auto_detect_raw).strip().lower() in ("true", "1", "yes")

        access_token = _get_str(creds, "access_token")
        refresh_token = _get_str(creds, "refresh_token")
        account_id = _get_str(creds, "account_id")
        auth_json_str = _get_str(creds, "auth_json")

        if auth_json_str:
            try:
                parsed = json.loads(auth_json_str)
                tokens = parsed.get("tokens") if isinstance(parsed.get("tokens"), dict) else parsed
                return {
                    "access_token": _clean_str(tokens.get("access_token")) or access_token,
                    "refresh_token": _clean_str(tokens.get("refresh_token")) or refresh_token,
                    "id_token": _clean_str(tokens.get("id_token")),
                    "account_id": _clean_str(tokens.get("account_id")) or account_id,
                }
            except Exception as e:
                logger.warning(f"Failed to parse pasted auth_json for codex: {e}")

        if access_token or refresh_token:
            return {
                "access_token": access_token,
                "refresh_token": refresh_token,
                "account_id": account_id,
            }

        if auto_detect:
            local_path = self._find_local_auth_file()
            if local_path:
                try:
                    with open(local_path, "r", encoding="utf-8") as f:
                        data = json.load(f)
                    tokens = data.get("tokens") if isinstance(data.get("tokens"), dict) else data
                    return {
                        "access_token": _clean_str(tokens.get("access_token")),
                        "refresh_token": _clean_str(tokens.get("refresh_token")),
                        "id_token": _clean_str(tokens.get("id_token")),
                        "account_id": account_id or _clean_str(tokens.get("account_id")),
                    }
                except Exception as e:
                    logger.warning(f"Failed to read local codex auth file at {local_path}: {e}")

        return {}

    @staticmethod
    def _refresh_rejection(resp) -> RouterException:
        code = ""
        try:
            payload = resp.json()
            if isinstance(payload, dict):
                code = str(payload.get("error") or payload.get("error_description") or "")
        except Exception:
            pass
        if resp.status_code in (400, 401, 403) and code in (
                "invalid_grant", "invalid_token", "unauthorized_client", "invalid_request", "expired_token"):
            return normalize_upstream_error(status_code=401, response_body="CLI token refresh rejected")
        status = resp.status_code if resp.status_code == 429 else (502 if resp.status_code < 500 else resp.status_code)
        return normalize_upstream_error(status_code=status, response_body="CLI token refresh temporarily failed")

    async def _recover_refresh_race(self, ctx: ModuleExecutionContext, raw: Dict[str, Any], reader, epoch: int):
        """Adopt a concurrent refresh winner; an explicit admin edit keeps raising."""
        key = str(ctx.extra_config.get("credential_id")) if ctx.extra_config.get("credential_id") is not None else ""
        if not reader or (key and self._profile_epochs.get(key, 0) != epoch):
            return None
        current = await reader()
        if not isinstance(current, dict):
            return None
        access = _clean_str(current.get("access_token"))
        original = _clean_str(raw.get("access_token"))
        if not access or access == original:
            return None
        key = str(ctx.extra_config.get("credential_id") or
                  hashlib.sha256((current.get("refresh_token") or access).encode()).hexdigest())
        fields = {name: current[name] for name in ("access_token", "refresh_token", "id_token")
                  if isinstance(current.get(name), str) and current.get(name)}
        identity = _clean_str(current.get("account_id"))
        self._token_cache[key] = {**fields, "account_id": identity, "source_token": original,
                                  "expires_at": time.time() + 3600}
        ctx.credentials.update(fields)
        return access, identity

    async def _get_valid_access_token(self, ctx: ModuleExecutionContext) -> Tuple[str, str]:
        raw = self._resolve_raw_tokens(ctx)
        reader = ctx.extra_config.get("read_credentials")
        if reader:
            current = await reader()
            if isinstance(current, dict):
                raw = {**raw, **{name: current[name] for name in
                                 ("access_token", "refresh_token", "id_token", "account_id")
                                 if current.get(name)}}
        refresh = _clean_str(raw.get("refresh_token"))
        access = _clean_str(raw.get("access_token"))
        identity = _clean_str(raw.get("account_id"))
        if not identity and raw.get("id_token"):
            info = _decode_jwt_payload(raw["id_token"]).get("https://api.openai.com/auth", {})
            identity = info.get("chatgpt_account_id") or ""
            if not identity and info.get("organizations"):
                identity = info["organizations"][0].get("id", "")
        key = str(ctx.extra_config.get("credential_id") or
                  hashlib.sha256((refresh or access).encode()).hexdigest())
        async with self._refresh_locks.setdefault(key, asyncio.Lock()):
            epoch = self._profile_epochs.get(key, 0)
            cached = self._token_cache.get(key) or {}
            if cached and (refresh or access) not in (cached.get("source_token"), cached.get("refresh_token"), cached.get("access_token")):
                self._token_cache.pop(key, None)
                cached = {}
            persist = ctx.extra_config.get("persist_credentials")
            if cached.get("pending_persistence") and persist:
                await persist(cached["pending_persistence"])
                cached.pop("pending_persistence", None)
            if cached.get("expires_at", 0) > time.time() + 60:
                return cached["access_token"], identity or cached.get("account_id", "")
            refresh = cached.get("refresh_token") or refresh
            if not refresh:
                if access:
                    return access, identity
                raise normalize_upstream_error(status_code=401, response_body="Missing CLI credentials")
            async with self.create_http_client(ctx) as client:
                resp = await client.post(
                    CODEX_TOKEN_URL,
                    data={"client_id": CODEX_CLIENT_ID, "grant_type": "refresh_token", "refresh_token": refresh},
                    headers={"Content-Type": "application/x-www-form-urlencoded"}, timeout=15.0,
                )
                if resp.status_code != 200:
                    error = self._refresh_rejection(resp)
                    recovered = await self._recover_refresh_race(ctx, raw, reader, epoch)
                    if recovered is not None:
                        return recovered
                    raise error
                data = resp.json()
                access = data.get("access_token")
                if not isinstance(access, str) or not access:
                    raise normalize_upstream_error(status_code=502, response_body="Refresh response has no access token")
                if not identity and data.get("id_token"):
                    identity = _decode_jwt_payload(data["id_token"]).get("https://api.openai.com/auth", {}).get("chatgpt_account_id", "")
                rotated = data.get("refresh_token") or refresh
                fields = {"access_token": access, "refresh_token": rotated}
                if data.get("id_token"):
                    fields["id_token"] = data["id_token"]
                entry = {**fields, "account_id": identity,
                         "source_token": raw.get("refresh_token") or raw.get("access_token"),
                         "expires_at": time.time() + float(data.get("expires_in", 3600))}
                if persist:
                    try:
                        await persist(fields)
                    except Exception:
                        self._token_cache.pop(key, None)
                        recovered = await self._recover_refresh_race(ctx, raw, reader, epoch)
                        if recovered is not None:
                            return recovered
                        raise
                self._token_cache[key] = entry
                if not ctx.extra_config.get("credential_id"):
                    alias = hashlib.sha256(rotated.encode()).hexdigest()
                    self._token_cache[alias] = entry
                    self._refresh_locks[alias] = self._refresh_locks[key]
                ctx.credentials.update(fields)
                return access, identity

    def _build_headers(self, access_token: str, account_id: str) -> Dict[str, str]:
        headers = {
            "Authorization": f"Bearer {access_token}",
            "Version": CODEX_CLIENT_VERSION,
            "User-Agent": CODEX_USER_AGENT,
            "Openai-Beta": "responses=experimental",
            "Content-Type": "application/json",
            "Accept": "text/event-stream, application/json",
        }
        if account_id:
            headers["ChatGPT-Account-Id"] = account_id
        return headers

    @staticmethod
    def _parse_quota_headers(headers) -> Dict[str, Dict[str, float]]:
        parsed: Dict[str, Dict[str, float]] = {}
        for kind in ("primary", "secondary"):
            entry: Dict[str, float] = {}
            try:
                used = float(headers.get(f"x-codex-{kind}-used-percent"))
                if 0 <= used <= 100:
                    entry["used_percent"] = used
            except (TypeError, ValueError):
                pass
            try:
                minutes = float(headers.get(f"x-codex-{kind}-window-minutes"))
                if 0 < minutes <= 525600:
                    entry["window_seconds"] = int(minutes * 60)
            except (TypeError, ValueError):
                pass
            try:
                reset = float(headers.get(f"x-codex-{kind}-reset-after-seconds"))
                if 0 <= reset <= 3155760000:
                    entry["reset_after"] = reset
            except (TypeError, ValueError):
                pass
            if entry:
                parsed[kind] = entry
        return parsed

    def _capture_quota_headers(self, ctx: ModuleExecutionContext, headers) -> Optional[float]:
        """Merge passive quota headers; return the longest confirmed exhausted-window delay."""
        credential_id = ctx.extra_config.get("credential_id")
        parsed = self._parse_quota_headers(headers)
        if not parsed or credential_id is None:
            return None
        key = str(credential_id)
        snapshot = self._subscription_snapshots.setdefault(key, {})
        now = time.time()
        for kind, fields in parsed.items():
            row = snapshot.setdefault(kind, {})
            row.update(fields)
            row["observed_at"] = now
        exhausted = []
        for kind in ("primary", "secondary"):
            row = snapshot.get(kind) or {}
            if row.get("used_percent", 0) >= 100:
                delay = row.get("reset_after")
                exhausted.append(delay if isinstance(delay, (int, float)) and delay > 0 else DEFAULT_LIMIT_DELAY_SECONDS)
        if not exhausted:
            return None
        delay = max(exhausted)
        try:
            cred_number = int(credential_id)
        except (TypeError, ValueError):
            cred_number = None
        if cred_number is not None:
            try:
                circuit_breaker.record_failure(cred_number, ErrorCategory.RATE_LIMIT, delay,
                                               "Codex quota window exhausted", quota_scope="credential")
            except Exception:
                logger.warning("Could not record Codex passive quota state")
        return delay

    async def _maybe_persist_snapshot(self, credential_id) -> None:
        if credential_id is None:
            return
        key = str(credential_id)
        now = time.time()
        if now - self._snapshot_saved_at.get(key, 0) < 30:
            return
        self._snapshot_saved_at[key] = now
        await self._persist_quota_snapshot(credential_id, self._subscription_snapshots.get(key, {}))

    @staticmethod
    async def _persist_quota_snapshot(credential_id, snapshot: Dict[str, Any]) -> None:
        try:
            from sqlalchemy import select, update
            from app.core.database import AsyncSessionLocal
            from app.models.entities import ProviderCredential
            clean = {k: {kk: vv for kk, vv in v.items() if isinstance(vv, (int, float, str, type(None)))}
                     for k, v in (snapshot or {}).items() if isinstance(v, dict)}
            async with AsyncSessionLocal() as db:
                meta = await db.scalar(select(ProviderCredential.metadata_json).where(ProviderCredential.id == int(credential_id)))
                meta = dict(meta) if isinstance(meta, dict) else {}
                meta["codex_quota_snapshot"] = clean
                await db.execute(update(ProviderCredential).where(ProviderCredential.id == int(credential_id)).values(
                    metadata_json=meta, updated_at=ProviderCredential.updated_at))
                await db.commit()
        except Exception:
            logger.debug("Could not persist Codex passive quota snapshot", exc_info=True)

    async def get_subscription_limits(self, ctx: ModuleExecutionContext, refresh: bool = False) -> SubscriptionLimits:
        refresh = refresh or bool(ctx.extra_config.get("refresh_limits"))
        credential_id = ctx.extra_config.get("credential_id")
        snapshot = self._subscription_snapshots.get(str(credential_id)) if credential_id is not None else None
        if not snapshot and credential_id is not None:
            saved = (ctx.extra_config.get("credential_metadata") or {}).get("codex_quota_snapshot")
            if isinstance(saved, dict) and saved:
                snapshot = self._subscription_snapshots.setdefault(str(credential_id), saved)
        if snapshot and not refresh:
            now = time.time()
            snap_source = "usage_endpoint" if any((r or {}).get("source") == "usage_endpoint" for r in snapshot.values() if isinstance(r, dict)) else "passive_headers"
            # Drop windows whose reset time already passed — a reset limit is no longer "100% used".
            live_snapshot = {}
            for k, r in snapshot.items():
                r = dict(r) if isinstance(r, dict) else {}
                ra = r.get("reset_after")
                obs_at = r.get("observed_at", now)
                if isinstance(ra, (int, float)) and ra >= 0:
                    rem = obs_at + ra - now
                    if rem < 0:
                        continue
                    r["reset_after"] = rem
                    r["observed_at"] = now
                live_snapshot[k] = r
            snapshot = live_snapshot
            limits: List[SubscriptionLimit] = []
            newest_obs = 0
            for kind in ("primary", "secondary"):
                row = snapshot.get(kind) or {}
                used = row.get("used_percent")
                if used is None:
                    continue
                obs = row.get("observed_at", now)
                newest_obs = max(newest_obs, obs)
                item: Dict[str, Any] = {"name": f"Codex {kind}", "used_percent": used,
                                        "remaining_percent": max(0.0, 100.0 - used),
                                        "source": snap_source,
                                        "observed_at": datetime.fromtimestamp(now, timezone.utc).isoformat()}
                if row.get("window_seconds") is not None:
                    item["window_seconds"] = row["window_seconds"]
                if row.get("reset_after") is not None:
                    item["reset_at"] = datetime.fromtimestamp(
                        obs + row["reset_after"], timezone.utc).isoformat()
                limits.append(SubscriptionLimit.model_validate(item))
            if limits:
                checked_iso = datetime.fromtimestamp(newest_obs or now, timezone.utc).isoformat()
                plan_saved = next((r.get("plan") for r in snapshot.values() if isinstance(r, dict) and r.get("plan")), None)
                rc_saved = next((r.get("reset_credits") for r in snapshot.values() if isinstance(r, dict) and isinstance(r.get("reset_credits"), int)), None)
                return SubscriptionLimits(status="ok", limits=limits, checked_at=checked_iso, source=snap_source, plan=plan_saved, reset_credits_available=rc_saved)
        checked_at = datetime.now(timezone.utc).isoformat()
        if ctx.extra_config.get("passive_only"):
            # Also surface an active circuit-breaker quota cooldown when no header snapshot exists yet.
            cb_status = circuit_breaker.get_status(int(credential_id)) if credential_id is not None else {}
            remaining = cb_status.get("cooldown_remaining_seconds") or 0
            if remaining and (cb_status.get("status") == "RATE_LIMITED"):
                return SubscriptionLimits(
                    status="ok", source="passive_headers", checked_at=checked_at,
                    limits=[SubscriptionLimit.model_validate({
                        "name": "Codex", "used_percent": 100.0, "remaining_percent": 0.0,
                        "reset_at": cb_status["cooldown_until"].isoformat() if cb_status.get("cooldown_until") else None,
                        "source": "passive_headers",
                    })],
                    message="Quota exhausted (from HTTP 429); press Refresh to read full usage windows",
                )
            return SubscriptionLimits(status="unavailable", limits=[], source="passive_headers", checked_at=checked_at,
                                      message="Limits not loaded automatically — press Refresh to query Codex usage")
        try:
            access_token, account_id = await self._get_valid_access_token(ctx)
            headers = self._build_headers(access_token, account_id)
            headers["Accept"] = "application/json"
            async with self.create_http_client(ctx) as client:
                resp = await client.get(CODEX_USAGE_URL, headers=headers)
        except Exception:
            return SubscriptionLimits(status="unavailable", checked_at=checked_at,
                                      message="Codex usage authentication or request failed")
        if resp.status_code != 200:
            return SubscriptionLimits(status="unsupported" if resp.status_code in (404, 405, 501) else "unavailable",
                                      checked_at=checked_at, message=f"Codex usage returned HTTP {resp.status_code}")
        try:
            # openai/codex rust-v0.160.0: backend-client and codex-backend-openapi-models.
            data = resp.json()
            # openai/codex rust-v0.161.0 backend-client/src/types.rs: use the
            # provider count, not the size of the possibly capped credit list.
            summary = data.get("rate_limit_reset_credits")
            reset_count = summary.get("available_count") if isinstance(summary, dict) else None
            if type(reset_count) is not int or reset_count < 0:
                reset_count = None
                try:
                    async with self.create_http_client(ctx) as client:
                        details = await client.get(CODEX_RESET_CREDITS_URL, headers=headers)
                    if details.status_code == 200:
                        count = details.json().get("available_count")
                        if type(count) is int and count >= 0:
                            reset_count = count
                except Exception:
                    pass  # Optional reset metadata must not hide valid usage windows.
            plan = data.get("plan_type")
            if plan is not None and not isinstance(plan, str):
                raise ValueError("Invalid plan")
            groups = [("Codex", data.get("rate_limit"))]
            for extra in data.get("additional_rate_limits") or []:
                name = extra["limit_name"]
                if not isinstance(name, str) or not name:
                    raise ValueError("Invalid limit name")
                groups.append((name, extra.get("rate_limit")))
            limits = []
            for name, group in groups:
                if group is None:
                    continue
                for kind in ("primary", "secondary"):
                    window = group.get(f"{kind}_window")
                    if window is None:
                        continue
                    percent = window.get("used_percent")
                    if percent is None:
                        continue
                    if type(percent) not in (int, float):
                        raise ValueError("Invalid usage")
                    reset = window.get("reset_at")
                    if reset is not None and (type(reset) is not int or reset < 0):
                        raise ValueError("Invalid reset")
                    limits.append(SubscriptionLimit.model_validate({
                        "name": f"{name} {kind}", "used_percent": percent,
                        "remaining_percent": max(0, 100 - percent),
                        "window_seconds": window.get("limit_window_seconds"),
                        "reset_at": datetime.fromtimestamp(reset, timezone.utc).isoformat() if reset is not None else None,
                    }, strict=True))
            credits = data.get("credits")
            if credits is not None and credits.get("balance") is not None:
                balance = credits["balance"]
                if not isinstance(balance, str):
                    raise ValueError("Invalid credit balance")
                limits.append(SubscriptionLimit(name="Credits", remaining=float(balance), unit="credits"))
            out = SubscriptionLimits(status="ok" if limits or reset_count is not None else "unavailable", plan=plan, limits=limits,
                                     reset_credits_available=reset_count, checked_at=checked_at, source="usage_endpoint",
                                     message=None if limits else "Codex did not report numeric quotas")
            # Persist explicit Refresh result so subsequent list loads show it with its real observed_at.
            if credential_id is not None:
                saved_snap: Dict[str, Any] = {}
                for item in limits:
                    if not item.name.startswith("Codex "):
                        continue
                    k = "primary" if item.name.endswith("primary") else "secondary"
                    ra = None
                    if item.reset_at:
                        ra = max(0.0, datetime.fromisoformat(item.reset_at).timestamp() - time.time())
                    saved_snap[k] = {"used_percent": item.used_percent, "window_seconds": item.window_seconds,
                                     "reset_after": ra, "observed_at": time.time(), "source": "usage_endpoint",
                                     "plan": plan, "reset_credits": reset_count}
                if saved_snap:
                    self._subscription_snapshots[str(credential_id)] = saved_snap
                    self._snapshot_saved_at[str(credential_id)] = time.time()
                    await self._persist_quota_snapshot(credential_id, saved_snap)
            return out
        except Exception:
            return SubscriptionLimits(status="unavailable", checked_at=checked_at,
                                      message="Codex usage response was malformed")

    async def reset_subscription_limits(self, ctx: ModuleExecutionContext, redeem_request_id: str) -> SubscriptionResetResult:
        access_token, account_id = await self._get_valid_access_token(ctx)
        identity = account_id or str(ctx.extra_config.get("credential_id") or hashlib.sha256(access_token.encode()).hexdigest())
        # ponytail: one-worker double-click guard; upstream redeem_request_id handles retries.
        lock = self._reset_locks.setdefault(identity, asyncio.Lock())
        if lock.locked():
            raise normalize_upstream_error(status_code=409, response_body="Codex reset already in progress")
        async with lock:
            headers = self._build_headers(access_token, account_id)
            headers["Accept"] = "application/json"
            async with self.create_http_client(ctx, timeout=10.0) as client:
                # No automatic retries: one POST per explicit, confirmed user action.
                resp = await client.post(CODEX_RESET_CREDITS_URL + "/consume", headers=headers,
                    json={"redeem_request_id": redeem_request_id}, follow_redirects=False)
            if not 200 <= resp.status_code < 300:
                raise normalize_upstream_error(status_code=resp.status_code, response_body="Codex reset request rejected")
            return SubscriptionResetResult.model_validate(resp.json(), strict=True)

    async def _record_quota_429_snapshot(self, ctx: ModuleExecutionContext, error: RouterException) -> None:
        credential_id = ctx.extra_config.get("credential_id")
        delay = error.retry_after
        if credential_id is None or not delay:
            return
        raw = getattr(error, "raw_error", None)
        data: Dict[str, Any] = {}
        try:
            parsed = json.loads(raw) if isinstance(raw, str) else raw
            inner = parsed.get("error", parsed) if isinstance(parsed, dict) else {}
            if isinstance(inner, dict):
                data = inner
        except (ValueError, TypeError):
            pass
        window_min = data.get("limit_window_minutes")
        window_seconds = int(window_min * 60) if isinstance(window_min, (int, float)) and window_min > 0 else None
        kind = "secondary" if (window_seconds and window_seconds > 21600) else "primary"
        snapshot = self._subscription_snapshots.setdefault(str(credential_id), {})
        snapshot[kind] = {
            "used_percent": 100.0,
            "reset_after": float(delay),
            **({"window_seconds": window_seconds} if window_seconds else {}),
            "observed_at": time.time(),
        }
        await self._persist_quota_snapshot(credential_id, snapshot)

    async def validate_credentials(
        self,
        ctx: ModuleExecutionContext,
    ) -> Tuple[bool, str, int]:
        """Check authorization via the model catalog endpoint (no quota-burning generation request)."""
        raw = self._resolve_raw_tokens(ctx)
        if not (raw.get("access_token") or raw.get("refresh_token")):
            return False, "Missing CLI credentials (access_token or refresh_token required)", 0
        access_token, account_id = await self._get_valid_access_token(ctx)
        if not access_token:
            return False, "Failed to resolve valid OpenAI Codex access token", 0
        headers = self._build_headers(access_token, account_id)
        headers["Accept"] = "application/json"
        try:
            async with self.create_http_client(ctx) as client:
                resp = await client.get(CODEX_MODELS_URL, headers=headers,
                                        params={"client_version": CODEX_CLIENT_VERSION}, timeout=15.0)
        except Exception as e:
            error = normalize_upstream_error(exception=e)
            raise error
        self._capture_quota_headers(ctx, resp.headers)
        await self._maybe_persist_snapshot(ctx.extra_config.get("credential_id"))
        if resp.status_code == 200:
            try:
                models = self._parse_codex_models(resp.json(), "live")
            except ValueError:
                models = []
            return (
                True,
                f"OpenAI Codex CLI authorized (Account ID: {account_id or 'default'})",
                len(models) or len(self._manifest_models()),
            )
        body = resp.text
        header_delay = parse_retry_after(resp.headers.get("Retry-After"))
        error = normalize_upstream_error(resp.status_code, body, retry_after=header_delay)
        if error.category == ErrorCategory.RATE_LIMIT:
            error.quota_scope = "credential"
            await self._record_quota_429_snapshot(ctx, error)
        raise error

    @staticmethod
    def _manifest_models(source: str = "manifest") -> List[DiscoveredModelData]:
        catalog = json.loads(Path(__file__).with_name("manifest.json").read_text(encoding="utf-8"))["default_models"]
        return [
            DiscoveredModelData(
                provider_model_id=model["id"],
                display_name=model["name"],
                capabilities={**(model.get("capabilities") or {}), "catalog_source": source},
                context_length=model.get("context_length"),
                max_output_tokens=model.get("max_output_tokens"),
            )
            for model in catalog
        ]

    @staticmethod
    def _parse_codex_models(payload: Any, source: str) -> List[DiscoveredModelData]:
        items = payload.get("models") if isinstance(payload, dict) else None
        if not isinstance(items, list):
            return []
        models = []
        for item in items:
            if not isinstance(item, dict):
                continue
            slug = item.get("slug")
            if not isinstance(slug, str) or not slug.strip():
                continue
            if item.get("supported_in_api") is False:
                continue
            capabilities: Dict[str, Any] = {"chat": True, "streaming": True, "catalog_source": source}
            modalities = item.get("input_modalities")
            if isinstance(modalities, list):
                capabilities["vision"] = "image" in modalities
            if isinstance(item.get("supports_tools"), bool):
                capabilities["tools"] = item["supports_tools"]
            efforts = item.get("supported_reasoning_levels")
            if isinstance(efforts, list):
                names = [entry.get("effort") for entry in efforts
                         if isinstance(entry, dict) and isinstance(entry.get("effort"), str)]
                if names:
                    capabilities["reasoning_efforts"] = names
                    capabilities["reasoning"] = True
            tiers = item.get("service_tiers")
            if isinstance(tiers, list) and all(isinstance(tier, str) for tier in tiers):
                capabilities["service_tiers"] = tiers
            if isinstance(item.get("visibility"), str):
                capabilities["visibility"] = item["visibility"]
            context = item.get("context_window")
            output = item.get("max_output_tokens")
            models.append(DiscoveredModelData(
                provider_model_id=slug,
                display_name=item.get("display_name") if isinstance(item.get("display_name"), str) else slug,
                capabilities=capabilities,
                context_length=context if isinstance(context, int) and context > 0 else None,
                max_output_tokens=output if isinstance(output, int) and output > 0 else None,
            ))
        return models

    @staticmethod
    def _cached_models(entry: Dict[str, Any], source: str) -> List[DiscoveredModelData]:
        return [
            DiscoveredModelData(
                provider_model_id=item["provider_model_id"],
                display_name=item.get("display_name") or item["provider_model_id"],
                capabilities={**(item.get("capabilities") or {}), "catalog_source": source},
                context_length=item.get("context_length"),
                max_output_tokens=item.get("max_output_tokens"),
            )
            for item in entry.get("models") or []
        ]

    async def _fetch_codex_models(self, ctx: ModuleExecutionContext, key: str) -> List[DiscoveredModelData]:
        async with self._catalog_locks.setdefault(key, asyncio.Lock()):
            entry = self._model_caches.get(key)
            access_token, account_id = await self._get_valid_access_token(ctx)
            headers = self._build_headers(access_token, account_id)
            headers["Accept"] = "application/json"
            if entry and entry.get("etag"):
                headers["If-None-Match"] = entry["etag"]
            try:
                async with self.create_http_client(ctx) as client:
                    resp = await client.get(CODEX_MODELS_URL, headers=headers,
                                            params={"client_version": CODEX_CLIENT_VERSION})
                if resp.status_code == 304 and entry:
                    return self._cached_models(entry, entry.get("source", "live"))
                if resp.status_code == 200:
                    payload = resp.json()
                    models = self._parse_codex_models(payload, "live")
                    if models:
                        etag = resp.headers.get("etag")
                        self._model_caches[key] = {
                            "models": [model.model_dump() for model in models],
                            "etag": etag,
                            "source": "live",
                        }
                        return models
            except RouterException:
                raise
            except Exception:
                logger.warning("Codex model catalog fetch failed")
            if entry:
                return self._cached_models(entry, "cached")
            return self._manifest_models("manifest")

    async def list_models(
        self,
        ctx: ModuleExecutionContext,
    ) -> List[DiscoveredModelData]:
        credential_id = ctx.extra_config.get("credential_id")
        raw = self._resolve_raw_tokens(ctx)
        if credential_id is None or not (raw.get("access_token") or raw.get("refresh_token")):
            return self._manifest_models("manifest")
        key = str(credential_id)
        inflight = self._catalog_inflight.get(key)
        if inflight is not None:
            return list(await asyncio.shield(inflight))
        future = asyncio.get_running_loop().create_future()
        self._catalog_inflight[key] = future
        try:
            models = await self._fetch_codex_models(ctx, key)
        except BaseException as exc:
            if not future.done():
                future.set_exception(exc)
                future.exception()  # Mark retrieved; waiters still receive it.
            raise
        else:
            if not future.done():
                future.set_result(models)
            return models
        finally:
            self._catalog_inflight.pop(key, None)

    async def responses_native(self, payload: Dict[str, Any], ctx: ModuleExecutionContext):
        """Forward a Responses request directly to Codex without converting through Chat."""
        model = str(payload.get("model") or ctx.model_id or "gpt-6.1-sol").removeprefix("codex_cli/")
        access_token, account_id = await self._get_valid_access_token(ctx)
        headers = self._build_headers(access_token, account_id)
        cache_key = _clean_str(payload.get("prompt_cache_key"))
        if cache_key:
            session_id = hashlib.sha256(f"{ctx.extra_config.get('credential_id')}:{account_id}:{cache_key}".encode()).hexdigest()
            headers["session-id"] = session_id
            payload = {**payload, "prompt_cache_key": session_id}
        payload = {**payload, "model": model, "stream": True, "store": False}
        async with self.create_http_client(ctx) as client:
            async with client.stream("POST", CODEX_RESPONSES_URL, headers=headers, json=payload,
                                     timeout=ctx.timeout or 120.0) as resp:
                if resp.status_code != 200:
                    err_body = await resp.aread()
                    exhausted = self._capture_quota_headers(ctx, resp.headers)
                    header_delay = parse_retry_after(resp.headers.get("Retry-After"))
                    delays = [value for value in (header_delay, exhausted) if isinstance(value, (int, float)) and value >= 0]
                    error = normalize_upstream_error(
                        retry_after=max(delays) if delays else None,
                        status_code=resp.status_code,
                        response_body=err_body.decode("utf-8", errors="replace"))
                    if error.category == ErrorCategory.RATE_LIMIT and error.quota_scope not in ("model", "project"):
                        error.quota_scope = "credential"
                    raise error
                self._capture_quota_headers(ctx, resp.headers)
                await self._maybe_persist_snapshot(ctx.extra_config.get("credential_id"))
                async for event in responses_events(resp.aiter_lines()):
                    yield event

    def _cache_session_id(
        self, request: ChatCompletionRequest, ctx: ModuleExecutionContext, model: str, account_id: str,
    ) -> str:
        key: Any = request.prompt_cache_key
        if key is None:
            first_user = next((i for i, msg in enumerate(request.messages) if msg.role == "user"), len(request.messages) - 1)
            # ponytail: identical starts share a cache bucket, never conversation/turn state.
            key = [[(msg.role, PrefixAnalyzer.normalize_content(msg.content))
                    for msg in request.messages[:first_user + 1]], request.tools]
        scope = [ctx.extra_config.get("credential_id"), account_id, model, key]
        return hashlib.sha256(json.dumps(scope, ensure_ascii=False, sort_keys=True,
                                        separators=(",", ":")).encode("utf-8")).hexdigest()

    def _convert_messages_to_responses_input(self, messages: List[ChatMessage]) -> List[Dict[str, Any]]:
        return messages_to_input(messages)

    async def chat_completions(
        self,
        request: ChatCompletionRequest,
        ctx: ModuleExecutionContext,
    ) -> ChatCompletionResponse:
        model = request.model or ctx.model_id or "gpt-6.1-sol"
        model = model.removeprefix("codex_cli/")
        return await collect_chat_completion(self.stream_chat(request, ctx), model)

    async def stream_chat(
        self,
        request: ChatCompletionRequest,
        ctx: ModuleExecutionContext,
    ) -> AsyncGenerator[str, None]:
        # Codex CLI does not use sampling options; keep the caller's request intact.
        options = tool_options(request.model_copy(update={"temperature": None, "top_p": None}))
        access_token, account_id = await self._get_valid_access_token(ctx)
        model = request.model or ctx.model_id or "gpt-6.1-sol"
        if model.startswith("codex_cli/"):
            model = model[10:]

        headers = self._build_headers(access_token, account_id)
        session_id = self._cache_session_id(request, ctx, model, account_id)
        headers["session-id"] = session_id
        input_items = self._convert_messages_to_responses_input(request.messages)

        body = {
            "model": model,
            "input": input_items,
            "stream": True,
            "store": False,
        }

        body.update(options)
        body.setdefault("prompt_cache_key", session_id)

        async with self.create_http_client(ctx) as client:
            async with client.stream(
                "POST",
                CODEX_RESPONSES_URL,
                headers=headers,
                json=body,
                timeout=ctx.timeout or 120.0,
            ) as resp:
                if resp.status_code != 200:
                    err_body = await resp.aread()
                    exhausted = self._capture_quota_headers(ctx, resp.headers)
                    header_delay = parse_retry_after(resp.headers.get("Retry-After"))
                    delays = [value for value in (header_delay, exhausted)
                              if isinstance(value, (int, float)) and value >= 0]
                    error = normalize_upstream_error(
                        retry_after=max(delays) if delays else None,
                        status_code=resp.status_code,
                        response_body=err_body.decode("utf-8", errors="replace"),
                    )
                    if error.category == ErrorCategory.RATE_LIMIT and error.quota_scope not in ("model", "project"):
                        error.quota_scope = "credential"
                    raise error

                self._capture_quota_headers(ctx, resp.headers)
                chunk_id = f"chatcmpl-codex-{uuid.uuid4().hex[:12]}"
                created = int(time.time())

                async with aclosing(responses_to_chat(resp.aiter_lines(), model, chunk_id, created)) as source:
                    async for chunk in source:
                        yield chunk
