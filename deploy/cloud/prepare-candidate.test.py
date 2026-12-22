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

    def test_loaded_configuration_preserves_existing_environment_bytes_on_replay(self):
        value = candidate.configuration(self.plan, self.source, self.objects)
        candidate.env_file('cloud.env', value['cloud'])
        candidate.env_file('db.env', value['postgres'])
        before = {name: (self.root / 'etc' / name).read_bytes() for name in ['cloud.env', 'db.env']}
        loaded = candidate.configuration(self.plan, self.source, self.objects)
        self.assertNotEqual(list(loaded['cloud']), list(value['cloud']))
        candidate.env_file('cloud.env', loaded['cloud'])
        candidate.env_file('db.env', loaded['postgres'])
        self.assertEqual(before, {name: (self.root / 'etc' / name).read_bytes() for name in before})

    def test_environment_duplicate_missing_extra_or_malformed_keys_fail_closed(self):
        entries = {'ONE': 'synthetic=value', 'TWO': 'two'}
        file = self.root / 'etc/cloud.env'
        for content in ['ONE=synthetic=value\nTWO=two\nONE=synthetic=value\n',
                        'ONE=synthetic=value\n', 'ONE=synthetic=value\nTWO=two\nEXTRA=x\n',
                        'ONE=synthetic=value\nTWO=two\ninvalid\n', 'ONE=other\nTWO=two\n']:
            if file.exists():
                file.unlink()
            candidate.secure_file(file, content)
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_ENVIRONMENT_DRIFT$'):
                candidate.env_file('cloud.env', entries)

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

    def test_object_probe_returns_safe_stage_and_code_without_process_details(self):
        value = {'objectReady': False, 'stage': 'put', 'http': 403, 'providerCode': 'AccessDenied'}
        result = subprocess.CompletedProcess([], 1, json.dumps(value), 'secret=synthetic-private')
        with patch.object(candidate.subprocess, 'run', return_value=result), patch('builtins.print') as output:
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_OBJECT_PROBE_UNCONFIRMED$'):
                candidate.object_probe(self.plan)
        output.assert_called_once_with(json.dumps({'objectProbe': value}))

    def test_malformed_probe_outputs_are_rejected_without_forwarding_them(self):
        values = [{'objectReady': 'synthetic-private', 'stage': 'put'},
                  {'objectReady': False, 'stage': 'put', 'providerCode': 'https://private/secret'},
                  {'objectReady': False, 'stage': 'put', 'http': 900},
                  {'objectReady': False, 'stage': 'put', 'unexpected': 'synthetic-private'}, 'private raw body']
        for value in values:
            result = subprocess.CompletedProcess([], 1, json.dumps(value), 'synthetic-private')
            with patch.object(candidate.subprocess, 'run', return_value=result), patch('builtins.print') as output:
                with self.assertRaisesRegex(ValueError, '^CANDIDATE_OBJECT_PROBE_UNCONFIRMED$'):
                    candidate.object_probe(self.plan)
                output.assert_not_called()

    def test_only_verified_successful_object_probe_is_accepted(self):
        value = {'objectReady': True, 'stage': 'verified', 'bytes': 100, 'sha256': 'a' * 64}
        with patch.object(candidate.subprocess, 'run', return_value=subprocess.CompletedProcess([], 0, json.dumps(value), '')) as docker, patch('builtins.print'):
            candidate.object_probe(self.plan)
        self.assertEqual(docker.call_args.args[0], ['docker', 'exec', '-i', 'jadera-candidate-app', 'node', '-', self.plan['planHash']])
        self.assertIn('x-oss-forbid-overwrite', docker.call_args.kwargs['input'])
        with patch.object(candidate.subprocess, 'run', side_effect=subprocess.TimeoutExpired('synthetic-private', 60)), patch('builtins.print') as output:
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_OBJECT_PROBE_UNCONFIRMED$'):
                candidate.object_probe(self.plan)
            output.assert_not_called()

    def test_exact_missing_container_network_and_image_are_optional(self):
        cases = [('container', 'jadera-candidate-app', 'No such container: jadera-candidate-app'),
                 ('network', 'jadera-candidate-net', 'network jadera-candidate-net not found'),
                 ('image', self.plan['image'], 'No such image: ' + self.plan['image'])]
        for kind, name, error in cases:
            with self.subTest(kind=kind):
                result = subprocess.CompletedProcess([], 1, '[]', 'Error response from daemon: ' + error + '\n')
                with patch.object(candidate.subprocess, 'run', return_value=result):
                    self.assertIsNone(candidate.inspect(kind, name, optional=True))
                    with self.assertRaisesRegex(ValueError, '^CANDIDATE_INSPECTION_FAILED$'):
                        candidate.inspect(kind, name)

    def test_inspection_does_not_confuse_daemon_or_other_resource_errors_with_absence(self):
        for error in ['Cannot connect to the Docker daemon', 'permission denied: synthetic-secret',
                      'Error response from daemon: network other-network not found',
                      'Error response from daemon: No such container: jadera-candidate-net',
                      'Error response from daemon: network jadera-candidate-net not found\npermission denied',
                      'Error response from daemon: network jadera-candidate-net not found-extra']:
            result = subprocess.CompletedProcess([], 1, '[]', error)
            with patch.object(candidate.subprocess, 'run', return_value=result):
                with self.assertRaisesRegex(ValueError, '^CANDIDATE_INSPECTION_FAILED$'):
                    candidate.inspect('network', candidate.NETWORK, optional=True)
        with patch.object(candidate.subprocess, 'run', return_value=subprocess.CompletedProcess([], 125, '', 'Error response from daemon: network jadera-candidate-net not found')):
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_INSPECTION_FAILED$'):
                candidate.inspect('network', candidate.NETWORK, optional=True)

    def test_missing_network_is_created_once_then_verified_on_replay(self):
        missing = subprocess.CompletedProcess([], 1, '[]', 'Error response from daemon: network jadera-candidate-net not found\n')
        created = subprocess.CompletedProcess([], 0, 'network-id\n', '')
        existing = subprocess.CompletedProcess([], 0, json.dumps([{'Labels': candidate.labels(self.plan)}]), '')
        with patch.object(candidate.subprocess, 'run', side_effect=[missing, created, existing]) as docker:
            candidate.ensure_network(self.plan)
            candidate.ensure_network(self.plan)
        self.assertEqual(len(docker.call_args_list), 3)
        creation = docker.call_args_list[1].args[0]
        self.assertEqual(creation[:3], ['docker', 'network', 'create'])
        self.assertEqual(creation[-1], candidate.NETWORK)
        self.assertIn('vxture.jadera.plan=' + self.plan['planHash'], creation)

    def test_existing_network_drift_is_never_adopted(self):
        existing = subprocess.CompletedProcess([], 0, json.dumps([{'Labels': {'vxture.jadera.plan': 'other'}}]), '')
        with patch.object(candidate.subprocess, 'run', return_value=existing) as docker:
            with self.assertRaisesRegex(ValueError, '^CANDIDATE_NETWORK_DRIFT$'):
                candidate.ensure_network(self.plan)
        self.assertEqual(docker.call_count, 1)

    def test_control_repair_pins_both_sources_and_identical_ddl_without_network(self):
        checkout = Path(self.directory.name) / 'checkout'
        checkout.mkdir()
        def git(*args):
            return subprocess.run(['git', *args], cwd=checkout, text=True, capture_output=True, check=True).stdout.strip()
        git('init', '-q')
        git('config', 'user.name', 'Candidate test')
        git('config', 'user.email', 'candidate@example.invalid')
        ddl = checkout / 'deploy/database'
        ddl.mkdir(parents=True)
        (ddl / 'baseline.sql').write_text('SELECT 1;\n')
        git('add', '.')
        git('commit', '-qm', 'runtime')
        runtime = git('rev-parse', 'HEAD')
        (checkout / 'control.txt').write_text('fixed\n')
        git('add', '.')
        git('commit', '-qm', 'control repair')
        control = git('rev-parse', 'HEAD')
        binary = Path(self.directory.name) / 'bin'
        binary.mkdir()
        gh = binary / 'gh'
        gh.write_text("""#!/usr/bin/env python3
import json,os,sys
from pathlib import Path
request=sys.argv[-1]
with open(os.environ['TEST_REQUESTS'],'a') as log:
    log.write(request+'\\n')
checks=[]
for index,check in enumerate(['quality-gate','build','test-coverage','audit','gitleaks','independent-cloud-image','browser-delivery','SonarCloud Code Analysis']):
    status='failure' if os.environ.get('TEST_FAILED_REVISION','missing') in request and check=='build' else 'success'
    checks.append({'id':index+1,'name':check,'status':'completed','conclusion':status})
print(json.dumps([{'check_runs':checks}]))
""")
        gh.chmod(0o700)
        requests = Path(self.directory.name) / 'requests.txt'
        env = {**os.environ, 'PATH': str(binary) + os.pathsep + os.environ['PATH'], 'GITHUB_SHA': control,
               'CANDIDATE_REVISION': runtime, 'GITHUB_REPOSITORY': 'vxture/vx-agent-jadera', 'TEST_REQUESTS': str(requests)}
        helper = str(Path(__file__).with_name('verify-candidate-source.sh'))
        def verify(**changes):
            return subprocess.run(['bash', helper], cwd=checkout, env={**env, **changes}, text=True, capture_output=True, timeout=10)
        result = verify()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(requests.read_text().splitlines()), {'repos/vxture/vx-agent-jadera/commits/' + sha + '/check-runs?per_page=100' for sha in [runtime, control]})
        for sha in [runtime, control]:
            self.assertNotEqual(verify(TEST_FAILED_REVISION=sha).returncode, 0)
        self.assertNotEqual(verify(GITHUB_SHA=runtime).returncode, 0)
        self.assertNotEqual(verify(CANDIDATE_REVISION='main;exit 0').returncode, 0)
        (ddl / 'baseline.sql').write_text('SELECT 2;\n')
        git('add', '.')
        git('commit', '-qm', 'different DDL')
        changed = git('rev-parse', 'HEAD')
        before = requests.read_text()
        self.assertNotEqual(verify(GITHUB_SHA=changed).returncode, 0)
        self.assertEqual(requests.read_text(), before)
        git('checkout', '--orphan', 'unrelated')
        git('commit', '-qm', 'unrelated root')
        self.assertNotEqual(verify(GITHUB_SHA=git('rev-parse', 'HEAD')).returncode, 0)
        self.assertEqual(requests.read_text(), before)

    def test_command_line_cannot_select_a_ddl_script_or_add_docker_options(self):
        script = str(Path(__file__).with_name('prepare-candidate.py'))
        for args in [[], ['--privileged', 'a' * 40], ['ghcr.io/vxture/jadera-app:latest', 'a' * 40], [self.plan['image'], 'a' * 40, '/tmp/other-script'], [self.plan['image'], '--help']]:
            result = subprocess.run([sys.executable, '-B', script, *args], text=True, capture_output=True, timeout=5)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse(json.loads(result.stdout)['ready'])
            self.assertNotIn('Traceback', result.stderr)


if __name__ == '__main__':
    unittest.main()
