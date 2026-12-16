"""Exercise activation and recovery with a fake process supervisor."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('activate', Path(__file__).with_name('activate-jadera-writer.py'))
activate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(activate)

HASH = 'a' * 64
PLAN = {'planHash': HASH, 'revision': 'b' * 40, 'image': 'exact-image',
        'inputSha256': HASH, 'configurationHash': HASH,
        'databaseSystemId': '1234', 'databaseFingerprint': 'c' * 64}


class ActivationTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name) / 'activation'
        self.enterContext(patch.object(activate, 'ACTIVATION', home))
        self.enterContext(patch.object(activate.runtime, 'ROOT', Path(temp.name)))
        self.enterContext(patch.object(activate, 'inspect_writer'))
        self.enterContext(patch.object(activate, 'verify_initial_data'))
        self.enterContext(patch.object(activate, 'verify_database'))
        self.snapshot = self.enterContext(patch.object(activate.baseline, 'snapshot', return_value={
            'databaseSystemId': PLAN['databaseSystemId'], 'databaseFingerprint': PLAN['databaseFingerprint']}))
        self.enterContext(patch.object(activate, 'inventory', side_effect=self.inventory))
        self.enterContext(patch.object(activate.base, 'inspect', side_effect=self.inspect))
        self.enterContext(patch.object(activate.base, 'run', side_effect=self.command))
        self.enterContext(patch.object(activate, 'create_writer', side_effect=self.create))
        self.enterContext(patch.object(activate, 'verify_active', side_effect=self.verify_active))
        self.enterContext(patch.object(activate, 'public_readonly', side_effect=lambda *args: self.inspect('container', activate.READONLY_APP)))
        self.enterContext(patch.object(activate.route, 'verify_public'))
        self.enterContext(patch.object(activate, 'staging_apps', side_effect=lambda original: {
            name for name in activate.STAGING_APPS if self.apps[name]['State']['Running']}))
        self.enterContext(patch.object(activate.route, 'inspect_source', side_effect=lambda original: self.inspect('container', 'source')))

        self.calls = []
        self.rows = ['imported']
        self.fail_active = False
        self.fail_upgrade = False
        self.interrupt_stop = None
        self.apps = {name: self.container(name, running=name not in ('source', activate.route.APP))
                     for name in ('source', activate.route.APP, activate.READONLY_APP, *activate.STAGING_APPS)}

    def container(self, name, running):
        return {'Id': name, 'State': {'Running': running, 'Status': 'running' if running else 'exited'},
                'HostConfig': {'RestartPolicy': {'Name': 'unless-stopped' if running else 'no'}}}

    def inventory(self, original, expected):
        self.assertEqual(expected, set(name for name, app in self.apps.items() if app['State']['Running']))

    def inspect(self, kind, name, optional=False):
        if optional and name not in self.apps:
            return None
        return deepcopy(self.apps[name])

    def command(self, args):
        command, name = args[1], args[-1]
        self.calls.append([command, name])
        if command == 'update':
            self.apps[name]['HostConfig']['RestartPolicy']['Name'] = args[2].split('=')[1]
        if command == 'stop':
            self.apps[name]['State'] = {'Running': False, 'Status': 'exited'}
            if self.interrupt_stop == name:
                raise KeyboardInterrupt
        if command == 'start':
            self.inventory({}, set() if name.startswith(activate.WRITER) else
                           {item for item in activate.STAGING_APPS if self.apps[item]['State']['Running']})
            self.apps[name]['State'] = {'Running': True, 'Status': 'running'}
            if name == activate.WRITER:
                self.assertTrue((activate.ACTIVATION / 'start.json').is_file())
                self.rows.append('new business data')

    def create(self, plan, options, name=activate.WRITER):
        directory = activate.ACTIVATION if name == activate.WRITER else activate.ACTIVATION / ('release-' + plan['revision'])
        self.assertTrue((directory / 'plan.json').is_file())
        self.apps[name] = self.container(name, False)

    def verify_active(self, plan, original, active, name=activate.WRITER):
        if self.fail_active or name != activate.WRITER and self.fail_upgrade:
            raise ValueError('ACTIVATION_PUBLIC_READINESS_UNCONFIRMED')
        if not self.apps[name]['State']['Running']:
            raise ValueError('ACTIVATION_WRITER_STATE_UNCONFIRMED')
        self.inventory(original, {name})
        return name

    def apply(self):
        until = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
        return activate.apply(PLAN, {'revision': 'readonly', 'sourceProof': {'provisioningCounts': {}}},
                              {}, {'canonical': {'canonicalProjects': 2}}, {},
                              {'JADERA_CLOUD_AI_COST_POLICY': json.dumps({'validUntil': until})}, PLAN)

    def test_exactly_one_writer_after_all_other_apps_stop_and_replay_only_observes(self):
        result = self.apply()
        self.assertEqual(result['currentWriterCount'], 1)
        self.assertFalse(result['onlineBusinessVerified'])
        for name in (activate.READONLY_APP, *activate.STAGING_APPS):
            self.assertLess(self.calls.index(['stop', name]), self.calls.index(['start', activate.WRITER]))
        before = self.calls[:]
        self.assertEqual(self.apply(), result)
        self.assertEqual(self.calls, before)

    def test_failure_after_new_data_returns_to_read_only_with_new_data(self):
        self.fail_active = True
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_PUBLIC_READINESS_UNCONFIRMED'):
            self.apply()
        self.assertEqual(self.rows, ['imported', 'new business data'])
        self.assertFalse(self.apps[activate.WRITER]['State']['Running'])
        self.assertTrue(self.apps[activate.READONLY_APP]['State']['Running'])
        recovery = json.loads((activate.ACTIVATION / 'recovery.json').read_text())
        self.assertTrue(recovery['sameDatabaseReused'])
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_ALREADY_RECOVERED'):
            self.apply()

    def test_recovers_a_lost_start_response_by_observing_the_running_writer(self):
        self.apply()
        (activate.ACTIVATION / 'receipt.json').unlink()
        start_count = self.calls.count(['start', activate.WRITER])
        self.assertEqual(self.apply()['appId'], activate.WRITER)
        self.assertEqual(self.calls.count(['start', activate.WRITER]), start_count)

    def test_does_not_restart_an_unknown_start(self):
        self.apply()
        (activate.ACTIVATION / 'receipt.json').unlink()
        self.apps[activate.WRITER] = self.container(activate.WRITER, False)
        before = self.calls[:]
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_WRITER_STATE_UNCONFIRMED'):
            self.apply()
        self.assertEqual(self.calls, before)

    def test_restores_read_only_when_interrupted_after_freeing_public_port(self):
        self.interrupt_stop = activate.READONLY_APP
        with self.assertRaises(KeyboardInterrupt):
            self.apply()
        self.assertFalse(self.apps[activate.READONLY_APP]['State']['Running'])
        self.assertFalse((activate.ACTIVATION / 'start.json').exists())
        self.interrupt_stop = None
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_INTERRUPTED_SWITCH_RESTORED'):
            self.apply()
        self.assertTrue(self.apps[activate.READONLY_APP]['State']['Running'])
        self.assertNotIn(['start', activate.WRITER], self.calls)

    def test_restores_read_only_if_data_drifts_when_fencing_apps(self):
        self.snapshot.return_value = {**PLAN, 'databaseFingerprint': 'new digest'}
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_BASELINE_CHANGED'):
            self.apply()
        self.assertTrue(self.apps[activate.READONLY_APP]['State']['Running'])
        self.assertNotIn(['start', activate.WRITER], self.calls)

    def test_refuses_an_unjournaled_writer(self):
        self.apps[activate.WRITER] = self.container(activate.WRITER, False)
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_WRITER_UNJOURNALED'):
            self.apply()
        self.assertEqual(self.calls, [])

    def upgrade(self, **changes):
        upgrade = {**PLAN, 'revision': 'd' * 40, 'image': 'new-image', 'planHash': 'e' * 64, **changes}
        return activate.replace_active(upgrade, {}, {})

    def test_upgrade_preserves_data_and_only_starts_replacement_after_previous_is_fenced(self):
        self.apply()
        receipt = self.upgrade()
        self.assertTrue(receipt['sameDatabaseReused'])
        self.assertFalse(self.apps[activate.WRITER]['State']['Running'])
        successor = activate.WRITER + '-' + 'd' * 40
        self.assertLess(self.calls.index(['stop', activate.WRITER]), self.calls.index(['start', successor]))
        self.assertEqual(self.rows, ['imported', 'new business data'])
        commands = self.calls[:]
        self.assertEqual(self.upgrade(), receipt)
        self.assertEqual(self.calls, commands)
        later = self.upgrade(revision='f' * 40, planHash='d' * 64)
        self.assertEqual(later['currentWriterCount'], 1)
        self.assertFalse(self.apps[successor]['State']['Running'])
        self.assertTrue(self.apps[activate.WRITER + '-' + 'f' * 40]['State']['Running'])

    def test_upgrade_failure_restores_previous_writer_on_same_data(self):
        self.apply()
        self.fail_upgrade = True
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_PUBLIC_READINESS_UNCONFIRMED'):
            self.upgrade()
        self.assertTrue(self.apps[activate.WRITER]['State']['Running'])
        self.assertFalse(self.apps[activate.WRITER + '-' + 'd' * 40]['State']['Running'])

    def test_legacy_successor_receipt_can_be_used_as_the_active_release(self):
        self.apply()
        original = self.apps[activate.WRITER]
        original['State'] = {'Running': False, 'Status': 'exited'}
        original['HostConfig']['RestartPolicy']['Name'] = 'no'
        self.apps[activate.NEXT_WRITER] = self.container(activate.NEXT_WRITER, True)
        journal = activate.ACTIVATION / 'upgrade'
        journal.mkdir(mode=0o700)
        prior = {**PLAN, 'revision': 'a' * 40, 'planHash': 'f' * 64}
        activate.write_intent(journal / 'plan.json', prior)
        activate.write_intent(journal / 'receipt.json', {'planHash': prior['planHash'], 'appId': activate.NEXT_WRITER})
        receipt = self.upgrade()
        self.assertEqual(receipt['schema'], 'jadera-writer-upgrade-receipt/1')
        self.assertIn(['stop', activate.NEXT_WRITER], self.calls)
        self.assertTrue(self.apps[activate.WRITER + '-' + 'd' * 40]['State']['Running'])

    def test_upgrade_refuses_changed_database_and_recovers_interrupted_switch(self):
        self.apply()
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_UPGRADE_BASE_REQUIRED'):
            self.upgrade(databaseSystemId='4321')
        self.interrupt_stop = activate.WRITER
        with self.assertRaises(KeyboardInterrupt):
            self.upgrade()
        self.interrupt_stop = None
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_INTERRUPTED_UPGRADE_RESTORED'):
            self.upgrade()
        self.assertTrue(self.apps[activate.WRITER]['State']['Running'])
        self.assertNotIn(['start', activate.WRITER + '-' + 'd' * 40], self.calls)

    def test_requires_atlas_budget_and_jadera_parser_admission(self):
        now = datetime.now(timezone.utc)
        policy = {'revision': 'fixture', 'validUntil': (now + timedelta(hours=1)).isoformat(),
                  'inputPerMillion': 2, 'outputPerMillion': 8, 'maxTotalCny': 1,
                  'contentBudget': {'calls': 5, 'input': 65536, 'output': 8192, 'providers': {'atlas': 4, 'runos': 1}},
                  'writingBudget': {'calls': 3, 'input': 16384, 'output': 8192, 'providers': {'atlas': 3, 'runos': 0}}}
        atlas = {'route': 'chat/default', 'currency': 'CNY', 'model': 'fixture-model', 'requestPriceCny': 0,
                 'inputPerMillion': 2, 'outputPerMillion': 8, 'evidenceSha256': HASH, 'fallback': None}
        parser = {'capability': 'markitdown.document-to-markdown', 'version': '1.0.0', 'registryState': 'stable',
                  'activeProdEndpoints': 1, 'activeJaderaGrants': 1, 'evidenceSha256': HASH}
        env = activate.active_environment({}, policy, atlas, parser, now)
        self.assertEqual(env['JADERA_CLOUD_DELIVERY_PROFILE'], 'markdown-mvp')
        self.assertEqual(env['JADERA_CLOUD_OFFICE_WORKER_ENABLED'], 'false')
        for missing in ('activeProdEndpoints', 'activeJaderaGrants'):
            with self.assertRaisesRegex(ValueError, 'ACTIVATION_PROVIDER_EVIDENCE_REQUIRED'):
                activate.active_environment({}, policy, atlas, {**parser, missing: 0}, now)
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_PROVIDER_COST_MISMATCH'):
            activate.active_environment({}, policy, {**atlas, 'inputPerMillion': 3}, parser, now)
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_POLICY_LIMIT_EXCEEDED'):
            activate.active_environment({}, {**policy, 'maxTotalCny': 0.01}, atlas, parser, now)
        with self.assertRaisesRegex(ValueError, 'ACTIVATION_POLICY_EXPIRED'):
            activate.active_environment({}, policy, atlas, parser, now + timedelta(hours=2))


if __name__ == '__main__':
    unittest.main()