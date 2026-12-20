"""Synthetic breaker tests: no settings, database, credentials or provider calls."""
from datetime import datetime, timedelta, timezone

import pytest

from app.core import circuit_breaker as module
from app.core.circuit_breaker import CircuitBreaker, CredentialStatus
from app.core.errors import ErrorCategory, RouterException


@pytest.fixture
def clock(monkeypatch):
    class Clock(datetime):
        current = datetime(2026, 1, 1, tzinfo=timezone.utc)

        @classmethod
        def now(cls, tz=None):
            return cls.current

    monkeypatch.setattr(module, "datetime", Clock)
    return Clock


def limited(breaker, cred=1, model="gemini-flash", seconds: float = 60, **scope):
    breaker.record_failure(cred, ErrorCategory.RATE_LIMIT, seconds,
                           "SECRET: check your plan and billing details", model, **scope)


def assert_quota(breaker, cred, model=None, remaining=None):
    error = breaker.availability_error(cred, model)
    assert isinstance(error, RouterException)
    assert (error.category, error.status_code) == (ErrorCategory.RATE_LIMIT, 429)
    assert error.retry_after > 0
    assert "SECRET" not in error.message
    assert len(error.message) < 200
    if remaining is not None:
        assert error.retry_after == pytest.approx(remaining)
    return error


def test_explicit_model_scope_beats_generic_billing_text(clock):
    breaker = CircuitBreaker()
    limited(breaker, model="google/Gemini-Flash", quota_scope="model")
    assert_quota(breaker, 1, "gemini-flash", 60)
    assert breaker.is_available(1, "gemini-pro") == (True, "OK")
    assert breaker.availability_error(1) is None
    assert breaker.get_status(1)["status"] == CredentialStatus.DEGRADED
    state = breaker.get_status(1, "gemini-flash")
    assert state["status"] == CredentialStatus.RATE_LIMITED
    assert state["cooldown_until"] == clock.current + timedelta(seconds=60)


@pytest.mark.parametrize("scope", [None, "credential"])
def test_legacy_and_explicit_credential_scope(clock, scope):
    breaker = CircuitBreaker()
    limited(breaker, quota_scope=scope)
    assert_quota(breaker, 1, "different-model", 60)
    assert breaker.get_status(1)["status"] == CredentialStatus.RATE_LIMITED
    assert breaker.availability_error(2, "gemini-flash") is None


def test_project_blocks_only_learned_siblings_and_all_models(clock):
    breaker = CircuitBreaker()
    # A model quota also teaches identity; no provider/name/email heuristics.
    limited(breaker, 2, seconds=1, quota_scope="model", quota_project="projects/123")
    limited(breaker, 3, seconds=1, quota_scope="model", quota_project="projects/456")
    clock.current += timedelta(seconds=2)
    limited(breaker, quota_scope="project", quota_project="projects/123")
    for cred in (1, 2):
        for model in (None, "gemini-flash", "another-model"):
            assert_quota(breaker, cred, model, 60)
        assert breaker.get_status(cred)["status"] == CredentialStatus.RATE_LIMITED
        assert breaker.get_status(cred)["cooldown_remaining_seconds"] == 60
    for cred in (3, 4):
        assert breaker.availability_error(cred, "another-model") is None
    breaker.record_success(2, "another-model")
    assert_quota(breaker, 2, "another-model", 60)
    clock.current += timedelta(seconds=60)
    assert breaker.is_available(2, "another-model") == (True, "OK")
    assert not breaker._project_cooldown_until


def test_project_without_identity_still_blocks_own_credential(clock):
    breaker = CircuitBreaker()
    limited(breaker, quota_scope="project")
    assert_quota(breaker, 1, "other")
    assert breaker.availability_error(2, "other") is None


def test_reset_forgets_mapping_but_preserves_shared_quota(clock):
    breaker = CircuitBreaker()
    limited(breaker, 2, seconds=1, quota_scope="model", quota_project="projects/123")
    clock.current += timedelta(seconds=2)
    limited(breaker, quota_scope="project", quota_project="projects/123")
    breaker.reset(1)
    assert breaker.availability_error(1, "other") is None
    assert_quota(breaker, 2, "other")
    limited(breaker, 1, seconds=1, quota_scope="model", quota_project="projects/456")
    assert breaker.availability_error(1, "other") is None


