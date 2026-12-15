"""Stage an exact repaired runtime after import; production reviewer required.

No source/container replacement, schema changes, published port or AI dispatch.
"""
import fcntl
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
import sys
import time

spec = importlib.util.spec_from_file_location('candidate_base', Path(__file__).with_name('prepare-candidate.py'))
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)
ROOT = Path('/srv/md0/jadera/candidate')
NAME = 'jadera-candidate-release-app'
MIRROR_REPOSITORY = 'crpi-xhjfv6mu59629oau.cn-beijing.personal.cr.aliyuncs.com/vx-agentstudio/jadera-app'
WORKERS = ['JADERA_CLOUD_TENDER_WORKER_ENABLED', 'JADERA_CLOUD_DELIVERY_WORKER_ENABLED', 'JADERA_CLOUD_OFFICE_WORKER_ENABLED']


def require(value, code):
    if not value:
        raise ValueError(code)


def arguments(image, revision, receipt_hash):
    require(isinstance(image, str) and re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', image), 'RUNTIME_EXACT_IMAGE_REQUIRED')
    require(isinstance(revision, str) and re.fullmatch(r'[a-f0-9]{40}', revision) and isinstance(receipt_hash, str) and re.fullmatch(r'[a-f0-9]{64}', receipt_hash), 'RUNTIME_FIXED_ARGUMENTS_REQUIRED')
    return 'ghcr.io/vxture/jadera-app@sha256:' + bytes.fromhex(image.rsplit(':', 1)[1]).hex(), bytes.fromhex(revision).hex(), bytes.fromhex(receipt_hash).hex()


def private(file):
    require(file.is_file() and all(not p.is_symlink() for p in [file, *file.parents] if p == ROOT or ROOT in p.parents) and not file.stat().st_mode & 0o077, 'RUNTIME_PRIVATE_INPUT_REQUIRED')
    return file.read_bytes()


def same_file(file, value):
    if file.exists() or file.is_symlink():
        require(json.loads(private(file)) == value, 'RUNTIME_INTENT_CHANGED')
    else:
        base.secure_file(file, json.dumps(value, sort_keys=True))


def input_plan(image, revision, receipt_hash):
    receipt_bytes = private(ROOT / 'import/receipt.json')
    require(hashlib.sha256(receipt_bytes).hexdigest() == receipt_hash, 'RUNTIME_IMPORT_RECEIPT_CHANGED')
    imported = json.loads(receipt_bytes)
    require(imported.get('schema') == 'jadera-candidate-import-receipt/1' and imported.get('automaticDispatch') is False and imported.get('publicRouteChanged') is False and imported.get('finalFencedSnapshot') is False and imported.get('normalUserVerified') is False, 'RUNTIME_IMPORT_NOT_VERIFIED')
    original = json.loads(private(ROOT / 'plan.json'))
    ready = json.loads(private(ROOT / 'receipt.json'))
    config = json.loads(private(ROOT / 'etc/configuration.json'))
    cloud = config['cloud']
    lines = private(ROOT / 'etc/cloud.env').decode().splitlines()
    require(all('=' in line for line in lines), 'RUNTIME_CONFIGURATION_CHANGED')
    actual = dict(line.split('=', 1) for line in lines)
    require(len(actual) == len(lines) and actual == cloud and config['planHash'] == original['planHash'] == ready['planHash'] and ready.get('candidateReady') is True, 'RUNTIME_CONFIGURATION_CHANGED')
    require(all(cloud.get(key) in (None, 'false') for key in WORKERS), 'RUNTIME_WORKER_NOT_FENCED')
    require(cloud.get('JADERA_CLOUD_CLIENT_ID') == 'jadera' and cloud.get('JADERA_CLOUD_PRODUCT_ID') == base.PRODUCT and cloud.get('JADERA_CLOUD_DATABASE_URL', '').split('@')[-1] == 'jadera-candidate-db:5432/vxturebiz_jadera_prod' and cloud.get('JADERA_CLOUD_REDIS_URL') == 'redis://jadera-candidate-redis:6379', 'RUNTIME_TARGET_CHANGED')
    plan = {'schema': 'jadera-candidate-runtime-plan/1', 'revision': revision, 'image': image, 'basePlanHash': original['planHash'], 'importReceiptSha256': receipt_hash, 'importPlanHash': imported['planHash'], 'sourceFingerprint': imported['sourceFingerprint'], 'configurationHash': base.fingerprint(cloud), 'automaticDispatch': False, 'publicRouteChanged': False}
    return {**plan, 'planHash': base.fingerprint(plan)}, original, imported, cloud


def image_references(image):
    require(re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', image), 'RUNTIME_EXACT_IMAGE_REQUIRED')
    suffix = '@sha256:' + bytes.fromhex(image.rsplit(':', 1)[1]).hex()
    return [MIRROR_REPOSITORY + suffix, 'ghcr.io/vxture/jadera-app' + suffix]


def verified_image(reference, revision):
    metadata = base.inspect('image', reference)
    env = dict(value.split('=', 1) for value in metadata['Config']['Env'] if '=' in value)
    require(reference in (metadata.get('RepoDigests') or []) and metadata['Config'].get('User') == 'nextjs' and env.get('GIT_SHA') == revision, 'RUNTIME_IMAGE_REVISION_CHANGED')
    return metadata['Id']


def acquire_image(references, revision):
    failures = []
    for reference in references:
        if base.inspect('image', reference, True):
            return reference, verified_image(reference, revision)
        short_digest = bytes.fromhex(reference.rsplit(':', 1)[1]).hex()
        if reference.startswith('ghcr.io/'):
            command = ['docker', 'pull', 'ghcr.io/vxture/jadera-app@sha256:' + short_digest]
        else:
            # Use the existing deployment account's registry authentication.
            command = ['runuser', '--user', 'stone', '--', 'docker', '--host', 'unix:///var/run/docker.sock', 'pull', MIRROR_REPOSITORY + '@sha256:' + short_digest]
        try:
            result = subprocess.run(command, capture_output=True, text=True, timeout=300)
        except subprocess.TimeoutExpired:
            failures.append('timeout')
            continue
        if result.returncode:
            failures.append('failed')
            continue
        return reference, verified_image(reference, revision)
    raise ValueError('RUNTIME_IMAGE_PULL_TIMEOUT' if 'timeout' in failures else 'RUNTIME_IMAGE_UNAVAILABLE')


def inspect_runtime(current, plan, cloud, reference, image_id):
    labels = current['Config'].get('Labels') or {}
    env = dict(value.split('=', 1) for value in current['Config']['Env'] if '=' in value)
    require(current['Config']['Image'] == reference and current['Image'] == image_id and labels.get('vxture.jadera.runtime-plan') == plan['planHash'] and labels.get('vxture.jadera.import') == plan['importReceiptSha256'], 'RUNTIME_CONTAINER_CHANGED')
    expected = {**cloud, **dict.fromkeys(WORKERS, 'false')}
    require(all(env.get(k) == v for k, v in expected.items()) and env.get('GIT_SHA') == plan['revision'], 'RUNTIME_CONFIGURATION_CHANGED')
    require(not current['HostConfig'].get('PortBindings') and list(current['NetworkSettings']['Networks']) == [base.NETWORK] and not any(m['Type'] == 'bind' for m in current['Mounts']), 'RUNTIME_ISOLATION_CHANGED')
    require(current['HostConfig'].get('ReadonlyRootfs') and current['Config'].get('User') == 'nextjs' and 'ALL' in (current['HostConfig'].get('CapDrop') or []) and 'no-new-privileges:true' in (current['HostConfig'].get('SecurityOpt') or []), 'RUNTIME_SANDBOX_CHANGED')


def source_target(original, imported, *, fenced=False):
    source = base.inspect('container', 'jadera-app')
    state = source['State']
    expected_state = (state['Status'] == 'exited' and source['HostConfig']['RestartPolicy']['Name'] == 'no') if fenced else state['Running']
    require(source['Id'] == original['source']['ids']['app'] and expected_state and source['Image'] == original['source']['images']['app'], 'RUNTIME_SOURCE_CHANGED')
    source_db = base.inspect('container', 'jadera-db')
    require(source_db['Id'] == original['source']['ids']['db'] and source_db['State']['Running'], 'RUNTIME_SOURCE_CHANGED')
    for kind in ['app', 'db', 'redis']:
        current = base.inspect('container', 'jadera-candidate-' + kind)
        labels = current['Config'].get('Labels') or {}
        require(current['State']['Running'] and labels.get('vxture.jadera.plan') == original['planHash'] and labels.get('vxture.jadera.source-db') == original['source']['ids']['db'] and list(current['NetworkSettings']['Networks']) == [base.NETWORK] and not current['HostConfig'].get('PortBindings'), 'RUNTIME_TARGET_CHANGED')
        if kind != 'app':
            require([m['Source'] for m in current['Mounts'] if m['Type'] == 'bind'] == [str(ROOT / 'data' / kind)], 'RUNTIME_DATA_MOUNT_CHANGED')
        else:
            require(current['Config']['Image'] == original['image'], 'RUNTIME_TARGET_CHANGED')
    systems = [base.run(['docker', 'exec', name, 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-Atc', 'SELECT system_identifier FROM pg_control_system()']).strip() for name in ['jadera-db', 'jadera-candidate-db']]
    require(all(v.isdecimal() for v in systems) and systems[0] != systems[1], 'RUNTIME_INSTANCE_NOT_ISOLATED')
    sql = "SELECT json_build_object('projects',(SELECT count(*) FROM proposal.projects),'runs',(SELECT count(*) FROM execution.runs),'instances',(SELECT count(*) FROM vx_provision.app_instance))"
    value = json.loads(base.run(['docker', 'exec', 'jadera-candidate-db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-Atc', sql]))
    require(value['runs'] == 0 and value['projects'] == imported['canonical']['canonicalProjects'] and value['instances'] > 0, 'RUNTIME_TARGET_MODIFIED')


def stage(image, revision, receipt_hash):
    image, revision, receipt_hash = arguments(image, revision, receipt_hash)
    references = image_references(image)
    require(ROOT.resolve() == ROOT and ROOT.is_dir() and not ROOT.stat().st_mode & 0o077, 'RUNTIME_ROOT_NOT_PRIVATE')
    lock_file = ROOT / 'prepare.lock'
    require(not lock_file.is_symlink(), 'RUNTIME_LOCK_INVALID')
    with lock_file.open('a') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        plan, original, imported, cloud = input_plan(image, revision, receipt_hash)
        source_target(original, imported)
        directory = ROOT / 'runtime'
        require(not directory.is_symlink(), 'RUNTIME_ROOT_NOT_PRIVATE')
        directory.mkdir(mode=0o700, exist_ok=True)
        require(not directory.stat().st_mode & 0o077, 'RUNTIME_ROOT_NOT_PRIVATE')
        same_file(directory / 'plan.json', plan)
        current = base.inspect('container', NAME, True)
        if current:
            reference = next((value for value in references if value == current['Config']['Image']), None)
            require(reference, 'RUNTIME_CONTAINER_CHANGED')
            inspect_runtime(current, plan, cloud, reference, verified_image(reference, revision))
            require(current['State']['Running'], 'RUNTIME_EXISTING_STOPPED')
        else:
            reference, image_id = acquire_image(references, revision)
            args = ['docker', 'run', '-d', '--pull=never', '--name', NAME, '--network', base.NETWORK, '--restart', 'unless-stopped', '--security-opt', 'no-new-privileges:true', '--label', 'vxture.jadera.runtime-plan=' + plan['planHash'], '--label', 'vxture.jadera.import=' + receipt_hash, '--env-file', str(ROOT / 'etc/cloud.env'), '--read-only', '--tmpfs', '/tmp:rw,size=64m,mode=1777', '--cap-drop', 'ALL', '--pids-limit', '128', '--memory', '768m', '--cpus', '1.0']
            for key in WORKERS:
                args += ['--env', key + '=false']
            base.run(args + [reference])
            inspect_runtime(base.inspect('container', NAME), plan, cloud, reference, image_id)
        script = "Promise.all(['/api/health','/api/ready'].map(async p=>{const r=await fetch('http://127.0.0.1:4070'+p,{signal:AbortSignal.timeout(10000)});return {status:r.status,body:await r.json()};})).then(v=>console.log(JSON.stringify(v))).catch(()=>process.exit(1))"
        for _ in range(20):
            try:
                probes = json.loads(base.run(['docker', 'exec', NAME, 'node', '-e', script]))
                if all(p['status'] == 200 and p['body'].get('revision') == revision for p in probes) and probes[1]['body'].get('status') == 'ready':
                    break
            except Exception:
                pass
            time.sleep(2)
        else:
            raise ValueError('RUNTIME_READINESS_UNCONFIRMED')
        source_target(original, imported)
        result = {'schema': 'jadera-candidate-runtime-receipt/1', 'planHash': plan['planHash'], 'importReceiptSha256': receipt_hash, 'revision': revision, 'image': image, 'runtimeReady': True, 'missingAiConfiguration': [k for k in ['JADERA_CLOUD_AI_ENDPOINT', 'JADERA_CLOUD_AI_POLICY_REVISION', 'JADERA_CLOUD_AI_COST_POLICY'] if not cloud.get(k)], 'normalUserVerified': False, 'productionReady': False, 'automaticDispatch': False, 'publicRouteChanged': False}
        if reference != image:
            result['mirrorImage'] = reference
        same_file(directory / 'receipt.json', result)
        print(json.dumps(result))


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 4, 'RUNTIME_FIXED_ARGUMENTS_REQUIRED')
        stage(*sys.argv[1:])
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'RUNTIME_[A-Z_]+', str(error)) else 'RUNTIME_OPERATION_UNCONFIRMED'
        print(json.dumps({'runtimeReady': False, 'code': code, 'publicRouteChanged': False}))
        raise SystemExit(1)
