"""Verify the guarded route sequence with a simulated host."""
from copy import deepcopy
import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('readonly_route', Path(__file__).with_name('route-candidate-readonly.py'))
route = importlib.util.module_from_spec(spec)
spec.loader.exec_module(route)
IMAGE = 'ghcr.io/vxture/jadera-app@sha256:' + '1' * 64
REVISION = '2' * 40
PLAN = {'planHash': '3' * 64, 'image': IMAGE, 'revision': REVISION,
        'importReceiptSha256': '4' * 64, 'importArchiveSha256': '5' * 64}
ORIGINAL = {'source': {'ids': {'app': 'original'}, 'images': {'app': 'original-image'}}}
CLOUD = {'JADERA_CLOUD_ORIGIN': route.PUBLIC}


class TestRoute(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.enterContext(patch.object(route, 'ROOT', Path(temp.name)))
        self.enterContext(patch.object(route.runtime, 'ROOT', Path(temp.name)))
        self.calls = []
        self.old = {'Id': 'original', 'Image': 'original-image', 'State': {'Running': True},
                    'HostConfig': {'PortBindings': route.PORTS, 'RestartPolicy': {'Name': 'unless-stopped'}}}
        self.app = None
        self.reject_final = False
        self.fail_public = False
        self.enterContext(patch.object(route.base, 'inspect', self.inspect))
        self.enterContext(patch.object(route.base, 'run', self.command))
        self.enterContext(patch.object(route.runtime, 'source_target'))
        self.enterContext(patch.object(route.runtime, 'acquire_image', return_value=(IMAGE, 'image-id')))
        self.enterContext(patch.object(route.runtime, 'verified_image', return_value='image-id'))
        self.enterContext(patch.object(route.source, 'prove', self.prove))
        self.enterContext(patch.object(route, 'verify_public', self.verify_public))

    def inspect(self, kind, name, optional=False):
        return deepcopy(self.old if name == route.SOURCE_APP else self.app)

    def candidate(self):
        env = {**route.readonly_values(CLOUD), 'GIT_SHA': REVISION}
        return {'Image': 'image-id', 'State': {'Running': False}, 'Mounts': [],
                'Config': {'Image': IMAGE, 'User': 'nextjs', 'Env': [k + '=' + v for k, v in env.items()],
                           'Labels': {'vxture.jadera.route-plan': PLAN['planHash']}},
                'HostConfig': {'NetworkMode': route.base.NETWORK, 'PortBindings': route.PORTS,
                               'ReadonlyRootfs': True, 'CapDrop': ['ALL'], 'SecurityOpt': ['no-new-privileges:true'],
                               'RestartPolicy': {'Name': 'no'}}}

    def command(self, args):
        self.calls.append(args[1:])
        action, name = args[1], args[-1]
        if action == 'create':
            self.assertTrue(self.old['State']['Running'])
            self.assertIn('JADERA_CLOUD_RELEASE_MODE=read-only', args)
            self.app = self.candidate()
            return 'created'
        app = self.old if name == route.SOURCE_APP else self.app
        if action == 'start':
            app['State']['Running'] = True
        if action == 'stop':
            app['State']['Running'] = False
        if action == 'update':
            app['HostConfig']['RestartPolicy']['Name'] = args[2].split('=')[1]

    def prove(self, receipt, archive, *, preview):
        self.calls.append(['prove', preview])
        self.assertEqual(self.old['State']['Running'], preview)
        if not preview:
            self.assertEqual(self.old['HostConfig']['RestartPolicy']['Name'], 'no')
            if self.reject_final:
                raise ValueError('CANDIDATE_IMPORT_SOURCE_CHANGED')
        return {'finalFencedSnapshot': not preview}

    def verify_public(self, plan):
        self.calls.append(['public-proof'])
        self.assertFalse(self.old['State']['Running'])
        self.assertTrue(self.app['State']['Running'])
        if self.fail_public:
            raise ValueError('ROUTE_PUBLIC_READINESS_UNCONFIRMED')

    def apply(self):
        return route.apply_route(PLAN, ORIGINAL, {}, CLOUD)

    def test_starts_only_after_fence_and_replay_observes_without_switching(self):
        result = self.apply()
        self.assertLess(self.calls.index(['prove', False]), self.calls.index(['start', route.APP]))
        self.assertTrue(result['sourceProof']['finalFencedSnapshot'])
        self.assertEqual(result['currentWriterCount'], 0)
        self.assertFalse(result['normalUserVerified'])
        self.calls.clear()
        self.assertEqual(self.apply(), result)
        self.assertEqual(self.calls, [['public-proof']])

    def test_source_drift_restores_original_route_before_candidate_start(self):
        self.reject_final = True
        with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_SOURCE_CHANGED'):
            self.apply()
        self.assertTrue(self.old['State']['Running'])
        self.assertEqual(self.old['HostConfig']['RestartPolicy']['Name'], 'unless-stopped')
        self.assertNotIn(['start', route.APP], self.calls)

    def test_public_readiness_failure_stops_readonly_app_before_restore(self):
        self.fail_public = True
        with self.assertRaisesRegex(ValueError, 'ROUTE_PUBLIC_READINESS_UNCONFIRMED'):
            self.apply()
        self.assertLess(self.calls.index(['stop', '--time', '15', route.APP]), self.calls.index(['start', route.SOURCE_APP]))
        self.assertTrue(self.old['State']['Running'])
        self.assertFalse(self.app['State']['Running'])

    def test_container_with_active_mode_cannot_be_adopted(self):
        self.apply()
        self.app['Config']['Env'].append('JADERA_CLOUD_RELEASE_MODE=active')
        self.calls.clear()
        with self.assertRaisesRegex(ValueError, 'ROUTE_ENVIRONMENT_CHANGED'):
            self.apply()
        self.assertEqual(self.calls, [])


if __name__ == '__main__':
    unittest.main()
