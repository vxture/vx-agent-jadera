"""Synthetic snapshots only; no Docker, network, or production configuration."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('identity', Path(__file__).with_name('check-host-identity.py'))
identity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(identity)
REVISION = 'a' * 40


def fixture(target='active'):
    profile = identity.TARGETS[target]
    env = {'GIT_SHA': REVISION, 'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': identity.PRODUCT,
           'JADERA_CLOUD_ORIGIN': 'https://jadera.ruyin.work', 'JADERA_CLOUD_CLIENT_SECRET': 'synthetic-private-value',
           'JADERA_CLOUD_DATABASE_URL': 'postgresql://jadera_svc:synthetic-private-value@' + profile['prefix'] + 'db:5432/vxturebiz_jadera_prod',
           'JADERA_CLOUD_REDIS_URL': 'redis://' + profile['prefix'] + 'redis:6379'}
    containers = {}
    for kind in ['app', 'db', 'redis']:
        containers[kind] = {'Config': {'Image': 'ghcr.io/vxture/jadera-app@sha256:' + 'b' * 64 if kind == 'app' else 'sha256:' + 'c' * 64,
                                      'Env': [k + '=' + v for k, v in env.items()] if kind == 'app' else ['POSTGRES_DB=vxturebiz_jadera_prod'], 'User': 'nextjs'},
                            'Image': 'sha256:' + 'd' * 64, 'HostConfig': {'ReadonlyRootfs': True, 'CapDrop': ['ALL'], 'SecurityOpt': ['no-new-privileges:true'], 'PortBindings': {}},
                            'State': {'Running': True}, 'NetworkSettings': {'Networks': {profile['network']: {}}},
                            'Mounts': [] if kind == 'app' else [{'Type': 'bind', 'Source': profile['root'] + '/data/' + kind}]}
    return {'containers': containers, 'files': {profile['files'][0]: env}, 'runningRetired': [],
            'database': {'database': 'vxturebiz_jadera_prod', 'oldRoles': 0, 'serviceRole': 1, 'ownerRole': 1},
            'health': {'product': 'jadera', 'runtime': 'independent-cloud', 'revision': REVISION},
            'ready': {'status': 'ready', 'http': 200, 'revision': REVISION}, 'closure': True, 'unavailable': []}


class RuntimeIdentity(unittest.TestCase):
    def assess(self, snapshot, target='active'):
        return identity.assess(snapshot, target, REVISION)

    def test_exact_active_snapshot_passes_without_claiming_business_cutover(self):
        result = self.assess(fixture())
        self.assertTrue(result['ready'])
        self.assertTrue(result['activeRuntimeIdentityVerified'])
        self.assertFalse(result['productionCutoverVerified'])
        self.assertFalse(result['normalUserVerified'])
        self.assertEqual(result['receiptHash'], self.assess(fixture())['receiptHash'])
        self.assertNotIn('synthetic-private-value', json.dumps(result))

    def test_candidate_passes_while_old_source_runs_but_does_not_claim_retirement(self):
        snapshot = fixture('candidate')
        snapshot['runningRetired'] = ['jadera-app']
        result = self.assess(snapshot, 'candidate')
        self.assertTrue(result['ready'])
        self.assertTrue(result['sourceRetiredStillRunning'])
        self.assertFalse(result['activeRuntimeIdentityVerified'])

    def test_renamed_container_with_old_image_or_client_is_rejected(self):
        for kind in ['image', 'client', 'extra-old-client', 'revision', 'product', 'database', 'redis']:
            with self.subTest(kind=kind):
                snapshot = fixture()
                config = snapshot['containers']['app']['Config']
                if kind == 'image':
                    config['Image'] = 'ghcr.io/vxture/bidproposal-app:v0.3.37'
                elif kind == 'extra-old-client':
                    config['Env'].append('OIDC_CLIENT_ID=bidproposal')
                else:
                    key, value = {'client': ('JADERA_CLOUD_CLIENT_ID', 'bidproposal'), 'revision': ('GIT_SHA', 'e' * 40),
                                  'product': ('JADERA_CLOUD_PRODUCT_ID', '00000000-0000-4000-a000-000000000777'),
                                  'database': ('JADERA_CLOUD_DATABASE_URL', 'postgresql://bidproposal_svc:synthetic-private-value@jadera-db:5432/vxturebiz_bidproposal_prod'),
                                  'redis': ('JADERA_CLOUD_REDIS_URL', 'redis://other-redis:6379')}[kind]
                    config['Env'] = [key + '=' + value if line.startswith(key + '=') else line for line in config['Env']]
                result = self.assess(snapshot)
                self.assertFalse(result['ready'])
                self.assertNotIn('synthetic-private-value', json.dumps(result))

    def test_live_environment_must_match_private_file_and_old_spare_files_are_not_ignored(self):
        snapshot = fixture()
        snapshot['files']['etc/.env'] = {**snapshot['files']['etc/.env'], 'JADERA_CLOUD_CLIENT_SECRET': 'different-private-value'}
        self.assertIn('CONTROLLED_ENVIRONMENT_DRIFT', self.assess(snapshot)['failures'])
        snapshot = fixture()
        snapshot['files']['etc/app.env'] = {'OIDC_CLIENT_ID': 'bidproposal'}
        self.assertIn('RETIRED_CONTROLLED_ENVIRONMENT', self.assess(snapshot)['failures'])

    def test_security_mount_network_closure_readiness_and_roles_fail_closed(self):
        cases = [lambda s: s['containers']['app']['HostConfig'].update(ReadonlyRootfs=False),
                 lambda s: s['containers']['app']['Config'].update(User='root'),
                 lambda s: s['containers']['app']['HostConfig'].update(SecurityOpt=[]),
                 lambda s: s['containers']['app'].update(Mounts=[{'Type': 'bind', 'Source': '/srv/md0/jadera/data/workbench'}]),
                 lambda s: s['containers']['db']['Mounts'][0].update(Source='/srv/md0/bidproposal/data/db'),
                 lambda s: s['containers']['app']['NetworkSettings'].update(Networks={'other-net': {}}),
                 lambda s: s.update(closure=False), lambda s: s['ready'].update(http=503),
                 lambda s: s['health'].update(revision='f' * 40), lambda s: s['database'].update(oldRoles=1),
                 lambda s: s['database'].update(serviceRole=0), lambda s: s.update(runningRetired=['jadera-recovery-app']),
                 lambda s: s['containers'].pop('redis'), lambda s: s['files'].clear(),
                 lambda s: s['unavailable'].append('RUNTIME_PROBE_UNCONFIRMED')]
        for index, change in enumerate(cases):
            snapshot = fixture()
            change(snapshot)
            self.assertFalse(self.assess(snapshot)['ready'], str(index))

    def test_candidate_public_port_or_source_volume_is_rejected(self):
        for kind in ['port', 'volume']:
            snapshot = fixture('candidate')
            if kind == 'port':
                snapshot['containers']['app']['HostConfig']['PortBindings'] = {'4070/tcp': [{'HostPort': '4070'}]}
            else:
                snapshot['containers']['db']['Mounts'][0]['Source'] = '/srv/md0/jadera/data/db'
            self.assertFalse(self.assess(snapshot, 'candidate')['ready'])

    def test_private_file_duplicates_symlink_and_public_permissions_are_rejected(self):
        with tempfile.TemporaryDirectory(prefix='jadera-identity-test-') as directory:
            file = Path(directory) / 'cloud.env'
            file.write_text('KEY=synthetic-private-value\nKEY=synthetic-private-value\n')
            file.chmod(0o600)
            with self.assertRaisesRegex(ValueError, 'ENVIRONMENT_INVALID'):
                identity.inspect_file(file)
            file.write_text('KEY=synthetic-private-value\n')
            self.assertEqual(identity.inspect_file(file), {'KEY': 'synthetic-private-value'})
            file.chmod(0o644)
            with self.assertRaisesRegex(ValueError, 'PRIVATE_FILE_INVALID'):
                identity.inspect_file(file)
            link = Path(directory) / 'linked.env'
            link.symlink_to(file)
            with self.assertRaisesRegex(ValueError, 'PRIVATE_FILE_INVALID'):
                identity.inspect_file(link)

    def test_probe_errors_are_redacted_and_observation_cannot_silently_pass(self):
        failed = subprocess.CompletedProcess([], 1, '', 'password=synthetic-private-value')
        with patch.object(identity.subprocess, 'run', return_value=failed):
            with self.assertRaisesRegex(ValueError, '^PROBE_UNAVAILABLE$'):
                identity.call(['docker', 'ps'])
        with patch.object(identity, 'call', side_effect=ValueError('synthetic-private-value')), patch.object(identity, 'inspect_file', side_effect=ValueError('synthetic-private-value')):
            result = self.assess(identity.observe('candidate'), 'candidate')
            self.assertFalse(result['ready'])
            self.assertNotIn('synthetic-private-value', json.dumps(result))

    def test_docker_ps_image_ids_cannot_hide_a_running_retired_source(self):
        source = fixture()['containers']['app']
        source['Config']['Image'] = 'ghcr.io/vxture/bidproposal-app:v0.3.37'
        def docker(args):
            if args[:2] == ['docker', 'ps']:
                return json.dumps({'Names': 'jadera-app', 'Image': 'abcdef012345'})
            if args[:3] == ['docker', 'container', 'inspect'] and args[3] == 'jadera-app':
                return json.dumps([source])
            raise ValueError('synthetic-private-value')
        with patch.object(identity, 'call', side_effect=docker), patch.object(identity, 'inspect_file', return_value={}):
            snapshot = identity.observe('candidate')
        self.assertEqual(snapshot['runningRetired'], ['jadera-app'])


if __name__ == '__main__':
    unittest.main()