@pytest.mark.parametrize("scope", ["model", "credential", "project"])
def test_late_failures_never_shorten_cooldown(clock, scope):
    breaker = CircuitBreaker()
    kwargs = {"quota_scope": scope, "quota_project": "projects/123"}
    limited(breaker, seconds=120, **kwargs)
    clock.current += timedelta(seconds=10)
    limited(breaker, seconds=5, **kwargs)
    breaker.record_success(1, "gemini-flash")
    assert_quota(breaker, 1, "gemini-flash", 110)
    clock.current += timedelta(seconds=110)
    assert breaker.availability_error(1, "gemini-flash") is None
    assert breaker.get_status(1, "gemini-flash")["cooldown_remaining_seconds"] == 0


@pytest.mark.parametrize("category", [ErrorCategory.UPSTREAM_5XX, ErrorCategory.TIMEOUT,
                                       ErrorCategory.NETWORK_ERROR])
def test_service_cooldown_is_not_a_rate_or_auth_error(clock, category):
    breaker = CircuitBreaker(failure_threshold=1)
    breaker.record_failure(1, category, error_message="SECRET")
    error = breaker.availability_error(1, "model")
    assert (error.category, error.status_code) == (ErrorCategory.UPSTREAM_5XX, 503)
    assert error.retry_after > 0
    assert "SECRET" not in error.message
    clock.current += timedelta(seconds=60)
    assert breaker.availability_error(1) is None
    assert breaker.get_status(1)["status"] == CredentialStatus.DEGRADED


def test_terminal_statuses_and_read_only_availability(clock):
    breaker = CircuitBreaker()
    breaker.record_failure(1, ErrorCategory.AUTH_ERROR, error_message="SECRET")
    assert breaker.availability_error(1).category == ErrorCategory.AUTH_ERROR
    assert breaker.availability_error(1).status_code == 401
    breaker._statuses[2] = CredentialStatus.DISABLED
    error = breaker.availability_error(2)
    assert (error.category, error.status_code) == (ErrorCategory.MODEL_NOT_FOUND, 503)
    limited(breaker, 3, quota_scope="credential")
    clock.current += timedelta(seconds=61)
    before = {name: dict(value) for name, value in vars(breaker).items() if isinstance(value, dict)}
    assert breaker.availability_error(3) is None
    assert before == {name: dict(value) for name, value in vars(breaker).items() if isinstance(value, dict)}


def test_late_service_failure_does_not_relabel_or_shorten_quota(clock):
    breaker = CircuitBreaker(failure_threshold=1)
    limited(breaker, seconds=120, quota_scope="credential")
    clock.current += timedelta(seconds=10)
    breaker.record_failure(1, ErrorCategory.UPSTREAM_5XX)
    assert_quota(breaker, 1, "other", 110)


def test_legacy_late_failure_preserves_longer_deadline(clock):
    breaker = CircuitBreaker()
    breaker.record_failure(1, ErrorCategory.RATE_LIMIT, 120)
    clock.current += timedelta(seconds=10)
    breaker.record_failure(1, ErrorCategory.RATE_LIMIT, 5)
    assert breaker.get_status(1)["cooldown_remaining_seconds"] == 110


def test_model_and_project_status_do_not_hide_longer_account_cooldown(clock):
    breaker = CircuitBreaker()
    limited(breaker, seconds=120, quota_scope="credential")
    limited(breaker, seconds=10, quota_scope="model")
    state = breaker.get_status(1, "gemini-flash")
    assert state["cooldown_remaining_seconds"] == 120
    assert state["cooldown_until"] == clock.current + timedelta(seconds=120)


