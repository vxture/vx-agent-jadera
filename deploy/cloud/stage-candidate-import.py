"""Fixed isolated business preloading. Only the protected db-init may invoke it."""
import fcntl
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import pwd
import re
import subprocess
import sys
import tarfile
from datetime import datetime

ROOT = Path('/srv/md0/jadera/candidate')
INPUT = ROOT / 'import/input'
ARCHIVE = None  # Tests supply an owned directory; production uses the OS service account.
PLAN_FILE = 'plan.json'
SOURCE_FILE = 'source.json.gz'
C3_FILE = 'c3.json'
NAMES = {PLAN_FILE, SOURCE_FILE, C3_FILE, 'scope-proof.json', 'product-proof.json'}


def require(ok, code):
    if not ok:
        raise ValueError(code)


def call(args, timeout=60):
    p = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
    require(p.returncode == 0, 'CANDIDATE_IMPORT_HOST_UNCONFIRMED')
    return p.stdout


def digest(data):
    return hashlib.sha256(data).hexdigest()


def private(file, data):
    require(not file.is_symlink(), 'CANDIDATE_IMPORT_SYMLINK')
    if file.exists():
        require(file.is_file() and file.read_bytes() == data and file.stat().st_mode & 0o077 == 0, 'CANDIDATE_IMPORT_INPUT_CHANGED')
        return
    fd = os.open(file, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def read_inputs(archive_hash, plan_hash):
    archive_file = ARCHIVE if ARCHIVE is not None else Path(pwd.getpwnam('stone').pw_dir) / '.local/share/jadera-release/candidate-input.tgz'
    require(archive_file.is_file() and archive_file.resolve() == archive_file and archive_file.stat().st_mode & 0o077 == 0 and archive_file.parent.stat().st_mode & 0o077 == 0 and archive_file.stat().st_size <= 128 * 1024 * 1024, 'CANDIDATE_IMPORT_ARCHIVE_INVALID')
    require(digest(archive_file.read_bytes()) == archive_hash, 'CANDIDATE_IMPORT_ARCHIVE_CHANGED')
    with tarfile.open(archive_file, 'r:gz') as archive:
        entries = archive.getmembers()
        require(len(entries) == len(NAMES) and {m.name for m in entries} == NAMES, 'CANDIDATE_IMPORT_ARCHIVE_INVALID')
        limits = {SOURCE_FILE: 128 * 1024 * 1024, C3_FILE: 2 * 1024 * 1024, PLAN_FILE: 1024 * 1024, 'scope-proof.json': 65536, 'product-proof.json': 65536}
        require(all(m.isfile() and m.size <= limits[m.name] for m in entries), 'CANDIDATE_IMPORT_ARCHIVE_INVALID')
        values = {m.name: archive.extractfile(m).read() for m in entries}
    plan = json.loads(values[PLAN_FILE])
    require(plan.get('schema') == 'jadera-candidate-import-plan/1' and plan.get('planHash') == plan_hash and plan.get('automaticDispatch') is False and plan.get('finalFencedSnapshot') is False, 'CANDIDATE_IMPORT_PLAN_CHANGED')
    with gzip.GzipFile(fileobj=io.BytesIO(values[SOURCE_FILE])) as zipped:
        raw = zipped.read(256 * 1024 * 1024 + 1)
    require(len(raw) <= 256 * 1024 * 1024, 'CANDIDATE_IMPORT_ARCHIVE_INVALID')
    source = json.loads(raw)
    require(source['sourceFingerprint'] == plan['sourceFingerprint'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')
    return values, plan, source


def compare_c3(expected, actual):
    def normalize(rows):
        result = []
        for row in rows:
            value = dict(row)
            for key in ['provisioned_at', 'created_at', 'updated_at', 'occurred_at']:
                if value.get(key) is not None:
                    value[key] = datetime.fromisoformat(value[key].replace('Z', '+00:00'))
            if 'last_seq' in value:
                value['last_seq'] = str(value['last_seq'])
            result.append(value)
        return sorted(result, key=lambda x: x['id'])
    require(expected.get('schema') == 'jadera-provisioning-export/1' and set(expected['rows']) == {'app_instance', 'provision_seq', 'webhook_delivery'}, 'CANDIDATE_IMPORT_C3_CHANGED')
    require(all(normalize(expected['rows'][key]) == normalize(actual[key]) for key in expected['rows']), 'CANDIDATE_IMPORT_C3_CHANGED')


def observe_source(plan, source, c3, *, fenced=False):
    old = json.loads(call(['docker', 'inspect', 'jadera-app']))[0]
    original = json.loads((ROOT / PLAN_FILE).read_text())
    verify_source_app(old, original, fenced=fenced)
    expected = {f['path']: f for f in source['sourceFiles']}
    base = Path('/srv/md0/jadera/data/workbench')
    observed = set()
    for file in base.rglob('*'):
        require(not file.is_symlink(), 'CANDIDATE_IMPORT_SOURCE_SYMLINK')
        if not file.is_file() or file.name.endswith('-shm'):
            continue
        relative = file.relative_to(base).as_posix()
        record = expected.get(relative)
        require(record and file.stat().st_size == record['size'] and digest(file.read_bytes()) == record['sha256'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')
        observed.add(relative)
    require(observed == set(expected), 'CANDIDATE_IMPORT_SOURCE_CHANGED')
    require(plan['scope']['productId'] == '0b08ade1-a81b-4a82-b70f-99ca90df077f', 'CANDIDATE_IMPORT_SCOPE_MISMATCH')
    rows = {}
    for table in ['app_instance', 'provision_seq', 'webhook_delivery']:
        query = 'SELECT coalesce(json_agg(row_to_json(t)),\'[]\'::json) FROM (SELECT * FROM vx_provision.' + table + ' ORDER BY id) t'
        rows[table] = json.loads(call(['docker', 'exec', 'jadera-db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_bidproposal_prod', '-Atc', query]))
    compare_c3(c3, rows)
    latest = json.loads(call(['docker', 'inspect', 'jadera-app']))[0]
    verify_source_app(latest, original, fenced=fenced)
    require(latest['State']['StartedAt'] == old['State']['StartedAt'] and latest['State']['FinishedAt'] == old['State']['FinishedAt'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')
    return old['Id']


def verify_source_app(container, original, *, fenced):
    require(container['Id'] == original['source']['ids']['app'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')
    state = container['State']
    if fenced:
        require(state['Status'] == 'exited' and not state['Running'] and not state['Restarting'] and container['HostConfig']['RestartPolicy']['Name'] == 'no', 'CANDIDATE_IMPORT_SOURCE_NOT_FENCED')
    else:
        require(state['Running'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')


def stage(archive_hash, plan_hash):
    require(ROOT.resolve() == ROOT and all(not p.is_symlink() for p in ROOT.parents), 'CANDIDATE_IMPORT_SYMLINK')
    require((ROOT / 'receipt.json').is_file(), 'CANDIDATE_IMPORT_TARGET_NOT_READY')
    lock = open(ROOT / 'prepare.lock', 'a', encoding='utf8')
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    values, plan, source = read_inputs(archive_hash, plan_hash)
    ready = json.loads((ROOT / 'receipt.json').read_text())
    require(ready.get('candidateReady') and ready['image'] == plan['image'] and ready['revision'] == plan['runtimeRevision'], 'CANDIDATE_IMPORT_TARGET_CHANGED')
    app = json.loads(call(['docker', 'inspect', 'jadera-candidate-app']))[0]
    require(app['State']['Running'] and not app['HostConfig'].get('PortBindings') and app['Config']['Image'] == plan['image'], 'CANDIDATE_IMPORT_TARGET_CHANGED')
    require(not any(x.startswith('JADERA_CLOUD_TENDER_WORKER_ENABLED=true') for x in app['Config']['Env']), 'CANDIDATE_IMPORT_WORKER_RUNNING')
    c3 = json.loads(values[C3_FILE])
    source_id = observe_source(plan, source, c3)
    target_db = json.loads(call(['docker', 'inspect', 'jadera-candidate-db']))[0]
    original = json.loads((ROOT / PLAN_FILE).read_text())
    labels = target_db['Config'].get('Labels') or {}
    require(target_db['State']['Running'] and labels.get('vxture.jadera.plan') == ready['planHash'] and labels.get('vxture.jadera.source-db') == original['source']['ids']['db'] and target_db['Id'] != original['source']['ids']['db'], 'CANDIDATE_IMPORT_TARGET_CHANGED')
    source_system = call(['docker', 'exec', 'jadera-db', 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-Atc', 'SELECT system_identifier FROM pg_control_system()']).strip()
    target_system = call(['docker', 'exec', 'jadera-candidate-db', 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-Atc', 'SELECT system_identifier FROM pg_control_system()']).strip()
    require(source_system.isdecimal() and target_system.isdecimal() and source_system != target_system, 'CANDIDATE_IMPORT_INSTANCE_NOT_ISOLATED')
    for directory in [ROOT / 'import', INPUT]:
        require(not directory.is_symlink(), 'CANDIDATE_IMPORT_SYMLINK')
        directory.mkdir(mode=0o700, exist_ok=True)
        os.chmod(directory, 0o700)
    for name, data in values.items():
        private(INPUT / name, data)
    operator = Path(__file__).resolve().parents[2]
    require((operator / 'agent-server/node_modules/pg').exists() and (operator / 'agent-server/dist/scope.js').is_file(), 'CANDIDATE_IMPORT_OPERATOR_INCOMPLETE')
    args = ['docker', 'run', '--rm', '--name', 'jadera-import-' + plan_hash[:16], '--network', 'jadera-candidate-net', '--user', '0:0', '--read-only', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--pids-limit', '128', '--memory', '1g', '--cpus', '1', '--tmpfs', '/tmp:rw,size=64m', '--env-file', str(ROOT / 'etc/cloud.env'), '--env-file', str(ROOT / 'etc/db.env'), '--mount', 'type=bind,src=' + str(operator / 'agent-server') + ',dst=/operator/agent-server,readonly', '--mount', 'type=bind,src=' + str(INPUT) + ',dst=/input,readonly', '--entrypoint', 'node', plan['image'], '/operator/agent-server/scripts/migration/candidate-cli.mjs', plan_hash]
    result = json.loads(call(args, timeout=900))
    require(result.get('schema') == 'jadera-candidate-import-receipt/1' and result.get('planHash') == plan_hash and result.get('automaticDispatch') is False and result.get('publicRouteChanged') is False and result.get('finalFencedSnapshot') is False, 'CANDIDATE_IMPORT_UNCONFIRMED')
    require(observe_source(plan, source, c3) == source_id, 'CANDIDATE_IMPORT_SOURCE_CHANGED')
    # The complete private receipt is retained; only bounded summaries leave host.
    private(ROOT / 'import/receipt.json', json.dumps(result, sort_keys=True).encode())
    print(json.dumps({'imported': True, 'planHash': plan_hash, 'canonicalProjects': result['canonical']['canonicalProjects'], 'historicalProjectContainers': result['canonical']['historicalProjectContainers'], 'verifiedFileReferences': result['verifiedFileReferences'], 'automaticDispatch': False, 'publicRouteChanged': False, 'finalFencedSnapshot': False}))


if __name__ == '__main__':
    try:
        require(len(sys.argv) == 3 and all(re.fullmatch(r'[a-f0-9]{64}', x) for x in sys.argv[1:]), 'CANDIDATE_IMPORT_FIXED_ARGUMENTS_REQUIRED')
        stage(*sys.argv[1:])
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'CANDIDATE_IMPORT_[A-Z_]+', str(error)) else 'CANDIDATE_IMPORT_UNCONFIRMED'
        print(json.dumps({'imported': False, 'code': code, 'publicRouteChanged': False}))
        raise SystemExit(1)
