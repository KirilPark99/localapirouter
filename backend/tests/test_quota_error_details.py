"""Synthetic parser checks; no application setup, credentials, or network."""
import json
from datetime import datetime, timezone

import httpx
import pytest

from app.core import errors
from app.core.errors import ErrorCategory as Cat, RouterException, normalize_upstream_error


SERVICE = "generativelanguage.googleapis.com"
PROJECT = f"{SERVICE}:projects/123456"


def detail(kind, **fields):
    return {"@type": f"type.googleapis.com/google.rpc.{kind}", **fields}


def body(*details, message="Quota exceeded; check your plan and billing details"):
    return {"error": {"code": 429, "message": message, "details": list(details)}}


def info(**metadata):
    return detail("ErrorInfo", domain="googleapis.com", reason="RATE_LIMIT_EXCEEDED",
                  metadata={"service": SERVICE, "consumer": "projects/123456", **metadata})


def violation(**fields):
    return detail("QuotaFailure", violations=[fields])


@pytest.mark.parametrize("encoding", ["dict", "list", "json", "json_list"])
def test_unwrap_before_truncation(encoding):
    payload = body(info(), detail("RetryInfo", retryDelay="1.2s"),
                   message="x" * 400 + " ai.google.dev quota")
    payload = [payload] if "list" in encoding else payload
    payload = json.dumps(payload) if "json" in encoding else payload
    error = normalize_upstream_error(429, payload)
    assert error.retry_after == 1.2
    assert error.quota_scope == "model"
    assert error.quota_project == PROJECT
    assert error.raw_error == payload


@pytest.mark.parametrize("payload", [
    body(message="You exceeded your current quota, please check your plan and billing details. https://ai.google.dev/gemini-api/docs/rate-limits"),
    body(info()),
    body(detail("RetryInfo", retryDelay="2s")),
    body(detail("ErrorInfo", domain="generativelanguage.googleapis.com", metadata={})),
])
def test_google_boilerplate_is_not_credential_global(payload):
    assert normalize_upstream_error(429, payload).quota_scope == "model"


@pytest.mark.parametrize("fields", [
    {"quota_limit": "RequestsPerMinutePerProjectPerRegion", "quota_metric": f"{SERVICE}/requests", "quota_location": "us-central1"},
    {"quota_limit": "GenerateRequestsPerMinutePerProject", "quota_location": "global"},
])
def test_errorinfo_project_wide_quota(fields):
    error = normalize_upstream_error(429, body(info(**fields)))
    assert error.quota_scope == "project"
    assert error.quota_project == PROJECT


def test_violation_project_and_model_dimensions():
    fields = {"quotaMetric": f"{SERVICE}/generate_requests", "quotaId": "RequestsPerMinutePerProjectPerRegion",
              "quotaDimensions": {"location": "us-central1"}, "subject": "projects/123456"}
    error = normalize_upstream_error(429, body(violation(**fields)))
    assert (error.quota_scope, error.quota_project) == ("project", PROJECT)
    fields["quotaDimensions"]["model"] = "gemini-example"
    error = normalize_upstream_error(429, body(violation(**fields)))
    assert (error.quota_scope, error.quota_project) == ("model", PROJECT)


@pytest.mark.parametrize("consumer", ["projects/123456", "project:123456"])
def test_project_subject(consumer):
    error = normalize_upstream_error(429, body(violation(subject=consumer, quotaMetric=f"{SERVICE}/requests")))
    assert error.quota_project == PROJECT


@pytest.mark.parametrize("consumer", ["person@example.com", "group/team", "projects/../x", "projects/" + "x" * 200])
def test_never_infer_project_from_identity(consumer):
    assert normalize_upstream_error(429, body(info(consumer=consumer))).quota_project is None


@pytest.mark.parametrize("delay, expected", [
    ("1.2s", 1.2), ({"seconds": "2", "nanos": 500000000}, 2.5),
    ({"nanos": 1}, 1e-9), ({"seconds": 3}, 3),
    ("-1s", None), ("Infinitys", None), ("NaNs", None), ("1e300s", None),
    ("0s", None), (float("inf"), None), (True, None), ([], None),
    ({"seconds": "Infinity"}, None), ({"seconds": -1, "nanos": 1}, None),
    ({"seconds": 2, "nanos": -1}, None), ({"nanos": 1000000000}, None),
    ({"seconds": True}, None), ({"seconds": 1.5}, None),
])
def test_retryinfo_validation(delay, expected):
    assert normalize_upstream_error(429, body(detail("RetryInfo", retryDelay=delay))).retry_after == expected


@pytest.mark.parametrize("header, expected", [(5, 5), (0.5, 2), (float("inf"), 2), (-1, 2), (True, 2)])
def test_never_retry_before_valid_hints(header, expected):
    error = normalize_upstream_error(429, body(detail("RetryInfo", retryDelay="2s"),
                                             detail("RetryInfo", retryDelay="1s")), retry_after=header)
    assert error.retry_after == expected


