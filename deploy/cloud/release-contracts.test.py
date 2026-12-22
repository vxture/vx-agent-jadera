"""Real temporary Git graphs and bounded registry responses, without credentials."""
from copy import deepcopy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


images = load('release_images', 'resolve-release-image.py')
sources = load('release_sources', 'verify-release-source.py')
requests = load('release_requests', 'prepare-application-release.py')
SHA = 'a' * 40


def encoded(value):
    raw = json.dumps(value, sort_keys=True).encode()
    return 'sha256:' + hashlib.sha256(raw).hexdigest(), raw


def checks():
    return [{'check_runs': [{'id': i + 1, 'name': name, 'status': 'completed', 'conclusion': 'success'}
                            for i, name in enumerate(sources.REQUIRED)]}]


class RegistryTest(unittest.TestCase):
    def fixture(self, mutate=lambda value: None, index=False, corrupt=False):
        config = {'os': 'linux', 'architecture': 'amd64', 'config': {'Env': ['GIT_SHA=' + SHA, 'APP_VERSION=dev'], 'User': 'nextjs'}}
        mutate(config)
        config_digest, config_raw = encoded(config)
        digest, manifest = encoded({'schemaVersion': 2, 'config': {'digest': config_digest}})
        top = manifest
        if index:
            _, top = encoded({'manifests': [{'digest': digest, 'platform': {'os': 'linux', 'architecture': 'amd64'}}]})
        calls = []
        def transport(url, headers):
            calls.append(url)
            if '/token?' in url:
                return b'{"token":"synthetic-public-read"}'
            if '/blobs/' in url:
                return config_raw + (b' ' if corrupt else b'')
            return top if url.endswith('/sha-aaaaaaa') else manifest
        return transport, calls, 'ghcr.io/vxture/jadera-app@' + encoded(json.loads(top))[0]

    def test_fresh_and_reused_tag_are_both_resolved_to_verified_bytes(self):
        for index in (False, True):
            transport, calls, expected = self.fixture(index=index)
            self.assertEqual(images.resolve('sha-aaaaaaa', SHA, transport)['image'], expected)
            self.assertTrue(any('/blobs/' in url for url in calls))

    def test_short_sha_collision_root_user_duplicate_revision_and_wrong_architecture_are_rejected(self):
        for mutate in (lambda c: c['config'].update(Env=['GIT_SHA=' + 'b' * 40]),
                       lambda c: c['config'].update(User='root'),
                       lambda c: c['config'].update(Env=['GIT_SHA=' + SHA, 'GIT_SHA=' + SHA]),
                       lambda c: c.update(architecture='arm64')):
            transport, _, _ = self.fixture(mutate)
            with self.assertRaisesRegex(ValueError, 'RELEASE_IMAGE_PROVENANCE_MISMATCH'):
                images.resolve('sha-aaaaaaa', SHA, transport)

    def test_corrupt_config_bytes_and_ambiguous_index_are_rejected(self):
        transport, _, _ = self.fixture(corrupt=True)
        with self.assertRaisesRegex(ValueError, 'RELEASE_IMAGE_DIGEST_MISMATCH'):
            images.resolve('sha-aaaaaaa', SHA, transport)
        original, _, _ = self.fixture(index=True)
        def ambiguous(url, headers):
            raw = original(url, headers)
            if url.endswith('/sha-aaaaaaa'):
                value = json.loads(raw);value['manifests'] *= 2
                return json.dumps(value).encode()
            return raw
        with self.assertRaisesRegex(ValueError, 'RELEASE_IMAGE_PLATFORM_INVALID'):
            images.resolve('sha-aaaaaaa', SHA, ambiguous)

    def test_invalid_reference_is_rejected_before_any_network_request(self):
        def forbidden(*args):
            self.fail('Invalid input reached the network')
        with self.assertRaisesRegex(ValueError, 'RELEASE_IMAGE_INPUT_INVALID'):
            images.resolve('latest', SHA, forbidden)

    def test_a_reused_build_cannot_publish_the_wrong_baked_release_version(self):
        transport, _, _ = self.fixture()
        images.resolve('sha-aaaaaaa', SHA, transport, expected_version='dev')
        with self.assertRaisesRegex(ValueError, 'RELEASE_IMAGE_VERSION_MISMATCH'):
            images.resolve('sha-aaaaaaa', SHA, transport, expected_version='v1.2.3')
        production, _, _ = self.fixture(lambda c: c['config'].update(Env=['GIT_SHA=' + SHA, 'APP_VERSION=v1.2.3']))
        images.resolve('sha-aaaaaaa', SHA, production, expected_version='v1.2.3')


