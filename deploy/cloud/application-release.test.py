"""Fault injection through the existing process supervisor; no real Docker."""
from copy import deepcopy
import fcntl
import importlib.util
import json
import os
from pathlib import Path
import unittest
from unittest.mock import patch


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(file))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


app = load('app_release', 'deploy-jadera-app.py')
harness = load('writer_fixture', 'activate-jadera-writer.test.py')
harness.activate = app.core
BASE = {**harness.PLAN, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + 'b' * 64}
harness.PLAN = BASE
NEXT = {**BASE, 'revision': 'd' * 40, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + 'd' * 64, 'planHash': 'e' * 64}
LATER = {**BASE, 'revision': 'f' * 40, 'image': 'ghcr.io/vxture/jadera-app@sha256:' + 'f' * 64, 'planHash': 'f' * 64}
IDLE = dict.fromkeys(('runnableRuns', 'runningSteps', 'liveLeases', 'unknownCalls', 'inflightCalls'), 0)


class ApplicationReleaseTest(unittest.TestCase):
    def setUp(self):
        self.h = harness.ActivationTest(methodName='runTest')
        self.addCleanup(self.h.doCleanups)
        self.h.setUp()
        self.h.apply()
        self.plans = {p['revision']: deepcopy(p) for p in (BASE, NEXT, LATER)}
        self.enterContext(patch.object(app.core, 'load_plan', side_effect=self.load_plan))
        self.idle = self.enterContext(patch.object(app, 'require_idle', return_value=IDLE))
        self.h.calls.clear()

    def load_plan(self, image, revision, input_sha, *, rollback):
        plan = self.plans[revision]
        self.assertEqual((image, input_sha, rollback), (plan['image'], plan['inputSha256'], False))
        return plan, {}, {}, {}, {}, {}, {}

    def operation(self, plan=NEXT, kind='upgrade', operation_id='123'):
        return {'schema': 'jadera-application-release/1', 'operation': kind, 'controlRevision': LATER['revision'],
                'runtimeRevision': plan['revision'], 'image': plan['image'], 'inputSha256': plan['inputSha256'],
                'operationId': operation_id, 'allowedSourceRevisions': [BASE['revision'], NEXT['revision'], LATER['revision']]}

    def release(self, plan=NEXT):
        return app.perform(self.operation(plan), preview=False)

    def test_preview_has_no_process_or_journal_effect(self):
        before = sorted(str(path) for path in app.core.ACTIVATION.rglob('*'))
        result = app.perform(self.operation(), preview=True)
        self.assertTrue(result['readOnly'])
        self.assertEqual(result['sourceRevision'], BASE['revision'])
        self.assertEqual(before, sorted(str(path) for path in app.core.ACTIVATION.rglob('*')))
        self.assertEqual(self.h.calls, [])

    def test_upgrade_is_serial_preserves_rows_and_completion_replay_does_not_restart(self):
        self.h.rows.append('customer edit after migration')
        result = self.release()
        target = app.core.WRITER + '-' + NEXT['revision']
        self.assertLess(self.h.calls.index(['stop', app.core.WRITER]), self.h.calls.index(['start', target]))
        self.assertIn('customer edit after migration', self.h.rows)
        self.assertEqual(result['schema'], 'jadera-application-release-receipt/1')
        self.assertTrue(result['sameDatabaseReused'])
        calls = self.h.calls[:]
        self.idle.side_effect = ValueError('APP_RELEASE_WORK_IN_PROGRESS')
        self.assertEqual(self.release(), result)
        self.assertEqual(calls, self.h.calls)

    def test_unknown_or_running_work_refuses_before_stopping_the_source(self):
        self.idle.side_effect = ValueError('APP_RELEASE_WORK_IN_PROGRESS')
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_WORK_IN_PROGRESS'):
            self.release()
        self.assertTrue(self.h.apps[app.core.WRITER]['State']['Running'])
        self.assertEqual(self.h.calls, [])

    def test_actual_idle_query_does_not_mutate_or_reinterpret_completed_historical_calls(self):
        # Exercise the real implementation separately from the patched workflow guard.
        real = load('idle_query_fixture', 'deploy-jadera-app.py')
        with patch.object(real.core.base, 'run', return_value=json.dumps(IDLE)) as execute:
            self.assertEqual(real.require_idle(), IDLE)
            sql = execute.call_args.args[0][-1]
            self.assertIn('BEGIN READ ONLY', sql)
            self.assertIn("s.status<>'succeeded'", sql)
            self.assertNotRegex(sql, r'\b(?:UPDATE|DELETE|INSERT|ALTER)\b')
            for key in IDLE:
                execute.return_value = json.dumps({**IDLE, key: 1})
                with self.assertRaisesRegex(ValueError, 'APP_RELEASE_WORK_IN_PROGRESS'):
                    real.require_idle()

    def test_configuration_and_history_drift_refuse_without_process_effects(self):
        for key in ('configurationHash', 'databaseSystemId'):
            original = self.plans[NEXT['revision']][key]
            self.plans[NEXT['revision']][key] = 'changed'
            operation = self.operation()
            operation['inputSha256'] = BASE['inputSha256']
            with self.assertRaisesRegex(ValueError, 'APP_RELEASE_DATA_OR_CONFIGURATION_CHANGED'):
                app.perform(operation, preview=False)
            self.plans[NEXT['revision']][key] = original
        operation = self.operation()
        operation['allowedSourceRevisions'] = [NEXT['revision']]
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_HISTORY_CHANGED'):
            app.perform(operation, preview=False)
        self.assertEqual(self.h.calls, [])

    def test_normal_deploy_cannot_downgrade_to_an_earlier_application(self):
        self.release()
        calls = self.h.calls[:]
        operation = self.operation(BASE)
        operation['allowedSourceRevisions'] = [BASE['revision']]
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_HISTORY_CHANGED'):
            app.perform(operation, preview=False)
        self.assertEqual(calls, self.h.calls)

    def test_rollback_restarts_only_the_registered_predecessor_and_keeps_new_data(self):
        self.release()
        self.h.rows.append('new business data after the newer application')
        before = self.h.rows[:]
        operation = self.operation(BASE, 'rollback')
        preview = app.perform(operation, preview=True)
        self.assertTrue(preview['readOnly'])
        self.assertFalse((app.core.ACTIVATION / 'application-rollbacks').exists())
        self.h.calls.clear()
        result = app.perform(operation, preview=False)
        self.assertEqual(result['revision'], BASE['revision'])
        self.assertEqual(self.h.rows[:len(before)], before)
        source = app.core.WRITER + '-' + NEXT['revision']
        self.assertLess(self.h.calls.index(['stop', source]), self.h.calls.index(['start', app.core.WRITER]))
        calls = self.h.calls[:]
        self.assertEqual(app.perform(operation, preview=False), result)
        self.assertEqual(calls, self.h.calls)

    def test_rollback_refuses_an_older_non_adjacent_release(self):
        self.release()
        self.release(LATER)
        calls = self.h.calls[:]
        operation = self.operation(BASE, 'rollback')
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_PREDECESSOR_MISMATCH'):
            app.perform(operation, preview=False)
        self.assertEqual(calls, self.h.calls)

    def test_rollback_health_failure_restores_the_source_and_keeps_failure_evidence(self):
        self.release()
        self.h.rows.append('must survive failed rollback')
        original_verify = self.h.verify_active
        operation = self.operation(BASE, 'rollback')
        def verify(plan, original, active, name=app.core.WRITER):
            if name == app.core.WRITER:
                raise ValueError('ACTIVATION_PUBLIC_READINESS_UNCONFIRMED')
            return original_verify(plan, original, active, name)
        with patch.object(app.core, 'verify_active', side_effect=verify):
            with self.assertRaisesRegex(ValueError, 'ACTIVATION_PUBLIC_READINESS_UNCONFIRMED'):
                app.perform(operation, preview=False)
        self.assertTrue(self.h.apps[app.core.WRITER + '-' + NEXT['revision']]['State']['Running'])
        self.assertFalse(self.h.apps[app.core.WRITER]['State']['Running'])
        self.assertIn('must survive failed rollback', self.h.rows)
        calls = self.h.calls[:]
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_PREVIOUS_ATTEMPT_RESTORED'):
            app.perform(operation, preview=False)
        self.assertEqual(calls, self.h.calls)

    def test_rollback_interruption_after_stop_resumes_without_double_writer(self):
        self.release()
        source = app.core.WRITER + '-' + NEXT['revision']
        self.h.interrupt_stop = source
        operation = self.operation(BASE, 'rollback')
        with self.assertRaises(KeyboardInterrupt):
            app.perform(operation, preview=False)
        self.assertFalse(any(row['State']['Running'] for row in self.h.apps.values()))
        self.h.interrupt_stop = None
        result = app.perform(operation, preview=False)
        self.assertEqual(result['revision'], BASE['revision'])
        self.assertEqual([name for name, row in self.h.apps.items() if row['State']['Running']], [app.core.WRITER])

    def test_rollback_interruption_after_start_is_reconciled_without_another_start(self):
        self.release()
        operation = self.operation(BASE, 'rollback')
        verify = self.h.verify_active
        def crash(plan, original, active, name=app.core.WRITER):
            if name == app.core.WRITER:
                raise KeyboardInterrupt
            return verify(plan, original, active, name)
        with patch.object(app.core, 'verify_active', side_effect=crash):
            with self.assertRaises(KeyboardInterrupt):
                app.perform(operation, preview=False)
        calls = self.h.calls[:]
        app.perform(operation, preview=False)
        self.assertEqual([c for c in calls if c[0] == 'start'], [c for c in self.h.calls if c[0] == 'start'])

    def test_request_shape_and_path_components_are_strict(self):
        operation = self.operation()
        for key, value in [('operationId', '../outside'), ('operationId', '1١'), ('image', 'latest'), ('controlRevision', 'main'),
                           ('allowedSourceRevisions', [BASE['revision']] * 2), ('script', 'unexpected')]:
            with self.assertRaises(ValueError):
                app.request({**operation, key: value})
        self.assertEqual(self.h.calls, [])

    def test_two_running_writers_are_rejected_without_stopping_either(self):
        self.release()
        self.h.apps[app.core.WRITER]['State']['Running'] = True
        self.h.apps[app.core.WRITER]['HostConfig']['RestartPolicy']['Name'] = 'unless-stopped'
        calls = self.h.calls[:]
        operation = self.operation(BASE, 'rollback')
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_WRITER_STATE_UNCONFIRMED'):
            app.perform(operation, preview=False)
        self.assertEqual(calls, self.h.calls)

    def test_interrupted_rollback_refuses_changed_request_on_the_same_operation(self):
        self.release()
        self.h.interrupt_stop = app.core.WRITER + '-' + NEXT['revision']
        operation = self.operation(BASE, 'rollback')
        with self.assertRaises(KeyboardInterrupt):
            app.perform(operation, preview=False)
        self.h.interrupt_stop = None
        calls = self.h.calls[:]
        changed = {**operation, 'allowedSourceRevisions': list(reversed(operation['allowedSourceRevisions']))}
        with self.assertRaisesRegex(ValueError, 'APP_RELEASE_REQUEST_CHANGED'):
            app.perform(changed, preview=False)
        self.assertEqual(calls, self.h.calls)

    def test_the_actual_host_lock_blocks_a_second_application_operation(self):
        root = app.core.ACTIVATION.parent
        lock = root / 'prepare.lock';lock.touch()
        path = root / 'request.json';path.write_text(json.dumps(self.operation()));os.chmod(path, 0o600)
        with patch.object(app.core, 'ROOT', root), patch.object(app.sys, 'argv', ['deploy', '--apply', str(path)]):
            with lock.open('r') as held:
                fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                with self.assertRaisesRegex(ValueError, 'APP_RELEASE_OPERATION_BUSY'):
                    app.main()
        self.assertEqual(self.h.calls, [])


if __name__ == '__main__':
    unittest.main()
