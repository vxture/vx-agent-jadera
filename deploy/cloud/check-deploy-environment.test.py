import importlib.util
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location('deploy_environment', Path(__file__).with_name('check-deploy-environment.py'))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class DeployBoundary(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='jadera-deploy-identity-')
        self.addCleanup(self.directory.cleanup)
        self.file = Path(self.directory.name) / '.env'
        self.values = {'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': guard.identity.PRODUCT,
                       'JADERA_CLOUD_ORIGIN': 'https://jadera.ruyin.work', 'JADERA_CLOUD_REDIS_URL': 'redis://jadera-redis:6379',
                       'JADERA_CLOUD_DATABASE_URL': 'postgresql://jadera_svc:synthetic-private@jadera-db:5432/vxturebiz_jadera_prod'}
        self.result = {'database': 'vxturebiz_jadera_prod', 'serviceRole': 1, 'oldRoles': 0, 'ddlReady': True}
        self.result['ddl'] = [{'name': '00_baseline.sql', 'sha256': 'a' * 64, 'status': 'applied'}]
        manifest = patch.object(guard, 'checksums', return_value={'00_baseline.sql': 'a' * 64})
        manifest.start()
        self.addCleanup(manifest.stop)

    def save(self, changes=None):
        values = {**self.values, **(changes or {})}
        self.file.write_text(''.join(k + '=' + v + '\n' for k, v in values.items()))
        self.file.chmod(0o600)

    def test_migrated_cloud_target_allows_regular_release_without_applying_schema(self):
        self.save()
        query = Mock(return_value=self.result)
        receipt = guard.verify(self.file, query)
        query.assert_called_once_with()
        self.assertTrue(receipt['ready'])
        self.assertFalse(receipt['schemaApplied'])
        self.assertNotIn('synthetic-private', str(receipt))

    def test_old_client_connection_or_spare_legacy_variable_stops_before_database_probe(self):
        for change in [{'JADERA_CLOUD_CLIENT_ID': 'bidproposal'}, {'OIDC_CLIENT_ID': 'bidproposal'},
                       {'JADERA_CLOUD_DATABASE_URL': 'postgresql://jadera_svc:synthetic-private@jadera-db:5432/vxturebiz_bidproposal_prod'},
                       {'JADERA_CLOUD_PRODUCT_ID': '00000000-0000-4000-a000-000000000777'}]:
            self.save(change)
            query = Mock(side_effect=AssertionError('No database access for wrong configuration'))
            with self.assertRaises(ValueError):
                guard.verify(self.file, query)
            query.assert_not_called()

    def test_old_or_uninitialized_instance_cannot_become_a_regular_deployment(self):
        self.save()
        for change in [{'oldRoles': 1}, {'serviceRole': 0}, {'ddlReady': False}, {'database': 'vxturebiz_bidproposal_prod'}]:
            with self.assertRaisesRegex(ValueError, 'MIGRATED_TARGET_REQUIRED'):
                guard.verify(self.file, Mock(return_value={**self.result, **change}))
        unavailable = Mock(side_effect=ValueError('unavailable'))
        with self.assertRaisesRegex(ValueError, 'unavailable'):
            guard.verify(self.file, unavailable)

    def test_missing_changed_or_started_ddl_never_reaches_a_regular_release(self):
        self.save()
        for ddl in [[], [{'name': '00_baseline.sql', 'sha256': 'b' * 64, 'status': 'applied'}],
                    [{'name': '00_baseline.sql', 'sha256': 'a' * 64, 'status': 'started'}], self.result['ddl'] * 2]:
            with self.assertRaisesRegex(ValueError, 'EXACT_DDL_REQUIRED'):
                guard.verify(self.file, Mock(return_value={**self.result, 'ddl': ddl}))


if __name__ == '__main__':
    unittest.main()
