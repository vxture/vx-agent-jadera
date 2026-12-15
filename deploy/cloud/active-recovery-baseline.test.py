"""Verify the cutover baseline refuses data and tenant-policy drift."""
import importlib.util
import json
from pathlib import Path
from subprocess import CompletedProcess
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('baseline', Path(__file__).with_name('active-recovery-baseline.py'))
baseline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(baseline)


class BaselineTest(unittest.TestCase):
    def fake_database(self, runs=0, force_rls=True):
        def row(schema, table, count, enabled):
            return {'schema': schema, 'table': table, 'rows': count, 'rls': enabled, 'forceRls': enabled,
                    'sha256': 'a' * 64}

        tables = [row('document', f'fixture_{index}', 0, True) for index in range(77)]
        tables += [row('proposal', 'projects', 4, force_rls), row('execution', 'runs', runs, True)]
        tables += [row('vx_provision', table, count, False) for table, count in self.provisioning().items()]
        return '\n'.join(json.dumps(value) for value in [{'systemIdentifier': '123'}, *tables])

    def provisioning(self):
        return {'app_instance': 5, 'provision_seq': 5, 'webhook_delivery': 10}

    def test_only_aggregates_leave_readonly_snapshot(self):
        result = CompletedProcess([], 0, stdout=self.fake_database())
        with patch.object(baseline.subprocess, 'run', return_value=result) as executor:
            summary = baseline.snapshot(4, self.provisioning())
        self.assertIn('READ ONLY;', executor.call_args.kwargs['input'])
        self.assertNotIn('fixture_', str(summary))
        self.assertEqual(summary['domainTablesForceRls'], 79)
        self.assertEqual(summary['tableCount'], 82)
        self.assertEqual(summary['totalRows'], 24)

    def test_refuses_new_run_or_incorrect_expected_count(self):
        with patch.object(baseline.subprocess, 'run', return_value=CompletedProcess([], 0, stdout=self.fake_database(runs=1))):
            with self.assertRaisesRegex(ValueError, 'BASELINE_IMPORTED_DATA_CHANGED'):
                baseline.snapshot(4, self.provisioning())
        with patch.object(baseline.subprocess, 'run', return_value=CompletedProcess([], 0, stdout=self.fake_database())):
            with self.assertRaisesRegex(ValueError, 'BASELINE_IMPORTED_DATA_CHANGED'):
                baseline.snapshot(3, self.provisioning())

    def test_refuses_lost_tenant_fence(self):
        with patch.object(baseline.subprocess, 'run', return_value=CompletedProcess([], 0, stdout=self.fake_database(force_rls=False))):
            with self.assertRaisesRegex(ValueError, 'BASELINE_TENANT_FENCE_CHANGED'):
                baseline.snapshot(4, self.provisioning())


if __name__ == '__main__':
    unittest.main()