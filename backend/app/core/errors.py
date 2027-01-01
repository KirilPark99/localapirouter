from email.utils import parsedate_to_datetime
from enum import Enum
from typing import Any, Optional
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
import httpx
import json
import math
import re

class ErrorCategory(str, Enum):
    AUTH_ERROR = "AUTH_ERROR"
    RATE_LIMIT = "RATE_LIMIT"
    TIMEOUT = "TIMEOUT"
    NETWORK_ERROR = "NETWORK_ERROR"
    UPSTREAM_5XX = "UPSTREAM_5XX"
    INVALID_REQUEST = "INVALID_REQUEST"
    MODEL_NOT_FOUND = "MODEL_NOT_FOUND"
    CONTEXT_LIMIT = "CONTEXT_LIMIT"
    CONTENT_POLICY = "CONTENT_POLICY"
    UNKNOWN = "UNKNOWN"

    @property
    def is_retryable(self) -> bool:
        return self in (
            ErrorCategory.RATE_LIMIT,
            ErrorCategory.TIMEOUT,
            ErrorCategory.NETWORK_ERROR,
            ErrorCategory.UPSTREAM_5XX,
        )

    @property
    def is_fallback_eligible(self) -> bool:
        # Fallback should occur when upstream provider fails or limits, but NOT when the user sent an invalid request!
        return self in (
            ErrorCategory.RATE_LIMIT,
            ErrorCategory.TIMEOUT,
            ErrorCategory.NETWORK_ERROR,
            ErrorCategory.UPSTREAM_5XX,
            ErrorCategory.MODEL_NOT_FOUND,
        )

    @property
    def default_http_status(self) -> int:
        match self:
            case ErrorCategory.AUTH_ERROR:
                return 401
            case ErrorCategory.RATE_LIMIT:
                return 429
            case ErrorCategory.TIMEOUT:
                return 504
            case ErrorCategory.NETWORK_ERROR:
                return 502
            case ErrorCategory.UPSTREAM_5XX:
                return 502
            case ErrorCategory.INVALID_REQUEST:
                return 400
            case ErrorCategory.MODEL_NOT_FOUND:
                return 404
            case ErrorCategory.CONTEXT_LIMIT:
                return 400
            case ErrorCategory.CONTENT_POLICY:
                return 400
            case _:
                return 500

class RouterException(Exception):
    def __init__(
        self,
        message: str,
        category: ErrorCategory = ErrorCategory.UNKNOWN,
        status_code: Optional[int] = None,
        upstream_status: Optional[int] = None,
        retry_after: Optional[float] = None,
        raw_error: Optional[Any] = None,
        request_id: Optional[str] = None,
        replay_safe: bool = True,
        quota_scope: str | None = None,
        quota_project: str | None = None,
        quota_limits: list[dict[str, Any]] | None = None,
        reason: str | None = None,
        stage: str = 'upstream',
        scope: str | None = None,
    ):
        super().__init__(message)
        self.message = message
        self.category = category
        self.status_code = status_code or category.default_http_status
        self.upstream_status = upstream_status
        self.retry_after = retry_after
        self.raw_error = raw_error
        self.request_id = request_id
        self.replay_safe = replay_safe
        self.quota_scope = quota_scope
        self.quota_project = quota_project
        self.quota_limits = quota_limits
        self.stage = stage
        self.scope = scope or quota_scope or {
            ErrorCategory.AUTH_ERROR: 'credential', ErrorCategory.MODEL_NOT_FOUND: 'model',
            ErrorCategory.NETWORK_ERROR: 'transport', ErrorCategory.TIMEOUT: 'transport',
        }.get(category, 'request')
        self.reason = reason or {
            ErrorCategory.AUTH_ERROR: 'AUTH_INVALID',
            ErrorCategory.RATE_LIMIT: {'credential': 'ACCOUNT_RATE_LIMIT', 'model': 'MODEL_RATE_LIMIT',
                                       'project': 'PROJECT_RATE_LIMIT'}.get(quota_scope, 'RATE_LIMIT'),
        }.get(category, category.value)

    @property
    def is_retryable(self) -> bool:
        return self.replay_safe and self.category.is_retryable

    @property
    def is_fallback_eligible(self) -> bool:
        return self.replay_safe and self.category.is_fallback_eligible

    @property
    def retry_headers(self) -> dict[str, str]:
        delay = _positive_delay(self.retry_after)
        return {'Retry-After': str(math.ceil(delay))} if delay is not None else {}

    def to_openai_dict(self, request_id: Optional[str] = None) -> dict:
        req_id = request_id or self.request_id or "req_unknown"
        result: dict[str, Any] = {
            "error": {
                "message": self.message,
                "type": f"router_{self.category.value.lower()}",
                "code": self.category.value.lower(),
                "request_id": req_id,
            }
        }
        if self.retry_headers:
            result['error']['retry_after'] = int(self.retry_headers['Retry-After'])
        return result

