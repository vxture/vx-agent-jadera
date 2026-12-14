"""No Docker or network effects. Actual DDL/instance tests live in r4-ddl."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import subprocess
import sys
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('candidate', Path(__file__).with_name('prepare-candidate.py'))
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


class CandidateBoundary(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='jadera-candidate-unit-')
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name) / 'candidate'
        self.scope = patch.object(candidate, 'ROOT', self.root)
        self.scope.start()
        self.addCleanup(self.scope.stop)
        candidate.ensure_directories()
        self.plan = {'planHash': 'a' * 64, 'source': {'ids': {'db': 'b' * 64}, 'images': {'db': 'sha256:' + 'c' * 64, 'redis': 'sha256:' + 'd' * 64}}, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + 'e' * 64}
        self.source = {'OIDC_ISSUER': 'https://accounts.vxture.com', 'OIDC_CLIENT_SECRET': 'synthetic-only', 'PROVISION_WEBHOOK_SECRET': 'synthetic-only', 'PLATFORM_API_URL': 'http://100.100.197.42:8080', 'ATLAS_API_URL': 'http://100.76.219.48:3100', 'RUNOS_API_URL': 'http://100.76.219.48:3120'}
        self.objects = {'region': 'oss-cn-beijing', 'bucket': 'agent-jadera-stable', 'prefix': 'stable/files/', 'credentials': {'accessKeyId': 'synthetic-only', 'accessKeySecret': 'synthetic-only'}}

    def test_explicit_mesh_and_credentials_are_not_in_command_arguments(self):
        value = candidate.configuration(self.plan, self.source, self.objects)
        env = value['cloud']
        self.assertEqual(env['JADERA_CLOUD_PLATFORM_MESH_HOST'], '100.100.197.42')
        self.assertEqual(env['JADERA_CLOUD_ATLAS_MESH_HOST'], '100.76.219.48')
        self.assertNotIn('JADERA_CLOUD_TENDER_WORKER_ENABLED', env)
        self.assertNotIn('JADERA_CLOUD_AI_COST_POLICY', env)
        self.assertTrue(json.loads(env['JADERA_CLOUD_OBJECT_CONFIG'])['prefix'].startswith('stable/files/candidate-'))
        self.assertEqual(self.objects['prefix'], 'stable/files/')
        candidate.env_file('cloud.env', env)
        self.assertEqual((self.root / 'etc/cloud.env').stat().st_mode & 0o077, 0)
        self.assertEqual(candidate.configuration(self.plan, self.source, self.objects), value)

    def test_partial_configuration_reuses_journaled_credentials_and_rejects_drift(self):
        value = candidate.configuration(self.plan, self.source, self.objects)
        candidate.env_file('cloud.env', value['cloud'])
        candidate.env_file('db.env', value['postgres'])
        self.assertEqual(candidate.configuration(self.plan, self.source, self.objects), value)
        with self.assertRaisesRegex(ValueError, 'CONFIGURATION_CHANGED'):
            candidate.configuration({**self.plan, 'planHash': 'f' * 64}, self.source, self.objects)
        with self.assertRaisesRegex(ValueError, 'ENVIRONMENT_DRIFT'):
            candidate.env_file('cloud.env', {**value['cloud'], 'JADERA_CLOUD_CLIENT_ID': 'other'})

    def test_unjournaled_configuration_and_newline_values_fail_closed(self):
        candidate.secure_file(self.root / 'etc/cloud.env', 'unexpected=true\n')
        with self.assertRaisesRegex(ValueError, 'UNCONFIRMED'):
            candidate.configuration(self.plan, self.source, self.objects)
        with self.assertRaisesRegex(ValueError, 'ENV_VALUE_INVALID'):
            candidate.env_file('db.env', {'POSTGRES_PASSWORD': 'a\nOTHER=value'})

    def test_symlink_and_non_private_journal_are_rejected(self):
        file = self.root / 'etc/record.json'
        candidate.secure_file(file, '{}')
        file.chmod(0o644)
        with self.assertRaisesRegex(ValueError, 'PROTECTED_FILE_INVALID'):
            candidate.protected_json(file)
        link = self.root / 'etc/link.json'
        link.symlink_to(file)
        with self.assertRaisesRegex(ValueError, 'PROTECTED_FILE_INVALID'):
            candidate.protected_json(link)

    def test_wrong_host_path_port_or_ambient_image_is_rejected(self):
        for value in ('http://10.0.0.1:3100', 'http://100.76.219.48:3120', 'http://100.76.219.48:3100/path', 'https://user:password@example.com', 'https://example.com?next=1'):
            with self.assertRaises(ValueError):
                candidate.origin(value, 3100)
        with patch.object(candidate, 'inspect', side_effect=AssertionError('No Docker before image validation')):
            with self.assertRaisesRegex(ValueError, 'EXACT_IMAGE_REQUIRED'):
                candidate.source_plan('ghcr.io/vxture/jadera-app:latest', 'a' * 40)

    def current_app(self, env):
        return {'Config': {'Labels': candidate.labels(self.plan), 'Image': self.plan['image'], 'Env': [key + '=' + value for key, value in env.items()], 'User': 'nextjs'}, 'HostConfig': {'PortBindings': {}, 'ReadonlyRootfs': True, 'CapDrop': ['ALL']}, 'NetworkSettings': {'Networks': {candidate.NETWORK: {}}}, 'Mounts': [], 'State': {'Running': True}}

    def test_existing_app_security_mount_or_environment_drift_never_restarts(self):
        value = candidate.configuration(self.plan, self.source, self.objects)
        for kind in ('environment', 'mount', 'port', 'readonly', 'namespace'):
            current = self.current_app(value['cloud'])
            if kind == 'environment':
                current['Config']['Env'] = ['JADERA_CLOUD_CLIENT_ID=other']
            elif kind == 'mount':
                current['Mounts'] = [{'Type': 'bind', 'Source': '/srv/md0/jadera/data/workbench'}]
            elif kind == 'port':
                current['HostConfig']['PortBindings'] = {'4070/tcp': [{'HostPort': '4070'}]}
            elif kind == 'readonly':
                current['HostConfig']['ReadonlyRootfs'] = False
            else:
                current['NetworkSettings']['Networks'] = {'jadera-net': {}}
            with patch.object(candidate, 'inspect', return_value=current), patch.object(candidate, 'run', side_effect=AssertionError('Must not mutate a drifted target')):
                with self.assertRaises(ValueError):
                    candidate.ensure_container(self.plan, 'app')

    def test_matching_app_is_observed_without_recreation(self):
        value = candidate.configuration(self.plan, self.source, self.objects)
        with patch.object(candidate, 'inspect', return_value=self.current_app(value['cloud'])), patch.object(candidate, 'run', side_effect=AssertionError('No repeated effect')):
            candidate.ensure_container(self.plan, 'app')

    def test_docker_failure_never_exposes_captured_secret_details(self):
        result = type('Failed', (), {'returncode': 1, 'stderr': 'password=synthetic-secret', 'stdout': ''})()
        with patch.object(candidate.subprocess, 'run', return_value=result):
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_OPERATION_UNCONFIRMED$'):
                candidate.run(['docker', 'inspect', 'jadera-candidate-app'])

    def test_command_line_cannot_select_a_ddl_script_or_add_docker_options(self):
        script = str(Path(__file__).with_name('prepare-candidate.py'))
        for args in [[], ['--privileged', 'a' * 40], ['ghcr.io/vxture/jadera-app:latest', 'a' * 40], [self.plan['image'], 'a' * 40, '/tmp/other-script'], [self.plan['image'], '--help']]:
            result = subprocess.run([sys.executable, '-B', script, *args], text=True, capture_output=True, timeout=5)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(json.loads(result.stdout)['ready'])
            self.assertNotIn('Traceback', result.stderr)


if __name__ == '__main__':
    unittest.main()