def test_short_quota_does_not_relabel_longer_service_cooldown_after_expiry(clock):
    breaker = CircuitBreaker(failure_threshold=1, default_cooldown_seconds=120)
    breaker.record_failure(1, ErrorCategory.TIMEOUT)
    limited(breaker, seconds=10, quota_scope="credential")
    assert_quota(breaker, 1, remaining=10)
    clock.current += timedelta(seconds=11)
    error = breaker.availability_error(1)
    assert (error.category, error.status_code, error.retry_after) == (ErrorCategory.UPSTREAM_5XX, 503, 109)
    assert breaker.get_status(1)["status"] == CredentialStatus.COOLDOWN


def test_project_identity_is_learned_from_any_parsed_failure(clock):
    breaker = CircuitBreaker()
    breaker.record_failure(2, ErrorCategory.UPSTREAM_5XX, quota_project="projects/123")
    limited(breaker, quota_scope="project", quota_project="projects/123")
    assert_quota(breaker, 2, "other")
    assert breaker.availability_error(3, "other") is None


def test_late_failures_cannot_clear_terminal_status(clock):
    breaker = CircuitBreaker(failure_threshold=1)
    breaker.record_failure(1, ErrorCategory.AUTH_ERROR)
    limited(breaker, quota_scope="credential")
    breaker.record_failure(1, ErrorCategory.UPSTREAM_5XX)
    assert breaker.availability_error(1).category == ErrorCategory.AUTH_ERROR
    assert breaker.get_status(1)["status"] == CredentialStatus.INVALID
    breaker.reset(1)
    assert breaker.availability_error(1) is None
    assert 1 not in breaker._account_quota_until


def test_mixed_model_daily_and_project_rpm_keep_independent_deadlines(clock,monkeypatch):
    from app.core import errors
    from app.core.errors import normalize_upstream_error
    monkeypatch.setattr(errors,'datetime',clock)
    service='generativelanguage.googleapis.com'
    payload={'error':{'code':429,'message':'Quota exceeded','details':[
        {'@type':'type.googleapis.com/google.rpc.ErrorInfo','metadata':{'service':service,'consumer':'projects/123'}},
        {'@type':'type.googleapis.com/google.rpc.RetryInfo','retryDelay':'30s'},
        {'@type':'type.googleapis.com/google.rpc.QuotaFailure','violations':[
            {'quotaMetric':service+'/requests','quotaId':'RequestsPerMinutePerProjectPerRegion'},
            {'quotaMetric':service+'/generate_requests','quotaId':'GenerateRequestsPerDayPerProjectPerModel',
             'quotaDimensions':{'model':'gemini-flash'}}]}]}}
    error=normalize_upstream_error(429,payload)
    breaker=CircuitBreaker()
    breaker.record_failure(1,error.category,error.retry_after,error.message,'gemini-flash',
        quota_scope=error.quota_scope,quota_project=error.quota_project,quota_limits=error.quota_limits)
    assert_quota(breaker,1,'gemini-flash',8*3600)
    assert_quota(breaker,1,'other-model',30)
    assert breaker.get_status(1)['consecutive_failures']==1
    clock.current+=timedelta(seconds=31)
    assert breaker.availability_error(1,'other-model') is None
    assert_quota(breaker,1,'gemini-flash',8*3600-31)


def test_fractional_cooldown_is_positive_and_diagnostics_are_bounded(clock):
    breaker = CircuitBreaker()
    limited(breaker, model="SECRET" * 1000, seconds=0.2, quota_scope="model")
    assert_quota(breaker, 1, "SECRET" * 1000, 0.2)
    available, reason = breaker.is_available(1, "SECRET" * 1000)
    assert not available and "SECRET" not in reason and len(reason) < 200
    assert breaker.get_status(1, "SECRET" * 1000)["cooldown_remaining_seconds"] == 1


@pytest.mark.parametrize('seconds', [float('inf'), float('nan'), True, -1])
def test_malformed_retry_delay_cannot_break_availability(clock, seconds):
    breaker = CircuitBreaker()
    limited(breaker, seconds=seconds, quota_scope='model')
    assert_quota(breaker, 1, 'gemini-flash', 60)


def test_valid_protobuf_max_delay_cannot_overflow_datetime(clock):
    breaker = CircuitBreaker()
    limited(breaker, seconds=315_576_000_000, quota_scope='model')
    assert_quota(breaker, 1, 'gemini-flash')