@pytest.mark.parametrize("instant, expected", [
    ("2026-03-08T08:00:00+00:00", 23 * 3600),
    ("2026-11-01T07:00:00+00:00", 25 * 3600),
    ("2026-06-01T18:00:00+00:00", 13 * 3600),
])
def test_google_daily_reset_tracks_pacific_dst(monkeypatch, instant, expected):
    now = datetime.fromisoformat(instant)
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz or timezone.utc)
    monkeypatch.setattr(errors, "datetime", Clock, raising=False)
    payload = body(info(quota_limit="GenerateRequestsPerDayPerProjectPerModel-FreeTier"))
    error = normalize_upstream_error(429, payload)
    assert error.quota_scope == "model"
    assert error.retry_after == expected
    assert normalize_upstream_error(429, payload, retry_after=100000).retry_after == 100000
    payload["error"]["details"].append(detail("RetryInfo", retryDelay="60s"))
    assert normalize_upstream_error(429, payload).retry_after == expected


def test_openrouter_daily_utc_reset(monkeypatch):
    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return cls(2026, 10, 25, 23, 30, tzinfo=timezone.utc).astimezone(tz or timezone.utc)
    monkeypatch.setattr(errors, "datetime", Clock, raising=False)
    payload = body(message="Rate limit exceeded: free-models-per-day-high-balance")
    error = normalize_upstream_error(429, payload)
    assert (error.quota_scope, error.retry_after, error.quota_project) == ("credential", 1800, None)
    assert normalize_upstream_error(429, payload, retry_after=3000).retry_after == 3000


@pytest.mark.parametrize("status, message, category", [
    (401, "Invalid API key", Cat.AUTH_ERROR), (403, "Permission denied", Cat.AUTH_ERROR),
    (403, "Insufficient credit", Cat.UPSTREAM_5XX), (402, "Payment required", Cat.UPSTREAM_5XX),
    (400, "Invalid prompt formatting", Cat.INVALID_REQUEST), (400, "maximum context", Cat.CONTEXT_LIMIT),
    (400, "safety policy", Cat.CONTENT_POLICY), (404, "Not found", Cat.MODEL_NOT_FOUND),
    (429, "check your plan and billing details", Cat.RATE_LIMIT), (408, "Timeout", Cat.TIMEOUT),
    (503, "Offline", Cat.UPSTREAM_5XX),
])
def test_legacy_normalizations(status, message, category):
    error = normalize_upstream_error(status, {"error": {"message": message}}, retry_after=12)
    assert (error.category, error.message, error.retry_after) == (category, message, 12)
    assert error.quota_scope is None
    assert error.quota_project is None


def test_exception_and_positional_compatibility():
    assert normalize_upstream_error(exception=httpx.ReadTimeout("synthetic")).category == Cat.TIMEOUT
    assert normalize_upstream_error(exception=httpx.ConnectError("synthetic")).category == Cat.NETWORK_ERROR
    error = RouterException("legacy", Cat.RATE_LIMIT, 429, 429, 2, {}, "req", False)
    assert not error.is_retryable
    assert error.quota_scope is None
    assert error.quota_project is None
    explicit = RouterException("quota", quota_scope="project", quota_project=PROJECT)
    assert (explicit.quota_scope, explicit.quota_project) == ("project", PROJECT)


@pytest.mark.parametrize("consumer", ["project_number:123456", "projects/123456"])
def test_project_number_in_google_message(consumer):
    payload = body(message=f"Quota exceeded for quota metric '{SERVICE}/generate_requests' and limit "
                   f"'GenerateRequestsPerMinutePerProjectPerRegion' of service '{SERVICE}' "
                   f"for consumer '{consumer}'.")
    error = normalize_upstream_error(429, payload)
    assert (error.quota_scope, error.quota_project) == ("project", PROJECT)


def test_errorinfo_project_number():
    error = normalize_upstream_error(429, body(info(consumer="", project_number="123456")))
    assert error.quota_project == PROJECT


@pytest.mark.parametrize('metric,limit', [
    ('API requests', 'Request limit per minute for a region'),
    ('Generate Content API requests per minute', 'GenerateContent request limit per minute for a region'),
])
def test_actual_regional_error_wording_is_project_wide(metric, limit):
    payload = body(message=f"Quota exceeded for quota metric '{metric}' and limit '{limit}' "
                   f"of service '{SERVICE}' for consumer 'project_number:123456'.")
    error = normalize_upstream_error(429, json.dumps([payload]))
    assert (error.quota_scope, error.quota_project) == ('project', PROJECT)


def test_nested_error_array():
    payload = {"error": [body(info(), detail("RetryInfo", retryDelay="2s"))["error"]]}
    error = normalize_upstream_error(429, payload)
    assert (error.quota_scope, error.quota_project, error.retry_after) == ("model", PROJECT, 2)


@pytest.mark.parametrize("malformed", [None, "broken", [None, "broken", {"@type": "google.rpc.QuotaFailure", "violations": None}],
                                      [detail("ErrorInfo", metadata=None)], [detail("RetryInfo", retryDelay={"seconds": 10 ** 500})]])
def test_malformed_details_do_not_raise(malformed):
    payload = {"error": {"message": "ai.google.dev quota", "details": malformed}}
    assert normalize_upstream_error(429, payload).quota_scope == "model"


def test_legacy_unstructured_json_message():
    payload = json.dumps({"message": "legacy text"})
    assert normalize_upstream_error(500, payload).message == payload
