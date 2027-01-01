from types import SimpleNamespace as NS

import pytest

from app.core.admission import admission
from app.routing.engine import RoutingEngine


def test_adaptive_prefers_least_loaded_within_priority_only():
    provider = NS(id=1, configuration={}, adapter_type="openai")
    profile = NS(id=1, strategy="adaptive", randomize_keys=False)
    candidate = NS(provider=provider, credential_id=None, credential_group=None, model=None)
    a = NS(id=11, priority=1)
    b = NS(id=12, priority=1)
    c = NS(id=21, priority=2)
    # Make 11 busy, 12 idle; 21 higher priority number but idle must still come after both.
    reservations = [admission.reserve('credential', 11, concurrency=None)]
    try:
        ordered = [cred.id for cred in RoutingEngine._route_credentials(profile, candidate, [c, a, b], request=NS())]
        assert ordered == [12, 11, 21]
        profile.strategy = "priority"
        assert [cred.id for cred in RoutingEngine._route_credentials(profile, candidate, [a, b], request=NS())] == [11, 12]
    finally:
        for reservation in reservations:
            reservation.finish()


def test_admission_load_is_read_only():
    reservation = admission.reserve('credential', 77, concurrency=None)
    try:
        assert admission.load('credential', 77)[0] == 1
        assert admission.load('credential', 78) == (0, 0)
    finally:
        reservation.finish()
    assert admission.load('credential', 77)[0] == 0