class SourceTest(unittest.TestCase):
    def source_sequence(self, sequence, budget='120'):
        state = {'calls': 0, 'clock': 0, 'sleeps': []}
        def command(args):
            if args == ['git', 'rev-parse', 'HEAD']:
                return SHA
            if args[:2] == ['git', 'rev-parse']:
                return 'd' * 40
            if args[0] == 'git':
                return ''
            value = sequence[min(state['calls'], len(sequence) - 1)]
            state['calls'] += 1
            return json.dumps(value)
        def sleep(seconds):
            state['clock'] += seconds
            state['sleeps'].append(seconds)
        env = {'GITHUB_SHA': SHA, 'CANDIDATE_REVISION': SHA, 'GITHUB_REPOSITORY': 'vxture/vx-agent-jadera',
               'RELEASE_CHECK_WAIT_SECONDS': budget}
        return state, command, sleep, env

    def latest_scan(self, status, conclusion):
        return checks() + [{'check_runs': [{'id': 999, 'name': 'gitleaks', 'status': status, 'conclusion': conclusion}]}]

    def test_tag_scan_can_finish_before_release_without_using_the_old_success(self):
        state, command, sleep, env = self.source_sequence([
            self.latest_scan('in_progress', None), self.latest_scan('completed', 'success')])
        with patch('time.monotonic', side_effect=lambda: state['clock']), patch('time.sleep', side_effect=sleep):
            sources.verify(env, command)
        self.assertEqual(state['calls'], 2)
        self.assertEqual(state['sleeps'], [5])

    def test_a_failed_tag_scan_stops_immediately_instead_of_spending_the_wait_budget(self):
        for sequence, calls, sleeps in [([self.latest_scan('queued', None), self.latest_scan('completed', 'failure')], 2, [5]),
                                        ([self.latest_scan('completed', 'failure')], 1, [])]:
            state, command, sleep, env = self.source_sequence(sequence)
            with patch('time.monotonic', side_effect=lambda: state['clock']), patch('time.sleep', side_effect=sleep):
                with self.assertRaisesRegex(ValueError, 'RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL'):
                    sources.verify(env, command)
            self.assertEqual(state['calls'], calls)
            self.assertEqual(state['sleeps'], sleeps)

    def test_tag_scan_pending_past_the_total_budget_still_refuses_release(self):
        state, command, sleep, env = self.source_sequence([self.latest_scan('queued', None)], '15')
        with patch('time.monotonic', side_effect=lambda: state['clock']), patch('time.sleep', side_effect=sleep):
            with self.assertRaisesRegex(ValueError, 'RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL'):
                sources.verify(env, command)
        self.assertEqual(state['clock'], 15)
        self.assertEqual(state['calls'], 4)

    def test_latest_failed_or_pending_check_cannot_be_hidden_by_an_old_success(self):
        for status, conclusion in [('completed', 'failure'), ('in_progress', None), ('queued', None)]:
            pages = checks() + [{'check_runs': [{'id': 999, 'name': 'build', 'status': status, 'conclusion': conclusion}]}]
            with self.assertRaisesRegex(ValueError, 'RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL'):
                sources.verify_checks(pages)
        sources.verify_checks(checks())
        partial = checks();partial[0]['check_runs'].pop()
        with self.assertRaisesRegex(ValueError, 'RELEASE_SOURCE_CHECKS_NOT_SUCCESSFUL'):
            sources.verify_checks(partial)

    def test_real_git_ancestors_and_database_changes_control_release_and_rollback(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            def git(args):
                return subprocess.check_output(['git', *args], cwd=root, text=True, stderr=subprocess.PIPE).strip()
            git(['init', '-q']);git(['config', 'user.name', 'Jadera fixture']);git(['config', 'user.email', 'fixture@example.invalid'])
            (root / 'deploy/database').mkdir(parents=True)
            (root / 'deploy/database/schema.sql').write_text('SELECT 1;')
            git(['add', '.']);git(['commit', '-qm', 'schema']);first = git(['rev-parse', 'HEAD'])
            (root / 'app.txt').write_text('second application')
            git(['add', '.']);git(['commit', '-qm', 'application']);second = git(['rev-parse', 'HEAD'])
            network = []
            def command(args):
                if args[0] == 'git':
                    return git(args[1:])
                network.append(args)
                return json.dumps(checks())
            env = {'GITHUB_SHA': second, 'CANDIDATE_REVISION': first, 'GITHUB_REPOSITORY': 'vxture/vx-agent-jadera'}
            sources.verify(env, command)
            self.assertEqual(len(network), 2)
            operation_env = {'GITHUB_SHA': second, 'RUNTIME_SHA': second, 'RELEASE_OPERATION': 'upgrade',
                             'IMAGE': 'ghcr.io/vxture/jadera-app@sha256:' + 'a' * 64,
                             'RELEASE_INPUT_SHA256': 'a' * 64, 'GITHUB_RUN_ID': '123'}
            upgrade = requests.prepare(operation_env, git)
            self.assertIn(first, upgrade['allowedSourceRevisions'])
            rollback = requests.prepare({**operation_env, 'RUNTIME_SHA': first, 'RELEASE_OPERATION': 'rollback'}, git)
            self.assertEqual(set(rollback['allowedSourceRevisions']), {first, second})
            downgrade = requests.prepare({**operation_env, 'RUNTIME_SHA': first}, git)
            self.assertNotIn(second, downgrade['allowedSourceRevisions'])
            (root / 'deploy/database/schema.sql').write_text('SELECT 2;')
            git(['add', '.']);git(['commit', '-qm', 'new database shape']);third = git(['rev-parse', 'HEAD'])
            with self.assertRaisesRegex(ValueError, 'RELEASE_SOURCE_DATABASE_CHANGED'):
                sources.verify({**env, 'GITHUB_SHA': third}, command)
            with self.assertRaisesRegex(ValueError, 'APP_RELEASE_CONTROL_CHANGED'):
                requests.prepare(operation_env, git)
            # The real CLI writes one fixed runner artifact and refuses both
            # overwriting it and accepting an arbitrary destination argument.
            runner = root / 'runner-temp';runner.mkdir()
            cli_env = {**os.environ, **operation_env, 'GITHUB_SHA': third, 'RUNTIME_SHA': third, 'RUNNER_TEMP': str(runner)}
            cli = [sys.executable, '-B', str(Path(__file__).with_name('prepare-application-release.py'))]
            result = subprocess.run(cli, cwd=root, env=cli_env, text=True, capture_output=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            saved = runner / 'jadera-release-request.json';before = saved.read_bytes()
            self.assertEqual(saved.stat().st_mode & 0o777, 0o600)
            self.assertNotEqual(subprocess.run(cli, cwd=root, env=cli_env, capture_output=True).returncode, 0)
            self.assertEqual(saved.read_bytes(), before)
            outside = root / 'unexpected-output.json'
            self.assertNotEqual(subprocess.run([*cli, str(outside)], cwd=root, env=cli_env, capture_output=True).returncode, 0)
            self.assertFalse(outside.exists())


class WorkflowBoundaryTest(unittest.TestCase):
    def test_actual_bash_blocks_parse_including_the_ssh_request_transport(self):
        workflows = Path(__file__).parents[2] / '.github/workflows'
        blocks = 0
        for name in ('deploy.yml', 'rollback.yml', 'application-release.yml', 'build.yml', 'activate-writer.yml'):
            lines = (workflows / name).read_text().splitlines()
            for index, line in enumerate(lines):
                match = re.fullmatch(r'( +)run: \|', line)
                if not match:
                    continue
                width = len(match[1]) + 2
                body = []
                for candidate in lines[index + 1:]:
                    if candidate.strip() and len(candidate) - len(candidate.lstrip()) < width:
                        break
                    body.append(candidate[width:] if candidate.strip() else '')
                result = subprocess.run(['bash', '-n'], input='\n'.join(body), text=True, capture_output=True)
                self.assertEqual(result.returncode, 0, name + ': ' + result.stderr)
                blocks += 1
        self.assertGreater(blocks, 10)

    def test_public_workflows_share_production_gates_and_never_start_another_data_stack(self):
        root = Path(__file__).parents[2]
        workflows = root / '.github/workflows'
        deploy, rollback, shared, migration = [(workflows / name).read_text() for name in
                                              ('deploy.yml', 'rollback.yml', 'application-release.yml', 'activate-writer.yml')]
        for caller in (deploy, rollback):
            self.assertIn('uses: ./.github/workflows/application-release.yml', caller)
            self.assertIn('group: deploy-production', caller)
            self.assertNotIn('docker compose', caller)
            self.assertNotIn('rsync', caller)
        self.assertIn('environment: production', shared)
        self.assertNotIn('group: deploy-production', shared, 'A reusable child must not deadlock its caller')
        self.assertNotIn('workflow_dispatch:', shared)
        self.assertNotIn('upgrade-active', migration)
        self.assertIn('options: [activate, restore-readonly]', migration)
        self.assertNotIn('ref: ${{ inputs.commit_sha }}', rollback, 'Rollback control must come from reviewed main')
        self.assertIn('ref: ${{ github.sha }}', shared)
        self.assertIn('JADERA_RELEASE_INPUT_SHA256', shared)
        self.assertNotIn('db-init', shared)


if __name__ == '__main__':
    unittest.main()
