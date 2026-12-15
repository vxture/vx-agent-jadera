"""Temporary files and simulated Docker only; never access production resources."""
from copy import deepcopy
import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('runtime_stage', Path(__file__).with_name('stage-candidate-runtime.py'))
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
IMAGE = 'ghcr.io/vxture/jadera-app@sha256:' + 'a' * 64
REVISION = 'b' * 40
IMAGE_ID = 'sha256:' + '7' * 64


class RuntimeStage(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.root.chmod(0o700)
        self.addCleanup(setattr, module, 'ROOT', module.ROOT)
        module.ROOT = self.root
        self.cloud = {'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': module.base.PRODUCT, 'JADERA_CLOUD_DATABASE_URL': 'postgresql://jadera_svc:synthetic@jadera-candidate-db:5432/vxturebiz_jadera_prod', 'JADERA_CLOUD_REDIS_URL': 'redis://jadera-candidate-redis:6379'}
        self.original = {'planHash': 'c' * 64, 'image': 'original-runtime', 'source': {'ids': {'app': 'source-app', 'db': 'source-db'}, 'images': {'app': 'source-image'}}}
        self.imported = {'schema': 'jadera-candidate-import-receipt/1', 'planHash': 'd' * 64, 'sourceFingerprint': 'e' * 64, 'automaticDispatch': False, 'publicRouteChanged': False, 'finalFencedSnapshot': False, 'normalUserVerified': False, 'canonical': {'canonicalProjects': 2}}
        self.write('plan.json', self.original)
        self.write('receipt.json', {'planHash': 'c' * 64, 'candidateReady': True})
        self.write('etc/configuration.json', {'planHash': 'c' * 64, 'cloud': self.cloud})
        self.write('import/receipt.json', self.imported)
        self.env_file()
        self.receipt_hash = hashlib.sha256((self.root / 'import/receipt.json').read_bytes()).hexdigest()
        self.plan = module.input_plan(IMAGE, REVISION, self.receipt_hash)[0]

    def write(self, name, value):
        file = self.root / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(value))
        file.chmod(0o600)

    def env_file(self):
        file = self.root / 'etc/cloud.env'
        file.write_text(''.join(k + '=' + v + '\n' for k, v in self.cloud.items()))
        file.chmod(0o600)

    def current(self):
        return {'Image': IMAGE_ID, 'Config': {'Image': IMAGE, 'User': 'nextjs', 'Labels': {'vxture.jadera.runtime-plan': self.plan['planHash'], 'vxture.jadera.import': self.receipt_hash}, 'Env': [k + '=' + v for k, v in {**self.cloud, **dict.fromkeys(module.WORKERS, 'false'), 'GIT_SHA': REVISION}.items()]}, 'HostConfig': {'ReadonlyRootfs': True, 'CapDrop': ['ALL'], 'SecurityOpt': ['no-new-privileges:true']}, 'NetworkSettings': {'Networks': {module.base.NETWORK: {}}}, 'Mounts': [], 'State': {'Running': True}}

    def test_arguments_never_accept_floating_or_injected_process_values(self):
        self.assertEqual(module.arguments(IMAGE, REVISION, self.receipt_hash), (IMAGE, REVISION, self.receipt_hash))
        for args in [('latest', REVISION, self.receipt_hash), (IMAGE + ';whoami', REVISION, self.receipt_hash), (IMAGE, 'main', self.receipt_hash), (IMAGE, REVISION, 'missing')]:
            with self.assertRaises(ValueError):
                module.arguments(*args)

    def test_exact_private_import_configuration_and_disabled_workers(self):
        with self.assertRaisesRegex(ValueError, 'RUNTIME_IMPORT_RECEIPT_CHANGED'):
            module.input_plan(IMAGE, REVISION, 'f' * 64)
        (self.root / 'etc/cloud.env').write_text((self.root / 'etc/cloud.env').read_text() + 'JADERA_CLOUD_CLIENT_ID=jadera\n')
        with self.assertRaisesRegex(ValueError, 'RUNTIME_CONFIGURATION_CHANGED'):
            module.input_plan(IMAGE, REVISION, self.receipt_hash)
        self.cloud[module.WORKERS[0]] = 'true'
        self.write('etc/configuration.json', {'planHash': 'c' * 64, 'cloud': self.cloud})
        self.env_file()
        with self.assertRaisesRegex(ValueError, 'RUNTIME_WORKER_NOT_FENCED'):
            module.input_plan(IMAGE, REVISION, self.receipt_hash)

    def test_replay_rejects_changed_intent_or_symlink(self):
        file = self.root / 'intent'
        module.same_file(file, self.plan)
        original = file.read_bytes()
        module.same_file(file, self.plan)
        self.assertEqual(file.read_bytes(), original)
        with self.assertRaisesRegex(ValueError, 'RUNTIME_INTENT_CHANGED'):
            module.same_file(file, {**self.plan, 'revision': 'f' * 40})
        link = self.root / 'link'
        link.symlink_to(file)
        with self.assertRaisesRegex(ValueError, 'RUNTIME_PRIVATE_INPUT_REQUIRED'):
            module.same_file(link, self.plan)

    def test_existing_container_drift_cannot_be_adopted(self):
        good = self.current()
        module.inspect_runtime(good, self.plan, self.cloud, IMAGE, IMAGE_ID)
        changes = [lambda v: v['Config'].update(User='root'), lambda v: v['HostConfig'].update(PortBindings={'4070/tcp': [{}]}), lambda v: v['HostConfig'].update(ReadonlyRootfs=False), lambda v: v['Config'].update(Image='old-image'), lambda v: v['Config']['Env'].append(module.WORKERS[0] + '=true'), lambda v: v['Mounts'].append({'Type': 'bind'}), lambda v: v['NetworkSettings'].update(Networks={'source-net': {}})]
        for mutate in changes:
            changed = deepcopy(good)
            mutate(changed)
            with self.assertRaises(ValueError):
                module.inspect_runtime(changed, self.plan, self.cloud, IMAGE, IMAGE_ID)

    def test_exact_mirror_id_and_primary_recovery_after_timeout(self):
        refs = module.image_references(IMAGE)
        self.assertEqual(refs, [module.MIRROR_REPOSITORY + '@' + IMAGE.split('@')[1], IMAGE])
        with self.assertRaisesRegex(ValueError, 'RUNTIME_EXACT_IMAGE_REQUIRED'):
            module.image_references(IMAGE.replace('/jadera-app', '/other'))
        with patch.object(module.base, 'inspect', side_effect=[None, None, {'Id': IMAGE_ID, 'RepoDigests': [IMAGE], 'Config': {'User': 'nextjs', 'Env': ['GIT_SHA=' + REVISION]}}]), patch.object(module.subprocess, 'run', side_effect=[subprocess.TimeoutExpired('docker', 300), SimpleNamespace(returncode=0)]) as run:
            self.assertEqual(module.acquire_image(refs, REVISION), (IMAGE, IMAGE_ID))
            self.assertEqual(run.call_args_list[0].args[0][:5], ['runuser', '--user', 'stone', '--', 'docker'])
            self.assertEqual(run.call_args_list[1].args[0], ['docker', 'pull', IMAGE])
        with patch.object(module.base, 'inspect', return_value=None), patch.object(module.subprocess, 'run', side_effect=subprocess.TimeoutExpired('docker', 300)):
            with self.assertRaisesRegex(ValueError, 'RUNTIME_IMAGE_PULL_TIMEOUT'):
                module.acquire_image(refs, REVISION)
        with patch.object(module.base, 'inspect', return_value={'Id': IMAGE_ID, 'RepoDigests': [IMAGE], 'Config': {'User': 'nextjs', 'Env': ['GIT_SHA=' + REVISION]}}):
            with self.assertRaisesRegex(ValueError, 'RUNTIME_IMAGE_REVISION_CHANGED'):
                module.acquire_image(refs, REVISION)

    def test_unknown_create_effect_is_observed_before_replay_without_source_writes(self):
        current = None
        commands = []
        fail_create = True

        def inspect(kind, name, optional=False):
            if kind == 'image':
                if name.startswith(module.MIRROR_REPOSITORY):
                    return None
                return {'Id': IMAGE_ID, 'RepoDigests': [IMAGE], 'Config': {'User': 'nextjs', 'Env': ['GIT_SHA=' + REVISION]}}
            if name == module.NAME:
                return current
            if name == 'jadera-app':
                return {'Id': 'source-app', 'Image': 'source-image', 'State': {'Running': True}}
            if name == 'jadera-db':
                return {'Id': 'source-db', 'State': {'Running': True}}
            resource = name.rsplit('-', 1)[1]
            return {'Config': {'Image': 'original-runtime', 'Labels': {'vxture.jadera.plan': 'c' * 64, 'vxture.jadera.source-db': 'source-db'}}, 'State': {'Running': True}, 'HostConfig': {}, 'NetworkSettings': {'Networks': {module.base.NETWORK: {}}}, 'Mounts': [] if resource == 'app' else [{'Type': 'bind', 'Source': str(self.root / 'data' / resource)}]}

        def run(args):
            nonlocal current, fail_create
            commands.append(args)
            if args[:2] == ['docker', 'run']:
                current = self.current()
                if fail_create:
                    fail_create = False
                    raise ValueError('SIMULATED_REPLY_LOST')
                return 'container'
            if args[-1] == 'SELECT system_identifier FROM pg_control_system()':
                return '111' if args[2] == 'jadera-db' else '222'
            if 'psql' in args:
                return json.dumps({'projects': 2, 'runs': 0, 'instances': 2})
            return json.dumps([{'status': 200, 'body': {'revision': REVISION}}, {'status': 200, 'body': {'revision': REVISION, 'status': 'ready'}}])

        with patch.object(module.base, 'inspect', inspect), patch.object(module.base, 'run', run), patch.object(module.subprocess, 'run', return_value=SimpleNamespace(returncode=1)):
            with self.assertRaisesRegex(ValueError, 'SIMULATED_REPLY_LOST'):
                module.stage(IMAGE, REVISION, self.receipt_hash)
            module.stage(IMAGE, REVISION, self.receipt_hash)
            module.stage(IMAGE, REVISION, self.receipt_hash)
        created = [c for c in commands if c[:2] == ['docker', 'run']]
        self.assertEqual(len(created), 1)
        self.assertNotIn('-p', created[0])
        self.assertNotIn('--publish', created[0])
        self.assertEqual(created[0][-1], IMAGE)
        self.assertFalse(any(c[1] in ['stop', 'rm', 'rename', 'update'] for c in commands))
        result = json.loads((self.root / 'runtime/receipt.json').read_text())
        self.assertTrue(result['runtimeReady'])
        self.assertFalse(result['productionReady'])
        self.assertFalse(result['automaticDispatch'])
        self.assertFalse(result['publicRouteChanged'])
        self.assertEqual(len(result['missingAiConfiguration']), 3)


if __name__ == '__main__':
    unittest.main()
