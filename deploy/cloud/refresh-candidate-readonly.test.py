"""Test the refresh against fake Docker effects and a durable local receipt."""
from copy import deepcopy
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('refresh', Path(__file__).with_name('refresh-candidate-readonly.py'))
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)
route = refresh.route
PREVIOUS = {'revision': '1' * 40, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + '2' * 64}
PLAN = {'planHash': '3' * 64, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + '4' * 64,
        'revision': '5' * 40, 'previousReceiptSha256': '6' * 64,
        'importReceiptSha256': '7' * 64, 'importArchiveSha256': '8' * 64}


class TestRefresh(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        (root / 'public-readonly').mkdir()
        self.enterContext(patch.object(refresh, 'ROOT', root))
        self.enterContext(patch.object(refresh.runtime, 'ROOT', root))
        self.enterContext(patch.object(refresh.runtime, 'private', side_effect=lambda file: file.read_bytes()))
        self.apps = {route.APP: True}
        self.calls = []
        self.fail_candidate = False
        self.enterContext(patch.object(refresh.runtime, 'source_target'))
        self.enterContext(patch.object(route, 'inspect_app'))
        self.enterContext(patch.object(route.source, 'prove', return_value={'finalFencedSnapshot': True}))
        self.enterContext(patch.object(refresh.base, 'inspect', side_effect=self.inspect))
        self.enterContext(patch.object(refresh.base, 'run', side_effect=self.command))
        self.enterContext(patch.object(refresh.base, 'secure_file', side_effect=lambda file, data: file.write_text(data)))
        self.enterContext(patch.object(route, 'create_readonly_app', side_effect=self.create))
        self.enterContext(patch.object(route, 'verify_public', side_effect=self.verify))

    def inspect(self, kind, app, optional=False):
        if optional and app not in self.apps:
            return None
        return {'State': {'Running': self.apps[app]}}

    def command(self, args):
        self.calls.append(args[1:])
        app = args[-1]
        self.assertIn(app, [route.APP, refresh.APP])
        if args[1] == 'start':
            self.assertFalse(any(self.apps.values()))
            self.apps[app] = True
        if args[1] == 'stop':
            self.apps[app] = False

    def create(self, app, plan, cloud, references):
        self.assertEqual(app, refresh.APP)
        self.assertTrue(self.apps[route.APP])
        self.calls.append(['create', app])
        self.apps[app] = False
        return self.inspect('container', app)

    def verify(self, plan, app=route.APP):
        if self.fail_candidate and app == refresh.APP:
            raise ValueError('ROUTE_PUBLIC_READINESS_UNCONFIRMED')
        self.assertTrue(self.apps[app])
        self.assertEqual(sum(self.apps.values()), 1)

    def apply(self):
        return refresh.apply_refresh(PLAN, PREVIOUS, {}, {}, {})

    def test_switches_from_readonly_and_replay_only_observes(self):
        receipt = self.apply()
        self.assertEqual(receipt['currentWriterCount'], 0)
        self.assertEqual(receipt['previousReceiptSha256'], PLAN['previousReceiptSha256'])
        self.assertLess(self.calls.index(['stop', '--time', '15', route.APP]), self.calls.index(['start', refresh.APP]))
        self.assertFalse(self.apps[route.APP])
        before = deepcopy(self.calls)
        self.assertEqual(self.apply(), receipt)
        self.assertEqual(self.calls, before)

    def test_retains_the_previous_readonly_app_on_failed_public_probe(self):
        self.fail_candidate = True
        with self.assertRaisesRegex(ValueError, 'ROUTE_PUBLIC_READINESS_UNCONFIRMED'):
            self.apply()
        self.assertFalse(self.apps[refresh.APP])
        self.assertTrue(self.apps[route.APP])
        self.assertFalse((refresh.ROOT / 'public-readonly/refresh/receipt.json').exists())
        self.fail_candidate = False
        self.assertTrue(self.apply()['routeReady'])
        self.assertEqual(self.calls.count(['create', refresh.APP]), 1)

    def test_refuses_unknown_replacement_container(self):
        self.apps[refresh.APP] = False
        with self.assertRaisesRegex(ValueError, 'ROUTE_INTENT_CHANGED'):
            self.apply()
        self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main()