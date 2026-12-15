"""Fixed isolated Jadera target. Invoke only from reviewer-gated db-init.

No source writes, routing, arbitrary commands, schema-on-start, or AI dispatch.
Protected credentials stay on the host. Output contains receipts, never values.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import sys
import time
from urllib.parse import urlsplit

ROOT = Path('/srv/md0/jadera/candidate')
PRODUCT = '0b08ade1-a81b-4a82-b70f-99ca90df077f'
NETWORK = 'jadera-candidate-net'


def fail(code):
    raise ValueError(code)


def run(args, data=None):
    result = subprocess.run(args, input=data, text=True, capture_output=True, timeout=180)
    if result.returncode:
        fail('CANDIDATE_OPERATION_UNCONFIRMED')
    return result.stdout.strip()


def inspect(kind, name, optional=False):
    result = subprocess.run(['docker', kind, 'inspect', name], text=True, capture_output=True, timeout=15)
    if result.returncode:
        # Docker uses a different not-found response for networks. Match only
        # this exact resource; daemon/permission/mixed errors are never absence.
        absent = {'container': 'No such container: ' + name,
                  'image': 'No such image: ' + name,
                  'network': 'network ' + name + ' not found'}.get(kind)
        if optional and absent and result.returncode == 1 and result.stderr.strip() == 'Error response from daemon: ' + absent:
            return None
        fail('CANDIDATE_INSPECTION_FAILED')
    return json.loads(result.stdout)[0]


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def secure_file(file, content):
    if file.exists() or file.is_symlink():
        fail('CANDIDATE_FILE_ALREADY_EXISTS')
    descriptor = os.open(file, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(descriptor, 'w') as stream:
        stream.write(content)
        stream.flush()
        os.fsync(stream.fileno())


def protected_json(file):
    if file.is_symlink() or file.stat().st_mode & 0o077:
        fail('CANDIDATE_PROTECTED_FILE_INVALID')
    return json.loads(file.read_text())


def origin(value, mesh_port=None):
    url = urlsplit(value)
    if url.username or url.password or url.query or url.fragment or url.path not in ('', '/'):
        fail('CANDIDATE_ORIGIN_INVALID')
    if url.scheme == 'https':
        return value.rstrip('/'), None
    octets = (url.hostname or '').split('.')
    if url.scheme != 'http' or url.port != mesh_port or len(octets) != 4 or not all(v.isdigit() and 0 <= int(v) <= 255 for v in octets) or int(octets[0]) != 100 or not 64 <= int(octets[1]) <= 127:
        fail('CANDIDATE_MESH_ORIGIN_INVALID')
    return value.rstrip('/'), url.hostname


def source_plan(image, revision):
    if not re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', image) or not re.fullmatch(r'[a-f0-9]{40}', revision):
        fail('CANDIDATE_EXACT_IMAGE_REQUIRED')
    sources = {key: inspect('container', 'jadera-' + key) for key in ('app', 'db', 'redis')}
    config = dict(entry.split('=', 1) for entry in sources['app']['Config']['Env'] if '=' in entry)
    for key in ('OIDC_CLIENT_SECRET', 'PROVISION_WEBHOOK_SECRET', 'OIDC_ISSUER', 'PLATFORM_API_URL', 'ATLAS_API_URL', 'RUNOS_API_URL'):
        if not config.get(key):
            fail('CANDIDATE_SOURCE_CONFIGURATION_MISSING')
    objects = protected_json(Path('/srv/md0/jadera/etc/oss-stable.json'))
    if objects.get('bucket') != 'agent-jadera-stable' or objects.get('prefix') != 'stable/files/' or not objects.get('credentials', {}).get('accessKeyId') or not objects.get('credentials', {}).get('accessKeySecret'):
        fail('CANDIDATE_OBJECT_CONFIGURATION_INVALID')
    source = {'ids': {key: value['Id'] for key, value in sources.items()}, 'images': {key: value['Image'] for key, value in sources.items()}, 'configurationHash': fingerprint(config), 'objectsHash': fingerprint(objects)}
    plan = {'schema': 'jadera-candidate-target/1', 'revision': revision, 'image': image, 'source': source, 'root': str(ROOT), 'network': NETWORK, 'productId': PRODUCT, 'automaticDispatch': False}
    return {**plan, 'planHash': fingerprint(plan)}, config, objects


def ensure_directories():
    if Path('/srv/md0/jadera').resolve() != Path('/srv/md0/jadera'):
        fail('CANDIDATE_ROOT_SYMLINK')
    for relative in ('', 'etc', 'data', 'data/db', 'data/redis'):
        target = ROOT / relative
        if target.is_symlink():
            fail('CANDIDATE_ROOT_SYMLINK')
        target.mkdir(mode=0o700, parents=True, exist_ok=True)
    if ROOT.stat().st_mode & 0o077:
        fail('CANDIDATE_ROOT_NOT_PRIVATE')


def configuration(plan, source, objects):
    file = ROOT / 'etc/configuration.json'
    if file.exists():
        value = protected_json(file)
        if value.get('planHash') != plan['planHash']:
            fail('CANDIDATE_CONFIGURATION_CHANGED')
        return value
    # Existing unjournaled resource or file is never silently adopted.
    if any((ROOT / ('etc/' + name)).exists() for name in ('cloud.env', 'db.env')):
        fail('CANDIDATE_CONFIGURATION_UNCONFIRMED')
    db_password, runtime_password = secrets.token_hex(32), secrets.token_hex(32)
    objects = {**objects, 'prefix': 'stable/files/candidate-' + plan['planHash'][:24] + '/'}
    probe_bytes = ('Jadera isolated candidate readiness ' + plan['planHash']).encode()
    technical_id = '00000000-0000-4000-a000-000000000777'
    probe = {'key': objects['prefix'] + '/'.join((technical_id, technical_id, PRODUCT, technical_id, 'original')), 'size': len(probe_bytes), 'sha256': hashlib.sha256(probe_bytes).hexdigest()}
    env = {'NODE_ENV': 'production', 'PORT': '4070', 'HOSTNAME': '0.0.0.0', 'JADERA_CLOUD_ORIGIN': 'https://jadera.ruyin.work', 'JADERA_CLOUD_ISSUER': origin(source['OIDC_ISSUER'])[0], 'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': PRODUCT, 'JADERA_CLOUD_CLIENT_SECRET': source['OIDC_CLIENT_SECRET'], 'JADERA_CLOUD_PROVISION_WEBHOOK_SECRET': source['PROVISION_WEBHOOK_SECRET'], 'JADERA_CLOUD_SESSION_KEY': secrets.token_hex(32), 'JADERA_CLOUD_DATABASE_URL': 'postgresql://jadera_svc:' + runtime_password + '@jadera-candidate-db:5432/vxturebiz_jadera_prod', 'JADERA_CLOUD_REDIS_URL': 'redis://jadera-candidate-redis:6379', 'JADERA_CLOUD_OBJECT_CONFIG': json.dumps(objects, separators=(',', ':')), 'JADERA_CLOUD_READINESS_OBJECT': json.dumps(probe, separators=(',', ':')), 'JADERA_CLOUD_OFFICE_DOCUMENT_ORIGIN': 'https://documents.vxture.com', 'JADERA_CLOUD_OFFICE_FETCH_BASE': 'https://jadera.ruyin.work'}
    for service, key, port in [('PLATFORM', 'PLATFORM_API_URL', 8080), ('ATLAS', 'ATLAS_API_URL', 3100), ('RUNOS', 'RUNOS_API_URL', 3120)]:
        address, host = origin(source[key], port)
        env['JADERA_CLOUD_' + service + '_ORIGIN'] = address
        if host:
            env['JADERA_CLOUD_' + service + '_MESH_HOST'] = host
    # Journal the complete protected configuration before materializing files.
    value = {'planHash': plan['planHash'], 'cloud': env, 'postgres': {'POSTGRES_USER': 'postgres', 'POSTGRES_DB': 'vxturebiz_jadera_prod', 'POSTGRES_PASSWORD': db_password}}
    secure_file(file, json.dumps(value, sort_keys=True))
    return value


def env_file(name, entries):
    if any('\n' in value or '\r' in value or '\x00' in value for value in entries.values()):
        fail('CANDIDATE_ENV_VALUE_INVALID')
    content = ''.join(key + '=' + value + '\n' for key, value in entries.items())
    file = ROOT / 'etc' / name
    if file.exists():
        if file.is_symlink() or file.stat().st_mode & 0o077:
            fail('CANDIDATE_ENVIRONMENT_DRIFT')
        # JSON journals sort keys. Environment ordering is not a value change;
        # preserve the original file bytes, rejecting ambiguous duplicate keys.
        lines = file.read_text().splitlines()
        if any('=' not in line for line in lines):
            fail('CANDIDATE_ENVIRONMENT_DRIFT')
        actual = dict(line.split('=', 1) for line in lines)
        if len(actual) != len(lines) or actual != entries:
            fail('CANDIDATE_ENVIRONMENT_DRIFT')
    else:
        secure_file(file, content)


def labels(plan):
    return {'vxture.jadera.target': 'candidate', 'vxture.jadera.plan': plan['planHash'], 'vxture.jadera.source-db': plan['source']['ids']['db']}


def ensure_network(plan):
    expected = labels(plan)
    current = inspect('network', NETWORK, True)
    if current:
        if current.get('Labels') != expected:
            fail('CANDIDATE_NETWORK_DRIFT')
        return
    args = ['docker', 'network', 'create']
    for key, value in expected.items():
        args += ['--label', key + '=' + value]
    run(args + [NETWORK])


def ensure_container(plan, kind):
    name = 'jadera-candidate-' + kind
    current = inspect('container', name, True)
    expected_labels = labels(plan)
    image = plan['image'] if kind == 'app' else plan['source']['images'][kind]
    if current:
        current_labels = current['Config'].get('Labels') or {}
        if any(current_labels.get(key) != value for key, value in expected_labels.items()) or current['Config']['Image'] != image or list(current['NetworkSettings']['Networks']) != [NETWORK] or current['HostConfig'].get('PortBindings'):
            fail('CANDIDATE_CONTAINER_DRIFT')
        expected_mount = [] if kind == 'app' else [str(ROOT / 'data' / kind)]
        if [m['Source'] for m in current['Mounts'] if m['Type'] == 'bind'] != expected_mount:
            fail('CANDIDATE_DATA_MOUNT_DRIFT')
        if kind in ('app', 'db'):
            value = protected_json(ROOT / 'etc/configuration.json')
            expected_env = value['cloud' if kind == 'app' else 'postgres']
            current_env = dict(entry.split('=', 1) for entry in current['Config']['Env'] if '=' in entry)
            if any(current_env.get(key) != val for key, val in expected_env.items()):
                fail('CANDIDATE_CONTAINER_CONFIGURATION_DRIFT')
        if kind == 'app' and (not current['HostConfig'].get('ReadonlyRootfs') or current['Config'].get('User') != 'nextjs' or 'ALL' not in (current['HostConfig'].get('CapDrop') or [])):
            fail('CANDIDATE_APP_SECURITY_DRIFT')
        if not current['State']['Running']:
            run(['docker', 'start', name])
        return
    args = ['docker', 'run', '--detach', '--name', name, '--network', NETWORK, '--restart', 'unless-stopped', '--security-opt', 'no-new-privileges:true']
    for key, value in expected_labels.items():
        args += ['--label', key + '=' + value]
    if kind == 'app':
        args += ['--env-file', str(ROOT / 'etc/cloud.env'), '--read-only', '--tmpfs', '/tmp:rw,size=64m,mode=1777', '--cap-drop', 'ALL', '--pids-limit', '128', '--memory', '768m', '--cpus', '1.0']
    else:
        destination = '/var/lib/postgresql/data' if kind == 'db' else '/data'
        args += ['--mount', 'type=bind,src=' + str(ROOT / 'data' / kind) + ',dst=' + destination, '--memory', '256m' if kind == 'db' else '128m', '--cpus', '0.5']
        if kind == 'db':
            args += ['--env-file', str(ROOT / 'etc/db.env')]
    run(args + [image])


def object_probe(plan):
    script = Path(__file__).with_name('candidate-object-probe.cjs').read_text()
    try:
        raw_hash = plan['planHash']
        if not isinstance(raw_hash, str) or not re.fullmatch(r'[a-f0-9]{64}', raw_hash):
            raise ValueError()
        plan_hash = bytes.fromhex(raw_hash).hex()
        result = subprocess.run(['docker', 'exec', '-i', 'jadera-candidate-app', 'node', '-', plan_hash], input=script, capture_output=True, text=True, timeout=60)
        value = json.loads(result.stdout)
        # Never forward an arbitrary process body or exception, even if a
        # future SDK changes its errors. These are the only public fields.
        allowed = {'objectReady', 'stage', 'http', 'providerCode', 'bytes', 'sha256'}
        if not isinstance(value, dict) or set(value) - allowed or type(value.get('objectReady')) is not bool or value.get('stage') not in ['head', 'put', 'get', 'integrity', 'configuration', 'verified']:
            raise ValueError()
        code = value.get('providerCode')
        if code is not None and (not isinstance(code, str) or not re.fullmatch(r'[A-Za-z]\w{0,63}', code, re.ASCII)):
            raise ValueError()
        status = value.get('http')
        if status is not None and (type(status) is not int or status < 100 or status > 599):
            raise ValueError()
        public = {k: value[k] for k in ['objectReady', 'stage', 'http', 'providerCode'] if k in value}
        print(json.dumps({'objectProbe': public}))
    except Exception:
        fail('CANDIDATE_OBJECT_PROBE_UNCONFIRMED')
    if result.returncode or value.get('objectReady') is not True or value.get('stage') != 'verified':
        fail('CANDIDATE_OBJECT_PROBE_UNCONFIRMED')


def prepare(image, revision):
    ddl = Path(__file__).resolve().parents[1] / 'database'
    ensure_directories()
    lock = open(ROOT / 'prepare.lock', 'a', encoding='utf8')
    os.chmod(ROOT / 'prepare.lock', 0o600)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    plan, source, objects = source_plan(image, revision)
    file = ROOT / 'plan.json'
    if file.exists():
        if protected_json(file) != plan:
            fail('CANDIDATE_PLAN_CHANGED')
    else:
        if any(inspect('container', 'jadera-candidate-' + key, True) for key in ('app', 'db', 'redis')):
            fail('CANDIDATE_UNJOURNALED_RESOURCE')
        if any(any((ROOT / 'data' / kind).iterdir()) for kind in ('db', 'redis')):
            fail('CANDIDATE_UNJOURNALED_DATA')
        secure_file(file, json.dumps(plan, sort_keys=True))
    value = configuration(plan, source, objects)
    env_file('cloud.env', value['cloud'])
    env_file('db.env', value['postgres'])
    # This product registry package is public. Do not copy or rotate host logins.
    run(['docker', 'pull', image])
    metadata = inspect('image', image)
    image_env = dict(entry.split('=', 1) for entry in metadata['Config']['Env'] if '=' in entry)
    if image_env.get('GIT_SHA') != revision or metadata['Config'].get('User') != 'nextjs':
        fail('CANDIDATE_IMAGE_PROVENANCE_MISMATCH')
    ensure_network(plan)
    ensure_container(plan, 'db')
    ensure_container(plan, 'redis')
    for attempt in range(30):
        result = subprocess.run(['docker', 'exec', 'jadera-candidate-db', 'pg_isready', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod'], capture_output=True, timeout=10)
        if result.returncode == 0:
            break
        time.sleep(1)
    else:
        fail('CANDIDATE_POSTGRES_UNAVAILABLE')
    existing_app = inspect('container', 'jadera-candidate-app', True)
    increments = list((Path(ddl) / 'ddl/incr').glob('*.sql'))
    env = {**os.environ, 'JADERA_DDL_DIR': str(Path(ddl) / 'ddl'), 'JADERA_DDL_ACTION': 'verify' if existing_app else 'apply', 'JADERA_DDL_TARGET': 'candidate', 'JADERA_CANDIDATE_PLAN_HASH': plan['planHash'], 'JADERA_SOURCE_REVISION': revision, 'JADERA_EXPECTED_INCREMENTS': str(len(increments))}
    result = subprocess.run(['bash', str(Path(ddl) / 'apply.sh')], env=env, capture_output=True, text=True, timeout=300)
    if result.returncode:
        fail('CANDIDATE_DDL_UNCONFIRMED')
    ensure_container(plan, 'app')
    # Technical private-object probe only. No tenant grant or business data is created.
    object_probe(plan)
    ready = json.loads(run(['docker', 'exec', 'jadera-candidate-app', 'node', '-e', "fetch('http://127.0.0.1:4070/api/ready',{signal:AbortSignal.timeout(10000)}).then(async r=>{console.log(JSON.stringify({status:r.status,body:await r.json()}));}).catch(()=>process.exit(1));"]))
    if ready['status'] != 200 or ready['body'].get('status') != 'ready':
        fail('CANDIDATE_NOT_READY')
    current_plan, _, _ = source_plan(image, revision)
    if current_plan != plan:
        fail('CANDIDATE_SOURCE_CHANGED')
    receipt = {'schema': 'jadera-candidate-receipt/1', 'planHash': plan['planHash'], 'revision': revision, 'image': image, 'candidateReady': True, 'normalIdentityVerified': False, 'publicRouteChanged': False, 'sourceUnchanged': True, 'automaticDispatch': False, 'businessImportPerformed': False, 'objectPrefix': json.loads(value['cloud']['JADERA_CLOUD_OBJECT_CONFIG'])['prefix']}
    receipt_file = ROOT / 'receipt.json'
    if receipt_file.exists():
        if protected_json(receipt_file) != receipt:
            fail('CANDIDATE_RECEIPT_DRIFT')
    else:
        secure_file(receipt_file, json.dumps(receipt, sort_keys=True))
    print(json.dumps(receipt))


if __name__ == '__main__':
    try:
        if len(sys.argv) != 3:
            fail('CANDIDATE_FIXED_ARGUMENTS_REQUIRED')
        raw_image, raw_revision = sys.argv[1:]
        if not re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', raw_image) or not re.fullmatch(r'[a-f0-9]{40}', raw_revision):
            fail('CANDIDATE_EXACT_IMAGE_REQUIRED')
        # Decode and re-encode fixed-length binary IDs before any process call.
        image = 'ghcr.io/vxture/jadera-app@sha256:' + bytes.fromhex(raw_image.rsplit(':', 1)[1]).hex()
        revision = bytes.fromhex(raw_revision).hex()
        prepare(image, revision)
    except Exception as error:
        # Docker/HTTP exception details may contain protected configuration.
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'CANDIDATE_[A-Z_]+', str(error)) else 'CANDIDATE_OPERATION_UNCONFIRMED'
        print(json.dumps({'ready': False, 'code': code, 'publicRouteChanged': False}))
        sys.exit(1)
