from datetime import datetime, timezone, timedelta
from math import ceil
from typing import Dict, List, Optional, Tuple
from app.core.errors import ErrorCategory, RouterException, _positive_delay
import asyncio
import logging

logger = logging.getLogger(__name__)


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


class CredentialStatus:
    HEALTHY = "HEALTHY"
    DEGRADED = "DEGRADED"
    RATE_LIMITED = "RATE_LIMITED"
    COOLDOWN = "COOLDOWN"
    INVALID = "INVALID"
    DISABLED = "DISABLED"
    UNKNOWN = "UNKNOWN"


class CircuitBreaker:
    def __init__(self, failure_threshold: int = 3, default_cooldown_seconds: float = 60.0):
        self.failure_threshold = failure_threshold
        self.default_cooldown_seconds = default_cooldown_seconds
        self._consecutive_failures: Dict[int, int] = {}
        self._cooldown_until: Dict[int, datetime] = {}
        self._account_quota_until: Dict[int, datetime] = {}
        self._model_cooldown_until: Dict[Tuple[int, str], datetime] = {}
        self._model_last_errors: Dict[Tuple[int, str], str] = {}
        self._credential_projects: Dict[int, str] = {}
        # ponytail: process-local quota memory; use shared storage for multiple workers.
        self._project_cooldown_until: Dict[str, datetime] = {}
        self._proxy_cooldown_until: Dict = {}
        # Route scope keys: (proxy_id, credential_id|None, provider_id|None); legacy (proxy_id,) = whole proxy.
        self._proxy_route_reasons: Dict[tuple, str] = {}
        self._proxy_failures: Dict[int, list] = {}
        self._statuses: Dict[int, str] = {}
        self._last_errors: Dict[int, str] = {}
        self._last_generation_at: Dict[int, datetime] = {}
        self._dirty_projects = set()
        self._dirty_generations = set()
        self._lock = asyncio.Lock()

    @staticmethod
    def _normalize_model_keys(model_id: str) -> List[str]:
        clean = model_id.strip().lower()
        keys = [clean]
        if "/" in clean:
            short = clean.split("/")[-1]
            if short and short not in keys:
                keys.append(short)
        return keys

    @staticmethod
    def _is_account_wide_quota_exhaustion(error_message: str) -> bool:
        if not error_message:
            return False
        lower_err = error_message.lower()
        return any(kw in lower_err for kw in (
            "insufficient_quota",
            "check your plan and billing",
            "billing details",
            "credit balance is too low",
            "organization has been disabled",
            "account deactivated",
            "account has been suspended",
            "account is suspended",
            "usage limit reached for this organization",
            "monthly organization quota",
        ))

    def _cleanup_expired(self, cred_id: int, now: datetime):
        cooldown = self._cooldown_until.get(cred_id)
        if cooldown and cooldown <= now:
            self._cooldown_until.pop(cred_id, None)
            if self._statuses.get(cred_id) in (CredentialStatus.COOLDOWN, CredentialStatus.RATE_LIMITED):
                self._statuses[cred_id] = CredentialStatus.DEGRADED
        quota = self._account_quota_until.get(cred_id)
        if quota and (quota <= now or not self._cooldown_until.get(cred_id)):
            self._account_quota_until.pop(cred_id, None)
        for key, deadline in list(self._model_cooldown_until.items()):
            if key[0] == cred_id and deadline <= now:
                self._model_cooldown_until.pop(key, None)
                self._model_last_errors.pop(key, None)
        for project, deadline in list(self._project_cooldown_until.items()):
            if deadline <= now:
                self._project_cooldown_until.pop(project, None)

    def availability_error(self, cred_id: int, model_id: Optional[str] = None) -> Optional[RouterException]:
        """Read-only availability diagnosis; never echo upstream messages or model IDs."""
        status = self._statuses.get(cred_id, CredentialStatus.HEALTHY)
        if status == CredentialStatus.DISABLED:
            return RouterException("Credential is disabled", ErrorCategory.MODEL_NOT_FOUND, status_code=503,
                                   reason="CREDENTIAL_DISABLED", scope="credential")
        if status == CredentialStatus.INVALID:
            return RouterException("Credential has authentication/authorization error", ErrorCategory.AUTH_ERROR,
                                   reason="AUTH_INVALID", scope="credential")

        now = datetime.now(timezone.utc)
        cooldown = self._cooldown_until.get(cred_id)
        quota = self._account_quota_until.get(cred_id)
        project = self._credential_projects.get(cred_id)
        candidates = []
        if quota and cooldown:
            # Respect the public account deadline even when tests/admin tools expire it directly.
            candidates.append((min(quota, cooldown), "credential"))
        project_quota = self._project_cooldown_until.get(project) if project is not None else None
        if project_quota:
            candidates.append((project_quota, "project"))
        if model_id:
            for model in self._normalize_model_keys(model_id):
                if (cred_id, model) in self._model_cooldown_until:
                    candidates.append((self._model_cooldown_until[(cred_id, model)], "model"))
        deadline, scope = max(candidates, key=lambda item: item[0], default=(now, "credential"))
        if deadline > now:
            remaining = (deadline - now).total_seconds()
            return RouterException(
                f"Quota is in cooldown for {ceil(remaining)}s (RATE_LIMITED)",
                ErrorCategory.RATE_LIMIT, retry_after=remaining, reason="RATE_LIMIT", scope=scope,
            )
        if cooldown and cooldown > now:
            remaining = (cooldown - now).total_seconds()
            return RouterException(
                f"Credential is in cooldown for {ceil(remaining)}s (COOLDOWN)",
                ErrorCategory.UPSTREAM_5XX, status_code=503, retry_after=remaining,
                reason="COOLDOWN", scope="credential",
            )
        return None

    def proxy_available(self, proxy_id: Optional[int], credential_id: Optional[int] = None,
                        provider_id: Optional[int] = None) -> bool:
        if proxy_id is None:
            return True
        now = datetime.now(timezone.utc)
        for key in ((proxy_id,), (proxy_id, credential_id, None), (proxy_id, None, provider_id), (proxy_id, credential_id, provider_id)):
            deadline = self._proxy_cooldown_until.get(key)
            if deadline and deadline <= now:
                self._proxy_cooldown_until.pop(key, None)
                self._proxy_route_reasons.pop(key, None)
                continue
            if deadline:
                return False
        return True

    def proxy_error(self, proxy_id: Optional[int], credential_id: Optional[int] = None,
                    provider_id: Optional[int] = None) -> Optional[RouterException]:
        if self.proxy_available(proxy_id, credential_id, provider_id) or proxy_id is None:
            return None
        now = datetime.now(timezone.utc)
        remaining = max((self._proxy_cooldown_until[k] - now).total_seconds()
                        for k in self._proxy_cooldown_until if isinstance(k, tuple) and k[0] == proxy_id and k in self._proxy_cooldown_until and self._proxy_cooldown_until[k] > now) if any(
            isinstance(k, tuple) and k[0] == proxy_id and self._proxy_cooldown_until.get(k, now) > now for k in self._proxy_cooldown_until) else 60.0
        reason = next((self._proxy_route_reasons.get(k) for k in ((proxy_id, credential_id, provider_id), (proxy_id,), (proxy_id, credential_id, None), (proxy_id, None, provider_id)) if self._proxy_route_reasons.get(k)), "PROXY_ERROR")
        return RouterException(f"Proxy transport route {proxy_id} is cooling down", ErrorCategory.NETWORK_ERROR,
                               status_code=503, retry_after=max(1.0, remaining), reason=reason or "PROXY_ERROR",
                               scope="transport", stage="connect")

    def record_proxy_failure(self, proxy_id: int, retry_after: float = 60.0, *, credential_id: Optional[int] = None,
                             provider_id: Optional[int] = None, reason: str = "PROXY_ERROR"):
        duration = _positive_delay(retry_after) or 60.0
        now = datetime.now(timezone.utc)
        deadline = now + timedelta(seconds=duration)
        # Independent confirmation on at least 3 distinct credentials of this proxy widens scope to whole proxy.
        if credential_id is not None:
            recent = [c for c, t in self._proxy_failures.get(proxy_id, []) if t > now]
            if credential_id not in recent:
                recent.append(credential_id)
            self._proxy_failures[proxy_id] = [(c, now + timedelta(seconds=duration)) for c in recent]
        key = (proxy_id,) if len({c for c, _ in self._proxy_failures.get(proxy_id, [])}) >= 3 or credential_id is None else (proxy_id, credential_id, provider_id)
        self._proxy_cooldown_until[key] = max(deadline, self._proxy_cooldown_until.get(key, deadline))
        self._proxy_route_reasons[key] = reason

    def proxy_routes_status(self) -> list:
        now = datetime.now(timezone.utc)
        out = []
        for key, until in list(self._proxy_cooldown_until.items()):
            if not isinstance(key, tuple):
                key = (key,)
            if until <= now:
                self._proxy_cooldown_until.pop(key, None)
                self._proxy_route_reasons.pop(key, None)
                continue
            out.append({"proxy_id": key[0], "credential_id": key[1] if len(key) > 1 else None,
                        "provider_id": key[2] if len(key) > 2 else None, "scope": "route" if len(key) > 1 and key[1] is not None else "proxy",
                        "reason": self._proxy_route_reasons.get(key, "PROXY_ERROR"),
                        "cooldown_remaining_seconds": round((until - now).total_seconds(), 2), "available": False})
        return sorted(out, key=lambda x: (x["proxy_id"], x["credential_id"] or 0))

    def proxy_status(self, proxy_id: int) -> dict:
        now = datetime.now(timezone.utc)
        deadline = self._proxy_cooldown_until.get((proxy_id,))
        error = round((deadline - now).total_seconds(), 2) if deadline and deadline > now else None
        return {"proxy_id": proxy_id, "cooldown_remaining_seconds": error, "available": error is None}

    def is_available(self, cred_id: int, model_id: Optional[str] = None) -> Tuple[bool, str]:
        """Check credential availability, optionally for a particular model."""
        self._cleanup_expired(cred_id, datetime.now(timezone.utc))
        error = self.availability_error(cred_id, model_id)
        return (False, error.message) if error else (True, "OK")

    def record_success(self, cred_id: int, model_id: Optional[str] = None):
        """Record successful request through this credential."""
        if not self.is_available(cred_id, model_id)[0]:
            return  # A late in-flight success cannot clear another request's cooldown.
        self._consecutive_failures[cred_id] = 0
        self._last_generation_at[cred_id] = datetime.now(timezone.utc)
        self._dirty_generations.add(cred_id)
        if self._statuses.get(cred_id) in (CredentialStatus.DEGRADED, CredentialStatus.RATE_LIMITED, CredentialStatus.COOLDOWN):
            self._statuses[cred_id] = CredentialStatus.HEALTHY
        self._cooldown_until.pop(cred_id, None)
        self._account_quota_until.pop(cred_id, None)
        self._last_errors.pop(cred_id, None)
        if model_id:
            for model in self._normalize_model_keys(model_id):
                self._model_cooldown_until.pop((cred_id, model), None)
                self._model_last_errors.pop((cred_id, model), None)

    def record_failure(
        self,
        cred_id: int,
        category: ErrorCategory,
        retry_after: Optional[float] = None,
        error_message: str = "",
        model_id: Optional[str] = None,
        *,
        quota_scope: Optional[str] = None,
        quota_project: Optional[str] = None,
        quota_limits: Optional[List[dict]] = None,
    ):
        """Record failure, retaining the longest active cooldown in each scope."""
        now = datetime.now(timezone.utc)
        self._cleanup_expired(cred_id, now)
        if quota_project:
            if self._credential_projects.get(cred_id) != quota_project:
                self._dirty_projects.add(cred_id)
            self._credential_projects[cred_id] = quota_project
        self._last_errors[cred_id] = error_message or (category.value if hasattr(category, "value") else str(category))

        if category == ErrorCategory.AUTH_ERROR:
            self._statuses[cred_id] = CredentialStatus.INVALID
            self._consecutive_failures[cred_id] = self._consecutive_failures.get(cred_id, 0) + 1
            return

        if category == ErrorCategory.RATE_LIMIT:
            self._consecutive_failures[cred_id] = self._consecutive_failures.get(cred_id, 0) + 1
            limits = quota_limits or [{'scope': quota_scope, 'retry_after': retry_after}]
            for limit in limits:
                scope = limit.get('scope')
                duration = _positive_delay(limit.get('retry_after')) or self.default_cooldown_seconds
                try:
                    deadline = now + timedelta(seconds=duration)
                except OverflowError:
                    deadline = datetime.max.replace(tzinfo=timezone.utc)
                if scope == "project" and self._credential_projects.get(cred_id):
                    project = self._credential_projects[cred_id]
                    self._project_cooldown_until[project] = max(
                        deadline, self._project_cooldown_until.get(project, deadline))
                    continue
                account_wide = (scope in ("credential", "project")
                    or (scope is None and self._is_account_wide_quota_exhaustion(error_message)))
                if not model_id or account_wide:
                    self._cooldown_until[cred_id] = max(deadline, self._cooldown_until.get(cred_id, deadline))
                    self._account_quota_until[cred_id] = max(deadline, self._account_quota_until.get(cred_id, deadline))
                    if self._statuses.get(cred_id) not in (CredentialStatus.INVALID, CredentialStatus.DISABLED):
                        self._statuses[cred_id] = CredentialStatus.RATE_LIMITED
                    continue
                for model in self._normalize_model_keys(model_id):
                    key = (cred_id, model)
                    self._model_cooldown_until[key] = max(deadline, self._model_cooldown_until.get(key, deadline))
                    self._model_last_errors[key] = error_message
            return

        if category.is_retryable:
            fails = self._consecutive_failures.get(cred_id, 0) + 1
            self._consecutive_failures[cred_id] = fails
            if fails >= self.failure_threshold:
                deadline = now + timedelta(seconds=self.default_cooldown_seconds)
                self._cooldown_until[cred_id] = max(deadline, self._cooldown_until.get(cred_id, deadline))
            if self._statuses.get(cred_id) not in (CredentialStatus.INVALID, CredentialStatus.DISABLED):
                if self._account_quota_until.get(cred_id, now) > now:
                    self._statuses[cred_id] = CredentialStatus.RATE_LIMITED
                else:
                    self._statuses[cred_id] = CredentialStatus.COOLDOWN if fails >= self.failure_threshold else CredentialStatus.DEGRADED

    def clear_auth(self, cred_id: int):
        """A confirmed new authorization removes INVALID but keeps active quotas."""
        if self._statuses.get(cred_id) == CredentialStatus.INVALID:
            self._statuses[cred_id] = CredentialStatus.HEALTHY
            self._consecutive_failures[cred_id] = 0
            self._last_errors.pop(cred_id, None)

    def reset(self, cred_id: int):
        """Reset credential state after explicit admin action, not siblings' project quota."""
        self._consecutive_failures[cred_id] = 0
        self._statuses[cred_id] = CredentialStatus.HEALTHY
        self._cooldown_until.pop(cred_id, None)
        self._account_quota_until.pop(cred_id, None)
        self._credential_projects.pop(cred_id, None)
        self._last_errors.pop(cred_id, None)
        keys_to_del = [key for key in self._model_cooldown_until if key[0] == cred_id]
        for key in keys_to_del:
            self._model_cooldown_until.pop(key, None)
            self._model_last_errors.pop(key, None)

    def get_status(self, cred_id: int, model_id: Optional[str] = None) -> dict:
        now = datetime.now(timezone.utc)
        self._cleanup_expired(cred_id, now)
        model_cooldowns = {
            model: ceil((deadline - now).total_seconds())
            for (credential, model), deadline in self._model_cooldown_until.items()
            if credential == cred_id
        }
        error = self.availability_error(cred_id, model_id)
        status = self._statuses.get(cred_id, CredentialStatus.HEALTHY)
        cooldown = None
        remaining = 0
        if error and error.retry_after:
            remaining = ceil(error.retry_after)
            cooldown = now + timedelta(seconds=error.retry_after)
            status = CredentialStatus.RATE_LIMITED if error.category == ErrorCategory.RATE_LIMIT else CredentialStatus.COOLDOWN
        elif not error:
            if status in (CredentialStatus.COOLDOWN, CredentialStatus.RATE_LIMITED):
                status = CredentialStatus.DEGRADED
            if not model_id and model_cooldowns and status == CredentialStatus.HEALTHY:
                status = CredentialStatus.DEGRADED
        return {
            "status": status,
            "consecutive_failures": self._consecutive_failures.get(cred_id, 0),
            "cooldown_remaining_seconds": remaining,
            "cooldown_until": cooldown,
            "last_error": self._last_errors.get(cred_id, None),
            "last_generation_at": self._last_generation_at.get(cred_id),
            "reason": error.reason if error else None,
            "scope": error.scope if error else None,
            "model_cooldowns": model_cooldowns,
        }

    def _export_limits(self, now: datetime) -> dict:
        limits: dict = {}

        def add(kind: str, owner, until: Optional[datetime], reason: str):
            if not until:
                return
            until = _utc(until)
            if until <= now:
                return
            key = (kind, str(owner), "")
            if key not in limits or until > limits[key][0]:
                limits[key] = (until, reason)

        for cred_id, until in self._cooldown_until.items():
            add("cooldown", cred_id, until, "COOLDOWN")
        for cred_id, until in self._account_quota_until.items():
            add("credential", cred_id, until, "RATE_LIMIT")
        for (cred_id, model), until in self._model_cooldown_until.items():
            limits[("model", str(cred_id), model)] = (_utc(until), "RATE_LIMIT")
        for project, until in self._project_cooldown_until.items():
            add("project", project, until, "RATE_LIMIT")
        for pkey, until in self._proxy_cooldown_until.items():
            owner = pkey[0] if isinstance(pkey, tuple) else pkey
            kind = "proxy" if len(pkey) == 1 else "proxy_route"
            model = ":".join(str(x or "") for x in pkey[1:]) if len(pkey) > 1 else ""
            reason = self._proxy_route_reasons.get(pkey, "PROXY_ERROR")
            deadline = _utc(until)
            if deadline > now:
                limits[(kind, str(owner), model)] = (deadline, reason)
        for cred_id, status in self._statuses.items():
            if status == CredentialStatus.INVALID:
                limits[("auth", str(cred_id), "")] = (now + timedelta(days=3650), "AUTH_INVALID")
        return limits

    async def flush(self, db=None) -> bool:
        """Persist active limits; failures keep the in-memory protection and are reported."""
        from sqlalchemy import delete, select, update
        from app.core.database import AsyncSessionLocal
        from app.models.entities import CircuitBreakerLimit, ProviderCredential, RequestLog as RequestLogModel
        now = datetime.now(timezone.utc)
        try:
            limits = self._export_limits(now)
            session = db or AsyncSessionLocal()
            own = db is None
            try:
                existing = {(r.kind, r.owner, r.model): r for r in (await session.scalars(select(CircuitBreakerLimit))).all()}
                for (kind, owner, model), (until, reason) in limits.items():
                    row = existing.pop((kind, owner, model), None)
                    if row is None:
                        session.add(CircuitBreakerLimit(kind=kind, owner=owner, model=model, until=until, reason=reason))
                    else:
                        if row.until is None or _utc(row.until) < until:
                            row.until = until
                        row.reason = reason
                for row in existing.values():
                    await session.delete(row)
                for cred_id in list(self._dirty_projects):
                    project = self._credential_projects.get(cred_id)
                    # Preserve updated_at: it is part of the response cache fingerprint.
                    await session.execute(update(ProviderCredential).where(
                        ProviderCredential.id == cred_id).values(
                        quota_project=project, updated_at=ProviderCredential.updated_at))
                for cred_id in list(self._dirty_generations):
                    at = self._last_generation_at.get(cred_id)
                    if at is not None:
                        await session.execute(update(ProviderCredential).where(
                            ProviderCredential.id == cred_id).values(
                            last_generation_at=at, updated_at=ProviderCredential.updated_at))
                if own:
                    await session.commit()
                self._dirty_projects.clear()
                self._dirty_generations.clear()
            finally:
                if own:
                    await session.close()
            return True
        except Exception:
            logger.exception("Could not persist circuit breaker limits")

    async def restore(self, db=None) -> bool:
        """Load only still-active limits before accepting requests; errors keep the breaker closed."""
        from sqlalchemy import delete, select
        from app.core.database import AsyncSessionLocal
        from app.models.entities import CircuitBreakerLimit, ProviderCredential
        now = datetime.now(timezone.utc)
        try:
            session = db or AsyncSessionLocal()
            own = db is None
            try:
                rows = (await session.scalars(select(CircuitBreakerLimit))).all()
                creds = (await session.execute(select(
                    ProviderCredential.id, ProviderCredential.status, ProviderCredential.quota_project,
                    ProviderCredential.last_generation_at))).all()
                err_map = dict((await session.execute(select(
                    ProviderCredential.id, ProviderCredential.last_error))).all())
            finally:
                if own:
                    await session.close()
        except Exception:
            logger.exception("Could not restore circuit breaker limits")
            return False

        self._consecutive_failures.clear()
        self._cooldown_until.clear()
        self._account_quota_until.clear()
        self._model_cooldown_until.clear()
        self._model_last_errors.clear()
        self._credential_projects.clear()
        self._project_cooldown_until.clear()
        self._proxy_cooldown_until.clear()
        self._statuses.clear()
        self._last_errors.clear()
        self._last_generation_at.clear()
        self._dirty_projects.clear()
        self._dirty_generations.clear()

        valid_ids = {row[0] for row in creds}
        for row in rows:
            until = _utc(row.until)
            if until <= now:
                continue
            if row.kind == "project":
                self._project_cooldown_until[row.owner] = until
                continue
            if row.kind in ("proxy", "proxy_route"):
                try:
                    pid = int(row.owner)
                    extra = tuple(int(x) if x.isdigit() else None for x in row.model.split(":")) if row.kind == "proxy_route" and row.model else ()
                    key = (pid,) if row.kind == "proxy" else (pid, *extra)
                    self._proxy_cooldown_until[key] = until
                    self._proxy_route_reasons[key] = row.reason or "PROXY_ERROR"
                except ValueError:
                    continue
                continue
            if row.kind == "auth":
                try:
                    cred_id = int(row.owner)
                except ValueError:
                    continue
                if cred_id in valid_ids:
                    self._statuses[cred_id] = CredentialStatus.INVALID
                continue
            try:
                cred_id = int(row.owner)
            except ValueError:
                continue
            if cred_id not in valid_ids:
                continue
            if row.kind == "credential":
                self._account_quota_until[cred_id] = until
                self._cooldown_until[cred_id] = max(until, self._cooldown_until.get(cred_id, until))
                if self._statuses.get(cred_id) not in (CredentialStatus.INVALID, CredentialStatus.DISABLED):
                    self._statuses[cred_id] = CredentialStatus.RATE_LIMITED
            elif row.kind == "cooldown":
                self._cooldown_until[cred_id] = max(until, self._cooldown_until.get(cred_id, until))
                if self._statuses.get(cred_id) not in (CredentialStatus.INVALID, CredentialStatus.DISABLED):
                    self._statuses[cred_id] = CredentialStatus.COOLDOWN
            elif row.kind == "model":
                self._model_cooldown_until[(cred_id, row.model)] = until
        for cred_id, status, project, last_gen in creds:
            err_text = err_map.get(cred_id) or ""
            if status == CredentialStatus.INVALID and "429" not in err_text and "rate limit" not in err_text.lower():
                self._statuses[cred_id] = CredentialStatus.INVALID
            if project:
                self._credential_projects[cred_id] = project
            if last_gen is not None:
                self._last_generation_at[cred_id] = _utc(last_gen)
        # Backfill last_generation_at from stored successful generation logs for profiles without it,
        # and persist it immediately so subsequent restarts read it directly from provider_credentials.
        missing = [cid for cid, _, _, lg in creds if lg is None]
        if missing:
            from sqlalchemy import func, update
            from app.models.entities import RequestLog as RequestLogModel
            own_s = AsyncSessionLocal()
            try:
                rows = (await own_s.execute(select(RequestLogModel.resolved_credential_id, func.max(RequestLogModel.created_at))
                    .where(RequestLogModel.resolved_credential_id.in_(missing),
                           RequestLogModel.status.in_(("SUCCESS", "FALLBACK_SUCCESS")),
                           RequestLogModel.mode != "CACHE")
                    .group_by(RequestLogModel.resolved_credential_id))).all()
                for cid, at in rows:
                    if cid and at:
                        at_utc = _utc(at)
                        self._last_generation_at[cid] = at_utc
                        await own_s.execute(update(ProviderCredential).where(
                            ProviderCredential.id == cid).values(
                            last_generation_at=at_utc, updated_at=ProviderCredential.updated_at))
                await own_s.commit()
            except Exception:
                await own_s.rollback()
                logger.debug("Could not backfill last_generation_at from request logs", exc_info=True)
            finally:
                await own_s.close()
        return True


circuit_breaker = CircuitBreaker()
