from datetime import datetime, timezone, timedelta
from math import ceil
from typing import Dict, List, Optional, Tuple
from app.core.errors import ErrorCategory, RouterException, _positive_delay
import asyncio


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
        self._statuses: Dict[int, str] = {}
        self._last_errors: Dict[int, str] = {}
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
            return RouterException("Credential is disabled", ErrorCategory.MODEL_NOT_FOUND, status_code=503)
        if status == CredentialStatus.INVALID:
            return RouterException("Credential has authentication/authorization error", ErrorCategory.AUTH_ERROR)

        now = datetime.now(timezone.utc)
        cooldown = self._cooldown_until.get(cred_id)
        quota = self._account_quota_until.get(cred_id)
        # Respect the public account deadline even when tests/admin tools expire it directly.
        quota_deadlines = [min(quota, cooldown)] if quota and cooldown else []
        project = self._credential_projects.get(cred_id)
        project_quota = self._project_cooldown_until.get(project) if project is not None else None
        if project_quota:
            quota_deadlines.append(project_quota)
        if model_id:
            quota_deadlines.extend(
                self._model_cooldown_until[(cred_id, model)]
                for model in self._normalize_model_keys(model_id)
                if (cred_id, model) in self._model_cooldown_until
            )
        deadline = max(quota_deadlines, default=now)
        if deadline > now:
            remaining = (deadline - now).total_seconds()
            return RouterException(
                f"Quota is in cooldown for {ceil(remaining)}s (RATE_LIMITED)",
                ErrorCategory.RATE_LIMIT, retry_after=remaining,
            )
        if cooldown and cooldown > now:
            remaining = (cooldown - now).total_seconds()
            return RouterException(
                f"Credential is in cooldown for {ceil(remaining)}s (COOLDOWN)",
                ErrorCategory.UPSTREAM_5XX, status_code=503, retry_after=remaining,
            )
        return None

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

    def reset(self, cred_id: int):
        """Reset credential state after auth replacement, not its siblings' project quota."""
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
            "model_cooldowns": model_cooldowns,
        }


circuit_breaker = CircuitBreaker()