def _positive_delay(value: Any) -> float | None:
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        try:
            return float(value) if math.isfinite(value) and value > 0 else None
        except (OverflowError, ValueError):
            pass
    return None


def parse_retry_after(value: Any, now: datetime | None = None) -> float | None:
    """Seconds or HTTP date; zero means expired, None means invalid/absent."""
    if not isinstance(value, str) or len(value) > 128:
        return None
    value = value.strip()
    try:
        if re.fullmatch(r'[0-9]+(?:\.[0-9]+)?', value):
            seconds = float(value)
        else:
            at = parsedate_to_datetime(value)
            if at.tzinfo is None:
                at = at.replace(tzinfo=timezone.utc)
            seconds = max(0.0, (at - (now or datetime.now(timezone.utc))).total_seconds())
        return seconds if seconds <= 2**31 - 1 else None
    except (TypeError, ValueError, OverflowError):
        return None


def _retry_delay(value: Any) -> float | None:
    # Protobuf Duration: nonnegative seconds and nanos, at most 10,000 years.
    if isinstance(value, str) and re.fullmatch(r"[0-9]{1,12}(?:\.[0-9]{1,9})?s", value):
        delay = float(value[:-1])
    elif isinstance(value, dict):
        seconds, nanos = value.get("seconds", 0), value.get("nanos", 0)
        if not all(re.fullmatch(r"[0-9]{1,12}", str(v)) for v in (seconds, nanos)):
            return None
        seconds, nanos = int(seconds), int(nanos)
        if nanos >= 1_000_000_000:
            return None
        delay = seconds + nanos / 1_000_000_000
    else:
        return None
    return _positive_delay(delay) if delay <= 315_576_000_000 else None


def _until_midnight(zone: str) -> float:
    now = datetime.now(timezone.utc)
    local = now.astimezone(ZoneInfo(zone))
    midnight = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    # Subtract in UTC: a Pacific day can be 23 or 25 hours across DST.
    return (midnight.astimezone(timezone.utc) - now).total_seconds()


