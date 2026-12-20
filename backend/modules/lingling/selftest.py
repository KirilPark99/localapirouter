"""Offline native API check. Run from project root:
backend/.venv/bin/python -I -B backend/modules/lingling/selftest.py
"""
import ast
import importlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
from contextlib import ExitStack
from types import ModuleType, SimpleNamespace
from unittest.mock import MagicMock, patch

HERE = Path(__file__).resolve().parent
SOURCE = Path('/home/kiril/PythonProjects/lingling')


def check():
    home = Path.home()
    forbidden = [home / name for name in ('.config', '.codex', '.gemini', '.antigravity',
                 '.local/share/opencode', '.hermes/vault', '.hermes/.env')]
    forbidden += [HERE.parents[2] / 'myairouter.db', HERE.parents[1] / 'myairouter.db']
    def guard(event, args):
        if event == 'open' and isinstance(args[0], (str, bytes, os.PathLike)):
            path = Path(os.fsdecode(args[0])).resolve()
            if path.name == '.env' or any(path == item or item in path.parents for item in forbidden):
                raise AssertionError('Host credentials/production databases are forbidden')
        if event in ('socket.connect', 'socket.getaddrinfo', 'subprocess.Popen', 'os.kill', 'os.killpg'):
            raise AssertionError('Network/real processes are forbidden')
    sys.addaudithook(guard)
    tree = ast.parse((HERE / 'handler.py').read_text())
    boundary = next(i for i, node in enumerate(tree.body) if isinstance(node, ast.If)
                    and '__name__' in ast.unparse(node.test))
    worker = ModuleType('lingling_worker_check')
    exec(compile(ast.Module(body=tree.body[:boundary], type_ignores=[]), str(HERE / 'handler.py'), 'exec'), worker.__dict__)
    sys.path.insert(0, str(SOURCE))

    class TransportReady(BaseException):
        """Stop after native readiness, before any relay/client can start."""

    scratch = os.environ.get('TMPDIR', '/home/kiril/.hermes/cache/scratch')
    with tempfile.TemporaryDirectory(prefix='lingling-compat-', dir=scratch) as temp:
        root = Path(temp)
        with patch.dict(os.environ, {'LINGLING_DATA_DIR': temp, 'HOME': temp}):
            lanes, health, mitm, proof, relay, netutil = (importlib.import_module(f'lingling.{name}')
                for name in ('lanes', 'health', 'mitm', 'proof', 'relay', 'netutil'))
            gets = []
            def metadata_get(port, host, path, *args, **kwargs):
                gets.append((host, path))
                return (200, b'{"IsTor":true,"IP":"203.0.113.1"}') if host == 'check.torproject.org' else (200, b'{"data":[]}')
            def start_lanes(self, owned):
                assert self.root == root
                for lane in owned:
                    assert not lane.running(), 'Foreign listeners cannot establish ownership'
                    lane.process = SimpleNamespace(poll=lambda: None)
                    assert lane.running()

            for mode in ('tor', 'proxy', 'mixed'):
                cfg = dict(root=temp, password='synthetic', transport_mode=mode, proxy_policy='priority',
                    proxy_urls=[] if mode == 'tor' else ['http://fixture.invalid:8080'], lanes=1,
                    tor_path='/bin/true', countries=['us'], fallback_countries=[], preferred_countries=[],
                    startup_timeout=1, opencode_path='/bin/true')
                output, reached = io.StringIO(), False
                gets.clear()
                with ExitStack() as patches:
                    for target, name, value in [
                        (sys, 'stdin', io.StringIO(json.dumps(cfg) + '\n')), (sys, 'stdout', output),
                        (worker.signal, 'signal', MagicMock()), (worker.threading.Thread, 'start', MagicMock()),
                        (lanes.TorManager, '_geoip_path', lambda self: root / 'tools/geoip'),
                        (lanes.TorManager, 'setup_lanes', lambda self: None),
                        (lanes.TorManager, 'start_lanes', start_lanes),
                        (lanes.TorManager, 'lane_bootstrap_pct', lambda self, lane: 100),
                        (lanes.TorManager, 'stop_all', MagicMock()),
                        (health.HealthDaemon, 'reachable', lambda self, lane, **kw: 200),
                        (netutil, 'bindable', lambda *args, **kwargs: True),
                        (netutil, 'https_get_via_socks', metadata_get),
                        (netutil, 'https_via_socks', MagicMock(side_effect=AssertionError('Readiness must not generate'))),
                        (health.HealthDaemon, 'start', MagicMock()), (health.HealthDaemon, 'stop', MagicMock()),
                        (mitm, 'CertShop', lambda path: SimpleNamespace(ca_pem_path=path / 'ca.pem')),
                        (proof, 'make_emitter', lambda path: MagicMock()),
                        (relay, 'Relay', MagicMock(side_effect=TransportReady)),
                    ]:
                        patches.enter_context(patch.object(target, name, value))
                    try:
                        worker._worker()
                    except TransportReady:
                        reached = True
                if mode == 'tor':
                    assert reached, output.getvalue()
                    assert ('opencode.ai', '/zen/v1/models') in gets, 'Tor readiness must not depend on a MiMo generation'
                else:
                    assert not reached
                    assert json.loads(output.getvalue())['error_code'] == 'proxy_pool_unsupported'
    quota_branch = next(node for node in ast.walk(tree) if isinstance(node, ast.If)
        and ast.unparse(node.test) == "kind == 'session.status'")
    captured = []
    def normalize(**kwargs):
        captured.append(kwargs)
        return RuntimeError('synthetic quota')
    status = {'type':'retry','message':'Free usage exceeded, subscribe to Go',
              'action':{'reason':'free_tier_limit'},'next':(1000 + 60) * 1000}
    scope = {'kind':'session.status','props':{'status':status},
             'time':SimpleNamespace(time=lambda:1000),'normalize_upstream_error':normalize}
    branch = compile(ast.Module(body=[quota_branch],type_ignores=[]),'native-quota-branch','exec')
    try:
        exec(branch,scope)
        raise AssertionError('Native free-tier quota must not wait for the router timeout')
    except RuntimeError as exc:
        assert str(exc) == 'synthetic quota'
    assert captured[-1]['status_code'] == 429 and captured[-1]['retry_after'] == 60
    captured.clear()
    status['action'] = {'reason':'transient_provider_error'}
    exec(branch,scope)
    assert not captured, 'Preserve native recovery for transient failures'
    print('3 native API + 2 quota event checks passed; no accounts, network or processes')


if __name__ == '__main__':
    check()
