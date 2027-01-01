import time
from types import SimpleNamespace as NS

from app.routing.cache_affinity import SessionAffinity


def test_session_affinity_isolated_and_soft():
    affinity = SessionAffinity()
    candidates = [NS(id=1), NS(id=2)]
    args = dict(provider_id=3, model_id='m', protocol='chat', session_key='s')
    affinity.bind(router_key_id=1, credential_id=2, **args)
    assert affinity.resolve(router_key_id=1, candidates=candidates, **args) == [candidates[1], candidates[0]]
    assert affinity.resolve(router_key_id=2, candidates=candidates, **args) == candidates
    assert affinity.resolve(router_key_id=1, candidates=[candidates[0]], **args) == [candidates[0]]
    affinity.bind(router_key_id=1, credential_id=None, **args)
    assert affinity.resolve(router_key_id=1, candidates=candidates, **args) == candidates
