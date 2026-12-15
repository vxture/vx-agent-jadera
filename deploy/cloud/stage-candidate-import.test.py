"""Pure boundary tests; Docker, files and network effects are never invoked."""
import importlib.util
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('candidate_import', Path(__file__).with_name('stage-candidate-import.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class Boundaries(unittest.TestCase):
    def test_final_proof_requires_original_stopped_source_and_no_restart(self):
        original = {'source': {'ids': {'app': 'source'}}}
        stopped = {'Id': 'source', 'State': {'Status': 'exited', 'Running': False, 'Restarting': False},
                   'HostConfig': {'RestartPolicy': {'Name': 'no'}}}
        module.verify_source_app(stopped, original, fenced=True)
        for state in ['running', 'created', 'restarting']:
            with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_SOURCE_NOT_FENCED'):
                module.verify_source_app({**stopped, 'State': {**stopped['State'], 'Status': state}}, original, fenced=True)
        with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_SOURCE_NOT_FENCED'):
            module.verify_source_app({**stopped, 'HostConfig': {'RestartPolicy': {'Name': 'unless-stopped'}}}, original, fenced=True)
        with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_SOURCE_CHANGED'):
            module.verify_source_app({**stopped, 'Id': 'other'}, original, fenced=True)

    def test_c3_native_timestamps_and_bigints_preserve_history(self):
        row = {'id': 'fixed', 'tenant_id': None, 'created_at': '2026-12-15T00:00:00.123456Z', 'last_seq': '9007199254740993', 'status': 'deprovisioned'}
        expected = {'schema': 'jadera-provisioning-export/1', 'rows': {'app_instance': [row], 'provision_seq': [], 'webhook_delivery': []}}
        actual = {'app_instance': [{**row, 'created_at': '2026-12-15T08:00:00.123456+08:00'}], 'provision_seq': [], 'webhook_delivery': []}
        module.compare_c3(expected, actual)
        for mutation in [{'created_at': '2026-12-15T00:00:00.123457Z'}, {'tenant_id': 'guessed'}, {'status': 'provisioned'}, {'last_seq': '9007199254740994'}]:
            with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_C3_CHANGED'):
                module.compare_c3(expected, {**actual, 'app_instance': [{**row, **mutation}]})

    def test_private_replay_never_overwrites_changed_or_symlinked_input(self):
        with tempfile.TemporaryDirectory() as root:
            file = Path(root) / 'input'
            module.private(file, b'original')
            module.private(file, b'original')
            with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_INPUT_CHANGED'):
                module.private(file, b'changed')
            link = Path(root) / 'link'
            link.symlink_to(file)
            with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_SYMLINK'):
                module.private(link, b'original')

    def test_archive_rejects_digest_drift_traversal_duplicates_and_links(self):
        with tempfile.TemporaryDirectory() as root:
            saved = module.ARCHIVE
            module.ARCHIVE = Path(root) / 'input.tgz'
            self.addCleanup(setattr, module, 'ARCHIVE', saved)
            module.ARCHIVE.write_bytes(b'wrong')
            module.ARCHIVE.chmod(0o600)
            with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_ARCHIVE_CHANGED'):
                module.read_inputs('a' * 64, 'b' * 64)
            for name in ['../source.json.gz', 'plan.json']:
                with tarfile.open(module.ARCHIVE, 'w:gz') as archive:
                    for _ in range(2):
                        entry = tarfile.TarInfo(name)
                        entry.size = 2
                        archive.addfile(entry, io.BytesIO(b'{}'))
                archive_hash = module.digest(module.ARCHIVE.read_bytes())
                with self.assertRaisesRegex(ValueError, 'CANDIDATE_IMPORT_ARCHIVE_INVALID'):
                    module.read_inputs(archive_hash, 'b' * 64)


if __name__ == '__main__':
    unittest.main()
