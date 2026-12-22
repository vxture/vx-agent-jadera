"""Bounded schema operator control checks. Real PG restore is tested separately."""
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

if os.name == 'nt':
    # Windows tests never execute the POSIX production entry point/host lock.
    stub = types.ModuleType('fcntl')
    stub.LOCK_EX, stub.LOCK_NB = 1, 2
    def unsupported(*args):
        raise RuntimeError('POSIX host lock must be tested on Linux')
    stub.flock = unsupported
    sys.modules['fcntl'] = stub
    users = types.ModuleType('pwd')
    users.getpwnam = unsupported
    sys.modules['pwd'] = users

spec = importlib.util.spec_from_file_location('upgrade17', Path(__file__).with_name('upgrade-content-foundation.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class UpgradeTest(unittest.TestCase):
    def test_exact_target_and_identifiers(self):
        with patch.object(module, 'checked', return_value=b'') as command:
            for name in ['postgres', 'vxturebiz_jadera_prod_other', 'jadera_schema17_injected;DROP DATABASE x']:
                with self.assertRaisesRegex(ValueError, 'TARGET_INVALID'):
                    module.sql('SELECT 1', name)
            self.assertEqual(command.call_count, 0)
            module.sql('SELECT 1', 'jadera_schema17_' + 'a' * 12)
            self.assertIn('jadera-candidate-db', command.call_args.args[0])
        with self.assertRaisesRegex(ValueError, 'RELATION_INVALID'):
            module.row_digest('proposal.projects;drop')

    def test_atomic_journal_and_data_checks(self):
        contract = {'ddl': [{'sha256': 'c' * 64}]}
        before = {'proposal.projects': {'rows': 1, 'sha256': 'b' * 64}}
        sql = module.apply_sql('BEGIN;SELECT 1;COMMIT;', contract, 'a' * 40, before)
        self.assertIn('DB17_DATA_CHANGED', sql)
        self.assertIn("SET LOCAL TimeZone='UTC'", sql)
        self.assertLess(sql.index('INSERT INTO jadera_migration.ddl_journal'), sql.index('COMMIT;'))
        self.assertIn("-'created_by_ref'", sql)
        for bad in ['SELECT 1;', 'BEGIN;BEGIN;COMMIT;']:
            with self.assertRaisesRegex(ValueError, 'TRANSACTION_REQUIRED'):
                module.apply_sql(bad, contract, 'a' * 40, before)

    def test_journal_requires_exact_old_files_and_rejects_interrupted_or_extra(self):
        contract = {'ddl': [{'name': 'base.sql', 'sha256': 'a'}, {'name': module.INCREMENT, 'sha256': 'b'}]}
        for rows, expected in [({'base.sql': {'sha256': 'a', 'status': 'applied'}}, False),
                               ({'base.sql': {'sha256': 'a', 'status': 'applied'}, module.INCREMENT: {'sha256': 'b', 'status': 'applied'}}, True)]:
            with patch.object(module, 'sql', return_value=json.dumps(rows)):
                self.assertEqual(module.journal(contract), expected)
        for rows in [{}, {'extra.sql': {}}, {'base.sql': {'sha256': 'changed', 'status': 'applied'}}, {'base.sql': {'sha256': 'a', 'status': 'started'}}]:
            with patch.object(module, 'sql', return_value=json.dumps(rows)):
                with self.assertRaises(ValueError):
                    module.journal(contract)

    def test_active_work_or_unknown_call_refuses(self):
        for key in ['steps', 'leases', 'unknown', 'runnableRuns']:
            with patch.object(module, 'sql', return_value=json.dumps({key: 1})):
                with self.assertRaisesRegex(ValueError, 'ACTIVE_WORK'):
                    module.idle()
        with patch.object(module, 'sql', return_value='{"steps":0,"leases":0,"unknown":0,"runnableRuns":0}'):
            module.idle()

    def test_damaged_catalog_or_links_refuses(self):
        contract = {'expected': {'tables': 80, 'columns': 1250}, 'links': 'SELECT 1'}
        with patch.object(module, 'catalog', return_value={'tables': 80, 'columns': 1250, 'isolated': False}):
            with self.assertRaisesRegex(ValueError, 'CATALOG_CHANGED'):
                module.valid_catalog(contract)
        with patch.object(module, 'sql', return_value='[{"severity":"error"}]'):
            with self.assertRaisesRegex(ValueError, 'LINKS_INVALID'):
                module.links(contract)
        with patch.object(module, 'sql', return_value='[{"severity":"warning"}]'):
            module.links(contract)

    def test_pins_reject_before_loading_production(self):
        with patch.object(module.writer, 'load_plan') as load:
            for system, revision in [('wrong', 'a' * 40), ('123456789012', 'main')]:
                with self.assertRaisesRegex(ValueError, 'PINS_REQUIRED'):
                    module.upgrade('x', 'a' * 40, 'b' * 64, system, revision)
            self.assertEqual(load.call_count, 0)

    def test_resume_preview_is_readonly(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            revision, prior = 'b' * 40, 'a' * 40
            directory = root / 'schema-upgrades' / revision
            directory.mkdir(parents=True)
            plan = {'planHash': 'c' * 64, 'databaseSystemId': '123456789012'}
            (directory / 'intent.json').write_text(json.dumps({'planHash': plan['planHash'], 'oldRevision': prior,
                'systemId': plan['databaseSystemId'], 'source': 'old', 'prior': {'revision': prior}}))
            with patch.object(module.writer, 'ROOT', root), patch.object(module.writer, 'ACTIVATION', root / 'activation'), \
                 patch.object(module, 'bundle', return_value=({}, '')), \
                 patch.object(module.writer, 'load_plan', return_value=(plan, None, {}, None, None, {}, None)), \
                 patch.object(module.writer, 'verify_database'), patch.object(module, 'journal', return_value=True), \
                 patch.object(module.runtime, 'private', side_effect=lambda file: file.read_bytes()), \
                 patch.object(module.writer, 'stop') as stop:
                result = module.upgrade('x', revision, 'd' * 64, plan['databaseSystemId'], prior, preview=True)
                self.assertTrue(result['recoveryRequired'])
                self.assertEqual(stop.call_count, 0)

    def scenario(self, *, applied=False, fail=None, running=False):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        revision, prior_revision = 'b' * 40, 'a' * 40
        directory = root / 'schema-upgrades' / revision
        release = root / 'activation' / ('release-' + revision)
        directory.mkdir(parents=True)
        release.mkdir(parents=True)
        plan = {'planHash': 'c' * 64, 'databaseSystemId': '123456789012'}
        for file, value in [(directory / 'intent.json', {'planHash': plan['planHash'], 'oldRevision': prior_revision,
                            'systemId': plan['databaseSystemId'], 'source': 'old', 'prior': {'revision': prior_revision}}),
                            (directory / 'before.json', {}), (release / 'plan.json', plan)]:
            file.write_text(json.dumps(value))
        if running:
            (directory / 'data-verified.json').write_text('{}')
        state = {'applied': applied}
        self.enterContext(patch.object(module.writer, 'ROOT', root))
        self.enterContext(patch.object(module.writer, 'ACTIVATION', root / 'activation'))
        self.enterContext(patch.object(module.runtime, 'private', side_effect=lambda file: file.read_bytes()))
        self.enterContext(patch.object(module.writer, 'load_plan', return_value=(plan, None, {}, None, None, {}, None)))
        self.enterContext(patch.object(module, 'bundle', return_value=({'ddl': [{'sha256': 'e' * 64}]}, 'BEGIN;COMMIT;')))
        self.enterContext(patch.object(module.writer, 'verify_database'))
        self.enterContext(patch.object(module.base, 'inspect', return_value={'State': {'Running': running}}))
        self.enterContext(patch.object(module.writer, 'write_intent', side_effect=lambda file, value: file.write_text(json.dumps(value))))
        self.enterContext(patch.object(module, 'journal', side_effect=lambda *args: state['applied']))
        self.enterContext(patch.object(module.writer, 'inventory'))
        self.enterContext(patch.object(module, 'idle'))
        self.enterContext(patch.object(module, 'links'))
        self.enterContext(patch.object(module, 'tables', return_value=[]))
        self.enterContext(patch.object(module, 'snapshot', return_value={}))
        self.enterContext(patch.object(module, 'valid_catalog', side_effect=ValueError('DB17_CATALOG_CHANGED') if fail == 'after' else None))
        self.enterContext(patch.object(module, 'backup_and_rehearse', side_effect=ValueError('DB17_BACKUP_FAILED') if fail == 'backup' else None))
        def execute(*args):
            if fail != 'before':
                state['applied'] = True
            if fail in ('before', 'unknown_commit'):
                raise ValueError('DB17_PROCESS_FAILED')
        execute_mock = self.enterContext(patch.object(module, 'sql', side_effect=execute))
        restore = self.enterContext(patch.object(module.writer, 'restore_previous_writer'))
        stop = self.enterContext(patch.object(module.writer, 'stop'))
        command = self.enterContext(patch.object(module.base, 'run'))
        finish = self.enterContext(patch.object(module, 'finish', return_value={'completed': True}))
        result = lambda: module.upgrade('x', revision, 'd' * 64, plan['databaseSystemId'], prior_revision)
        return result, restore, execute_mock, stop, command, finish

    def test_backup_or_uncommitted_migration_failure_restores_old_writer(self):
        # Separate contexts keep each injected host state independent.
        for failure in ('backup', 'before'):
            with self.subTest(failure=failure):
                result, restore, execute, *_ = self.scenario(fail=failure)
                with self.assertRaises(ValueError):
                    result()
                self.assertEqual(restore.call_count, 1)
                self.assertEqual(execute.call_count, 0 if failure == 'backup' else 1)
                self.doCleanups()

    def test_committed_or_unknown_commit_never_restores_incompatible_old_writer(self):
        for failure in ('after', 'unknown_commit'):
            with self.subTest(failure=failure):
                result, restore, *_ = self.scenario(fail=failure)
                with self.assertRaises(ValueError):
                    result()
                self.assertEqual(restore.call_count, 0)
                self.doCleanups()

    def test_committed_resume_does_not_repeat_migration(self):
        result, restore, execute, _, command, finish = self.scenario(applied=True)
        self.assertTrue(result()['completed'])
        self.assertEqual(execute.call_count, 0)
        self.assertEqual(restore.call_count, 0)
        self.assertEqual(command.call_args.args[0][:2], ['docker', 'start'])
        self.assertEqual(finish.call_count, 1)

    def test_running_verified_writer_finishes_receipt_without_stopping_or_rewriting(self):
        result, restore, execute, stop, command, finish = self.scenario(applied=True, running=True)
        self.assertTrue(result()['completed'])
        self.assertEqual((restore.call_count, execute.call_count, stop.call_count, command.call_count), (0, 0, 0, 0))
        self.assertEqual(finish.call_count, 1)

    def test_regular_upgrade_cannot_restart_a_schema_incompatible_previous_writer(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            marker = directory / 'schema-upgrade.json'
            marker.write_text(json.dumps({'migration': module.INCREMENT, 'sha256': 'a' * 64}))
            with patch.object(module.runtime, 'private', side_effect=lambda file: file.read_bytes()), \
                 patch.object(module.base, 'run', return_value='a' * 64 + ':applied'), \
                 patch.object(module.writer, 'stop') as stop:
                with self.assertRaisesRegex(ValueError, 'SCHEMA_UPGRADE_REQUIRES_RESUME'):
                    module.writer.restore_previous_writer({}, {}, {}, {}, directory)
                self.assertEqual(stop.call_count, 0)


if __name__ == '__main__':
    unittest.main()