def _quota_details(error: dict, message: str, retry_after: Any) -> tuple[str | None, str | None, float | None, list[dict[str, Any]] | None]:
    details = error.get("details", [])
    details = details if isinstance(details, list) else []
    google = bool(re.search(r"generativelanguage|ai\.google\.dev", message, re.I))
    records, delays, services, projects = [], [], [], []
    for item in details:
        if not isinstance(item, dict):
            continue
        kind = str(item.get("@type", "")).rsplit("/", 1)[-1]
        domain = str(item.get("domain", ""))
        google |= kind.startswith("google.rpc.") or domain == "googleapis.com" or domain.endswith(".googleapis.com")
        if kind == "google.rpc.RetryInfo":
            delay = _retry_delay(item.get("retryDelay"))
            if delay is not None:
                delays.append(delay)
        elif kind == "google.rpc.ErrorInfo":
            metadata = item.get("metadata", {})
            if isinstance(metadata, dict):
                records.append(metadata)
            services.append(domain)
        elif kind == "google.rpc.QuotaFailure":
            violations = item.get("violations", [])
            if isinstance(violations, list):
                records.extend(v for v in violations if isinstance(v, dict))

    evidence = [message]
    model = project = False
    for record in records:
        metric = str(record.get("quota_metric", record.get("quotaMetric", "")))
        services.extend((str(record.get("service", record.get("apiService", ""))), metric.split("/")[0]))
        for key in ("consumer", "subject", "project_number"):
            value = str(record.get(key, ""))
            if key == "project_number" and re.fullmatch(r"[0-9]{1,30}", value):
                projects.append(value)
            else:
                match = re.fullmatch(r"(?:projects/|project:|project_number:)([a-zA-Z0-9][a-zA-Z0-9-]{0,62})", value)
                if match:
                    projects.append(match[1])
        dimensions = record.get("quotaDimensions", {})
        model |= isinstance(dimensions, dict) and bool(dimensions.get("model"))
        evidence.extend(str(record.get(key, "")) for key in (
            "quota_limit", "quota_metric", "quota_location", "quotaId", "quotaMetric", "description"))
    service = next((s.lower() for s in services if len(s) <= 100 and re.fullmatch(r"[a-zA-Z0-9-]+\.googleapis\.com", s)), None)
    google |= service is not None
    if service is None and re.search(r"generativelanguage|ai\.google\.dev", message, re.I):
        service = "generativelanguage.googleapis.com"
    consumer = re.search(r"\bconsumer\s+['\"](?:projects/|project:|project_number:)([a-zA-Z0-9][a-zA-Z0-9-]{0,62})['\"]", message)
    if google and consumer:
        projects.append(consumer[1])
    text = " ".join(evidence).lower()
    compact = re.sub(r"[^a-z0-9]", "", text)
    model |= "permodel" in compact or bool(re.search(r"\bmodel\s*[:=]", text))
    # A project consumer identifies ownership, not a project-wide quota.
    project = ("perproject" in compact or bool(re.search(r"project[- ]wide", text))
               or bool(projects and re.search(r"\bper (?:minute|day) for a region\b", text)))
    scope = ("model" if model or not project else "project") if google else None
    quota_project = f"{service}:projects/{projects[0]}" if service and projects else None

    supplied_delay = _positive_delay(retry_after)
    if supplied_delay is not None:
        delays.append(supplied_delay)
    # OpenAI/Codex 429 bodies carry resets_in_seconds / resets_at (epoch) and limit_window_minutes.
    if str(error.get("type") or error.get("code") or "").lower() == "usage_limit_reached":
        if not scope:
            scope = "credential"
        body_delay = _positive_delay(error.get("resets_in_seconds"))
        if body_delay is not None:
            delays.append(body_delay)
        resets_at = _positive_delay(error.get("resets_at"))
        if resets_at is not None:
            until_reset = resets_at - datetime.now(timezone.utc).timestamp()
            if until_reset > 0:
                delays.append(until_reset)
    base_delay = max(delays, default=None)
    # Gemini RPD resets at midnight Pacific, not 24h from the failure.
    # https://ai.google.dev/gemini-api/docs/rate-limits
    daily = ("requests" in compact and "perday" in compact) or bool(re.search(r"\b(?:rpd|daily)\b", text))
    if service == "generativelanguage.googleapis.com" and daily:
        delays.append(_until_midnight("America/Los_Angeles"))
    # OpenRouter documents its free-model counter as requests per UTC day.
    # https://openrouter.ai/docs/api/api-reference/api-keys/get-current-api-key
    if not google and "free-models-per-day" in message.lower():
        scope = "credential"
        delays.append(_until_midnight("UTC"))
    # A response may report both project RPM and model RPD. Keep their deadlines separate:
    # otherwise model evidence hides the project quota, or RPD blocks the whole project all day.
    limits = {}
    if google:
        for record in records:
            descriptor = ' '.join(str(record.get(key, '')) for key in (
                'quota_limit', 'quota_metric', 'quota_location', 'quotaId', 'quotaMetric', 'description')).lower()
            compact_record = re.sub(r'[^a-z0-9]', '', descriptor)
            dimensions = record.get('quotaDimensions', {})
            per_model = (isinstance(dimensions, dict) and bool(dimensions.get('model'))) or 'permodel' in compact_record
            per_project = ('perproject' in compact_record or 'project-wide' in descriptor
                           or bool(projects and re.search(r'\bper (?:minute|day) for a region\b', descriptor)))
            if not (per_model or per_project):
                continue
            record_scope = 'model' if per_model else 'project'
            delay = base_delay
            if service == 'generativelanguage.googleapis.com' and ('perday' in compact_record or re.search(r'\b(?:rpd|daily)\b', descriptor)):
                delay = max(delay or 0, _until_midnight('America/Los_Angeles'))
            previous = limits.get(record_scope)
            limits[record_scope] = max(previous or 0, delay or 0) or None
    mixed_limits = ([{'scope': key, 'retry_after': value} for key, value in limits.items()]
                    if len(limits) > 1 else None)
    if mixed_limits:
        scope = 'project'
    return scope, quota_project, max(delays, default=None), mixed_limits


