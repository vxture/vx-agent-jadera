"""Fault-oriented tests for directory-only relocation; no remote writes."""
import copy
import importlib.util
import json
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

if sys.platform == 'win32':
    sys.modules['fcntl'] = types.SimpleNamespace()
spec = importlib.util.spec_from_file_location('migration', Path(__file__).with_name('migrate-jadera-directory.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


def fixture():
    result = {}
    for kind in m.KINDS:
        mount, target = m.MOUNTS[kind]
        values = ['PRIVATE_KEY=synthetic-$not-interpolated', 'POSTGRES_PASSWORD=private']
        if kind == 'app':
            values += ['DATABASE_URL=postgresql://user:p%40ss@bidproposal-db:5432/db?sslmode=disable',
                       'REDIS_URL=redis://:p%3Ass@bidproposal-redis:6379/2', 'OIDC_CLIENT_ID=preserved-id']
        result[kind] = {'Name': '/' + m.OLD[kind], 'Id': kind, 'Image': m.IMAGES[kind],
                        'State': {'Running': True}, 'Config': {'Env': values, 'Entrypoint': ['docker-entrypoint.sh'],
                        'Cmd': ['node', 'server.js'] if kind == 'app' else [kind], 'WorkingDir': '/app',
                        'Healthcheck': {'Test': ['CMD-SHELL', 'test -n "$PRIVATE_KEY"'], 'Interval': 1000000000, 'Retries': 3}},
                        'HostConfig': {'RestartPolicy': {'Name': 'unless-stopped'}, 'ShmSize': 67108864,
                        'PortBindings': {'4070/tcp': [{'HostIp': '', 'HostPort': '4070'}]} if kind == 'app' else {},
                        'LogConfig': {'Type': 'json-file', 'Config': {}}},
                        'Mounts': [{'Type': 'bind', 'Source': str(m.SOURCE / 'data' / mount), 'Destination': target, 'RW': True}],
                        'NetworkSettings': {'Networks': {'bidproposal-net': {}}}}
    return result


class MigrationTests(unittest.TestCase):
    def test_docker_mount_enumeration_does_not_change_office_identity(self):
        item = {'Id': 'same', 'Image': 'same', 'State': {'Running': True}, 'Mounts': [
            {'Type': 'bind', 'Source': '/srv/md0/office/lib', 'Destination': '/lib'},
            {'Type': 'bind', 'Source': '/srv/md0/office/data', 'Destination': '/data'}]}
        with patch.object(m, 'inspect', return_value=item):
            first = m.office_fingerprint()
            item['Mounts'].reverse()
            self.assertEqual(first, m.office_fingerprint())

    def test_known_source_is_recognized(self):
        m.validate(fixture())

    def test_changed_image_cannot_silently_upgrade(self):
        items = fixture()
        items['app']['Image'] = 'sha256:other'
        with self.assertRaisesRegex(m.MigrationError, 'SOURCE_IMAGE_CHANGED'):
            m.validate(items)

    def test_source_must_be_running_and_isolated(self):
        for changed in ['stopped', 'network', 'mount', 'ports', 'privilege', 'entrypoint', 'logging']:
            items = fixture()
            a = items['app']
            if changed == 'stopped': a['State']['Running'] = False
            if changed == 'network': a['NetworkSettings']['Networks']['office-net'] = {}
            if changed == 'mount': a['Mounts'][0]['Source'] = '/srv/md0/office'
            if changed == 'ports': a['HostConfig']['PortBindings'] = {}
            if changed == 'privilege': a['HostConfig']['Privileged'] = True
            if changed == 'entrypoint': a['Config']['Entrypoint'] = ['other']
            if changed == 'logging': a['HostConfig']['LogConfig']['Config'] = {'changed': 'true'}
            with self.subTest(changed=changed), self.assertRaises(m.MigrationError):
                m.validate(items)

    def test_only_dependency_hostnames_change_not_passwords_or_database(self):
        item = fixture()['app']
        original = copy.deepcopy(item)
        target = m.target_env(item, 'app')
        self.assertEqual(target['DATABASE_URL'], 'postgresql://user:p%40ss@jadera-db:5432/db?sslmode=disable')
        self.assertEqual(target['REDIS_URL'], 'redis://:p%3Ass@jadera-redis:6379/2')
        for key in ['OIDC_CLIENT_ID', 'PRIVATE_KEY', 'POSTGRES_PASSWORD']:
            self.assertEqual(target[key], m.env(item)[key])
        self.assertEqual(item, original)
        self.assertEqual(m.target_env(fixture()['db'], 'db'), m.env(fixture()['db']))

    def test_external_dependency_host_fails_closed(self):
        item = fixture()['app']
        item['Config']['Env'] = [v.replace('bidproposal-db', 'other-db') for v in item['Config']['Env']]
        with self.assertRaises(m.MigrationError): m.target_env(item, 'app')

    def test_duplicate_or_multiline_environment_fails(self):
        for value in ['PRIVATE_KEY=duplicate', 'OTHER=unsafe\nNEW=bad']:
            item = fixture()['app']
            item['Config']['Env'].append(value)
            with self.assertRaises(m.MigrationError): m.env(item)

    def test_compose_is_directory_only_pinned_and_does_not_carry_secrets(self):
        config = m.compose(fixture())
        self.assertEqual(config['name'], 'jadera')
        for kind in m.KINDS:
            s = config['services'][kind]
            self.assertEqual(s['image'], m.IMAGES[kind])
            self.assertEqual(s['pull_policy'], 'never')
            self.assertEqual(s['container_name'], m.NEW[kind])
            self.assertEqual(s['networks'], ['jadera-net'])
            self.assertEqual(s['env_file'][0]['format'], 'raw')
            self.assertEqual(s['volumes'][0]['source'], str(m.TARGET / 'data' / m.MOUNTS[kind][0]))
            self.assertFalse(s['volumes'][0]['bind']['create_host_path'])
        self.assertNotIn('synthetic', json.dumps(config))
        self.assertNotIn('bidproposal', json.dumps(config))
        self.assertNotIn('onlyoffice', json.dumps(config))
        self.assertNotIn('ruyin', json.dumps(config))

    def test_shell_health_variable_is_not_interpolated_by_compose(self):
        self.assertEqual(m.compose(fixture())['services']['app']['healthcheck']['test'][1], 'test -n "$$PRIVATE_KEY"')

    def test_private_file_cannot_follow_symlink(self):
        if sys.platform == 'win32': self.skipTest('Linux no-follow behavior is verified in CI')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'outside').write_text('preserve')
            (root / 'link').symlink_to(root / 'outside')
            with self.assertRaises(m.MigrationError): m.private(root / 'link', 'bad')
            self.assertEqual((root / 'outside').read_text(), 'preserve')

    def test_file_hash_detects_loss_or_content_change(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'file').write_bytes(b'known original')
            original = m.tree(root)
            (root / 'file').write_bytes(b'changed')
            self.assertNotEqual(original, m.tree(root))
            (root / 'file').unlink()
            self.assertNotEqual(original, m.tree(root))

    def test_external_data_link_is_rejected(self):
        if sys.platform == 'win32': self.skipTest('Linux data link behavior is verified in CI')
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / 'escape').symlink_to('/etc/passwd')
            with self.assertRaises(m.MigrationError): m.tree(root)

    def test_failed_subprocess_does_not_disclose_stderr_or_secrets(self):
        response = types.SimpleNamespace(returncode=1, stdout='private', stderr='private')
        with patch.object(m.subprocess, 'run', return_value=response):
            with self.assertRaisesRegex(m.MigrationError, '^HOST_OPERATION_FAILED$'):
                m.run(['synthetic'])

    def test_unexpected_writer_is_rejected(self):
        values = [{'Name': '/other-product', 'Mounts': [{'RW': True, 'Type': 'bind', 'Source': str(m.SOURCE / 'data/db')}]}]
        with patch.object(m, 'run', side_effect=['container-id\n', json.dumps(values)]):
            with self.assertRaisesRegex(m.MigrationError, 'UNEXPECTED_DATA_WRITER'):
                m.no_other_writers({'bidproposal-app', 'bidproposal-db', 'bidproposal-redis'})

    def test_office_writers_do_not_belong_to_product_mounts(self):
        values = [{'Name': '/office-documentserver', 'Mounts': [{'RW': True, 'Type': 'bind', 'Source': '/srv/md0/office/data'}]}]
        with patch.object(m, 'run', side_effect=['container-id\n', json.dumps(values)]):
            m.no_other_writers(set())

    def test_unrelated_existing_target_content_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            target, source = root / 'target', root / 'source'
            target.mkdir(); source.mkdir()
            (target / 'etc').mkdir(); (target / 'acceptance').mkdir()
            config = target / 'etc/oss-stable.json'; config.write_text('protected')
            (target / 'data').mkdir()
            with patch.object(m, 'TARGET', target), patch.object(m, 'SOURCE', source), patch.object(m, 'BACKUP', target / 'backups/migration'), \
                 patch.object(m, 'COMPOSE', target / 'deploy/docker-compose.yml'), patch.object(m, 'source_plan', return_value=(fixture(), 'a'*64, 'office')):
                with self.assertRaisesRegex(m.MigrationError, 'TARGET_DEPLOYMENT_EXISTS'): m.prepare('a'*64)
            self.assertEqual(config.read_text(), 'protected')
            self.assertTrue((target / 'acceptance').is_dir())

    def test_active_task_blocks_before_app_stop(self):
        saved = {'sourceFingerprint': 'a'*64, 'phase': 'prepared', 'office': 'o'}
        calls = []
        def run(args, **kw):
            calls.append(args)
            return json.dumps({'files': 8, 'inFlight': 1})
        with patch.object(m, 'state', return_value=saved), patch.object(m, 'source_plan', return_value=(fixture(), 'a'*64, 'o')), \
             patch.object(m, 'no_other_writers'), patch.object(m, 'run', side_effect=run):
            with self.assertRaisesRegex(m.MigrationError, 'ACTIVE_TASKS_REQUIRE_DRAIN'): m.apply('a'*64)
        self.assertFalse(any(args[:2] == ['docker', 'stop'] for args in calls))

    def test_restore_mismatch_stops_before_source_storage_stop(self):
        saved = {'sourceFingerprint': 'a'*64, 'phase': 'prepared', 'office': 'o'}
        calls = []
        def run(args, **kw):
            calls.append(args)
            return json.dumps({'files': 8, 'inFlight': 0}) if '-e' in args else b'dump' if kw.get('binary') else 'globals'
        with patch.object(m, 'state', return_value=saved), patch.object(m, 'source_plan', return_value=(fixture(), 'a'*64, 'o')), \
             patch.object(m, 'no_other_writers'), patch.object(m, 'run', side_effect=run), patch.object(m, 'private'), \
             patch.object(m, 'pg_facts', return_value={'tables': 11, 'sha256': 'old'}), patch.object(m, 'restore_check', return_value={'tables': 10, 'sha256': 'bad'}):
            with self.assertRaisesRegex(m.MigrationError, 'DATABASE_RESTORE_MISMATCH'): m.apply('a'*64)
        stopped = [args[-1] for args in calls if args[:2] == ['docker', 'stop']]
        self.assertEqual(stopped, [m.OLD['app']])
        self.assertNotIn('copied', saved['phase'])

    def rollback_case(self, started):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            backup = root / 'backups'; backup.mkdir()
            (root / 'deploy').mkdir(); (backup / 'deploy--deploy.sh').write_bytes(b'original')
            value = {'sourceFingerprint': 'a'*64, 'phase': 'starting' if started else 'quiescing', 'targetStarted': started, 'office': 'o',
                     'recovery': {k: 'recovery-' + k for k in m.KINDS}}
            present = [*m.NEW.values(), *value['recovery'].values()] if started else list(m.OLD.values())
            calls = []
            def command(args, **kw): calls.append(args); return ''
            def sync(**kw): self.assertTrue(kw['reverse']); calls.append(['preserve-delta']); return {'checked': True}
            with patch.object(m, 'TARGET', root), patch.object(m, 'SOURCE', root), patch.object(m, 'BACKUP', backup), \
                 patch.object(m, 'state', return_value=value), patch.object(m, 'container_names', return_value=present), \
                 patch.object(m, 'run', side_effect=command), patch.object(m, 'sync_data', side_effect=sync), \
                 patch.object(m, 'no_other_writers'), patch.object(m, 'wait_ready'), patch.object(m, 'office_fingerprint', return_value='o'):
                result = m.rollback('a'*64)
            return calls, result

    def test_rollback_preserves_delta_before_old_writer_starts(self):
        calls, result = self.rollback_case(True)
        last_stop = max(i for i, args in enumerate(calls) if args[:2] == ['docker', 'stop'])
        delta = calls.index(['preserve-delta'])
        first_start = next(i for i, args in enumerate(calls) if args[:2] == ['docker', 'start'])
        self.assertLess(last_stop, delta); self.assertLess(delta, first_start)
        self.assertTrue(result['deltaPreserved'])
        self.assertFalse(any('office-documentserver' in args for args in calls))

    def test_rollback_before_target_start_never_overwrites_original_data(self):
        calls, result = self.rollback_case(False)
        self.assertNotIn(['preserve-delta'], calls)
        self.assertFalse(result['deltaPreserved'])

    def test_restore_container_has_no_network_or_persistent_volume(self):
        calls = []
        def command(args, **kw): calls.append(args); return ''
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); (root / 'database.dump').write_bytes(b'fixture')
            with patch.object(m, 'BACKUP', root), patch.object(m, 'container_names', return_value=[]), \
                 patch.object(m, 'run', side_effect=command), patch.object(m.subprocess, 'run', return_value=types.SimpleNamespace(returncode=0)), \
                 patch.object(m, 'pg_facts', return_value={'tables': 11}):
                self.assertEqual(m.restore_check(), {'tables': 11})
        creation = calls[0]
        self.assertIn('none', creation); self.assertIn('--tmpfs', creation)
        self.assertNotIn('-p', creation); self.assertNotIn('-v', creation)
        self.assertEqual(calls[-1], ['docker', 'rm', '-f', 'jadera-migration-restore'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