def normalize_upstream_error(
    status_code: Optional[int] = None,
    response_body: Optional[Any] = None,
    exception: Optional[Exception] = None,
    retry_after: Optional[float] = None,
) -> RouterException:
    """Normalize any upstream HTTP status code, response body, or Python exception into RouterException."""
    if exception is not None:
        if isinstance(exception, httpx.ProxyError):
            # Proxy handshake/connect failed before target request bytes were sent: replay on another exit is safe.
            return RouterException('Upstream proxy connection failed', ErrorCategory.NETWORK_ERROR,
                                   reason='PROXY_ERROR', stage='connect', scope='transport', replay_safe=True)
        if isinstance(exception, (httpx.TimeoutException, TimeoutError)):
            return RouterException(
                message=f"Upstream request timed out: {type(exception).__name__}",
                category=ErrorCategory.TIMEOUT,
                status_code=504,
                raw_error=str(exception)
            )
        if isinstance(exception, (httpx.ConnectError, httpx.NetworkError, httpx.RemoteProtocolError)):
            return RouterException(
                message=f"Network error connecting to upstream: {type(exception).__name__}",
                category=ErrorCategory.NETWORK_ERROR,
                status_code=502,
                raw_error=str(exception)
            )

    # Unwrap the complete Google object/array before any display truncation.
    parsed_body = response_body
    if isinstance(parsed_body, str):
        try:
            parsed_body = json.loads(parsed_body)
        except (ValueError, TypeError):
            pass
    if isinstance(parsed_body, list):
        parsed_body = next((item for item in parsed_body if isinstance(item, dict) and "error" in item), {})
    error_details = parsed_body.get("error", parsed_body) if isinstance(parsed_body, dict) else {}
    if isinstance(error_details, list):
        error_details = next((item for item in error_details if isinstance(item, dict)), {})
        parsed_body = {"error": error_details}
    error_details = error_details if isinstance(error_details, dict) else {}
    # Parse response body message if available
    err_msg = ""
    if isinstance(parsed_body, dict):
        if "error" in parsed_body:
            err = parsed_body["error"]
            if isinstance(err, dict):
                err_msg = str(err.get("message") or "")
            elif isinstance(err, str):
                err_msg = err
        elif "message" in parsed_body:
            err_msg = str(parsed_body["message"])
        elif "detail" in parsed_body:
            err_msg = str(parsed_body["detail"])
        if isinstance(response_body, str) and "error" not in parsed_body:
            err_msg = response_body[:300]
    elif isinstance(response_body, str):
        err_msg = response_body[:300]

    if not err_msg and exception is not None:
        err_msg = str(exception)

    category = ErrorCategory.UNKNOWN
    if status_code is not None:
        if status_code == 401:
            category = ErrorCategory.AUTH_ERROR
            if not err_msg:
                err_msg = "Upstream authentication failed (invalid API key or unauthorized)"
        elif status_code == 402:
            # Provider billing failure; another candidate can still serve the request.
            category = ErrorCategory.UPSTREAM_5XX
            if not err_msg:
                err_msg = "Upstream payment required (402)"
        elif status_code == 403:
            lower_msg = err_msg.lower()
            if any(kw in lower_msg for kw in (
                "credit",
                "balance",
                "quota",
                "free tier",
                "capacity",
                "billing",
                "payment",
                "region",
                "country",
                "territory",
                "unsupported",
                "error from provider",
                "provider error",
            )):
                category = ErrorCategory.UPSTREAM_5XX
            else:
                category = ErrorCategory.AUTH_ERROR
            if not err_msg:
                err_msg = "Upstream authentication failed or access forbidden (403)"
        elif status_code == 429:
            category = ErrorCategory.RATE_LIMIT
            if not err_msg:
                err_msg = "Upstream rate limit exceeded (429)"
        elif status_code == 404:
            category = ErrorCategory.MODEL_NOT_FOUND
            if not err_msg:
                err_msg = "Upstream model or resource not found (404)"
        elif status_code == 400:
            lower_msg = err_msg.lower()
            if "context" in lower_msg or "maximum context" in lower_msg or "too many tokens" in lower_msg:
                category = ErrorCategory.CONTEXT_LIMIT
            elif "safety" in lower_msg or "policy" in lower_msg or "content_filter" in lower_msg:
                category = ErrorCategory.CONTENT_POLICY
            elif any(kw in lower_msg for kw in (
                "error from provider",
                "provider error",
                "upstream",
                "free tier",
                "only be used in",
                "quota",
                "credit",
                "balance",
                "billing",
                "subscription",
                "plan",
                "tier",
                "payment",
                "capacity",
                "overloaded",
                "unavailable",
                "not available",
                "upgrade",
                "restricted",
                "region",
                "country",
                "territory",
                "disabled",
                "access denied",
                "permission denied",
                "not allowed",
                "forbidden",
                "temporarily",
                "suspended",
                "account",
                "console",
                "gateway",
            )):
                category = ErrorCategory.UPSTREAM_5XX
            elif any(kw in lower_msg for kw in (
                "rate limit",
                "too many requests",
                "requests per minute",
                "tokens per minute",
                "exceeded limit",
                "retry after",
            )):
                category = ErrorCategory.RATE_LIMIT
            elif any(kw in lower_msg for kw in (
                "model not found",
                "does not exist",
                "unsupported model",
                "model is not supported",
                "unknown model",
                "invalid model",
            )):
                category = ErrorCategory.MODEL_NOT_FOUND
            else:
                category = ErrorCategory.INVALID_REQUEST
            if not err_msg:
                err_msg = "Bad request sent to upstream"
        elif status_code == 408:
            category = ErrorCategory.TIMEOUT
            if not err_msg:
                err_msg = "Upstream request timeout (408)"
        elif 500 <= status_code <= 599:
            category = ErrorCategory.UPSTREAM_5XX
            if not err_msg:
                err_msg = f"Upstream service error ({status_code})"
    else:
        if not err_msg:
            err_msg = "An unexpected error occurred contacting upstream"

    code = str(error_details.get('code') or error_details.get('type') or '').lower()
    reason = scope = None
    if code in ('model_not_allowed', 'model_access_denied', 'model_restricted', 'err_model_restricted'):
        category, reason, scope = ErrorCategory.MODEL_NOT_FOUND, 'MODEL_RESTRICTED', 'model'
    elif code in ('unsupported_tool', 'tools_not_supported', 'tool_unsupported'):
        category, reason = ErrorCategory.INVALID_REQUEST, 'TOOL_UNSUPPORTED'
    elif code in ('invalid_token', 'invalid_api_key', 'token_expired', 'expired_token'):
        category = ErrorCategory.AUTH_ERROR
        reason = 'AUTH_EXPIRED' if 'expired' in code else 'AUTH_INVALID'
    elif code in ('insufficient_quota', 'quota_exhausted', 'rate_limit_exceeded', 'usage_limit_reached'):
        category = ErrorCategory.RATE_LIMIT
        if code != 'rate_limit_exceeded':
            reason = 'QUOTA_EXHAUSTED'
    elif code in ('overloaded_error', 'server_overloaded'):
        category, reason, scope = ErrorCategory.UPSTREAM_5XX, 'PROVIDER_OVERLOADED', 'provider'
    elif status_code == 403 and category == ErrorCategory.AUTH_ERROR:
        # A permission error does not establish that the whole credential is invalid.
        reason, scope = 'ACCESS_DENIED', 'request'
    quota_scope = quota_project = quota_limits = None
    if category == ErrorCategory.RATE_LIMIT:
        quota_scope, quota_project, retry_after, quota_limits = _quota_details(error_details, err_msg, retry_after)

    return RouterException(
        message=err_msg or f"Upstream error {status_code}",
        category=category,
        upstream_status=status_code,
        reason=reason, scope=scope,
        retry_after=retry_after,
        raw_error=response_body,
        quota_scope=quota_scope,
        quota_project=quota_project,
        quota_limits=quota_limits,
    )
