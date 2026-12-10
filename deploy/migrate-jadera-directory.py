#!/usr/bin/env python3
"""Fixed, reviewer-gated directory relocation; never a cloud business upgrade."""
import argparse
import copy
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import time
from urllib.parse import urlsplit, urlunsplit

SOURCE = Path('/srv/md0/bidproposal')
TARGET = Path('/srv/md0/jadera')
BACKUP = TARGET / 'backups/directory-migration'
KINDS = ('app', 'db', 'redis')
OLD = {k: 'bidproposal-' + k for k in KINDS}
NEW = {k: 'jadera-' + k for k in KINDS}
MOUNTS = {'app': ('workbench', '/data/workbench'), 'db': ('db', '/var/lib/postgresql/data'), 'redis': ('redis', '/data')}
IMAGES = {'app': 'sha256:2373f656f182247c21adc0cca45e2e09cf3d24540a072f7a5b4e2bc0a712101a',
          'db': 'sha256:a0aa83bb6b608d6d3471e79745b6be0fd25f09d1ae6a2ad87bb4b0074816ffbf',
          'redis': 'sha256:7f7d30b7fdd09467bac58198a1f166dd69789d348d4fe859cccb20e0cf287fbe'}
DB = 'vxturebiz_bidproposal_prod'
MARKER = 'DIRECTORY_SEPARATED'
COMPOSE_PATH = 'deploy/docker-compose.yml'
VERSION_PATH = 'deploy/VERSION'
ENV_PATH = 'etc/.env'
DEPLOY_SCRIPT = 'deploy/deploy.sh'
CONFIG_PATHS = [ENV_PATH, COMPOSE_PATH, DEPLOY_SCRIPT, VERSION_PATH]
COMPOSE = TARGET / COMPOSE_PATH
TASK_INSPECTOR = r"""
const fs=require('fs'),path=require('path'),crypto=require('crypto'),{createRequire}=require('module');
const runtime=require.resolve('@vxture/ruyin-node-runtime',{paths:['/app/portals/app']});
const native=createRequire(runtime)('better-sqlite3-multiple-ciphers');
const base=process.env.BID_RUNTIME_DATA_DIR,master=Buffer.from(process.env.BID_RUNTIME_MASTER_KEY,'hex');
let files=0;const states={};
for(const ns of fs.readdirSync(base))for(const area of ['libraries','projects']){
 const root=path.join(base,ns),dir=path.join(root,area);if(!fs.existsSync(dir))continue;
 for(const id of fs.readdirSync(dir)){
  const container=path.join(dir,id),file=path.join(container,'project.db');if(!fs.existsSync(file))continue;
  const relative=path.relative(root,container).split(path.sep).join('/');
  const key=crypto.createHmac('sha256',master).update(JSON.stringify(['bid-runtime-v1',ns,relative])).digest('hex');
  const db=new native(file,{readonly:true,fileMustExist:true});db.pragma("cipher='sqlcipher'");
  db.pragma('key='+JSON.stringify('x'+String.fromCharCode(39)+key+String.fromCharCode(39)));db.pragma('query_only=ON');files++;
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='task_instances'").get())
   for(const row of db.prepare('SELECT data FROM task_instances').all()){
    const value=JSON.parse(row.data);states[value.state]=(states[value.state]||0)+1;
   }
  db.close();
 }
}
const inFlight=Object.entries(states).filter(([s])=>!['completed','failed','cancelled','succeeded'].includes(s)).reduce((sum,[,n])=>sum+n,0);
console.log(JSON.stringify({files,states,inFlight}));
"""


class MigrationError(Exception):
    pass


def require(value, code):
    if not value:
        raise MigrationError(code)


def run(args, timeout=60, body=None, binary=False):
    result = subprocess.run(args, input=body, capture_output=True, text=not binary, timeout=timeout)
    require(result.returncode == 0, 'HOST_OPERATION_FAILED')
    return result.stdout


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


def private(path, value):
    require(not path.is_symlink(), 'PRIVATE_FILE_SYMLINK')
    if isinstance(value, bytes):
        data = value
    elif isinstance(value, str):
        data = value.encode()
    else:
        data = json.dumps(value, sort_keys=True, indent=2).encode()
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, 'O_NOFOLLOW', 0), 0o600)
    with os.fdopen(fd, 'wb') as stream:
        os.chmod(path, 0o600)
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())


def inspect(name):
    return json.loads(run(['docker', 'inspect', name]))[0]


def container_names():
    return run(['docker', 'ps', '-a', '--format', '{{.Names}}']).splitlines()


def env(item):
    entries = item['Config']['Env']
    result = {v.split('=', 1)[0]: v.split('=', 1)[1] for v in entries}
    require(len(result) == len(entries), 'DUPLICATE_ENVIRONMENT_KEY')
    require(all('\n' not in v and '\r' not in v and '\x00' not in v for v in entries), 'MULTILINE_ENVIRONMENT')
    return result


def target_env(item, kind):
    result = env(item)
    if kind == 'app':
        for key, old, new, schemes in [('DATABASE_URL', OLD['db'], NEW['db'], ('postgres', 'postgresql')),
                                        ('REDIS_URL', OLD['redis'], NEW['redis'], ('redis',))]:
            original = result[key]
            u = urlsplit(original)
            require(u.scheme in schemes and u.hostname == old, 'UNEXPECTED_DEPENDENCY_URL')
            # Replace only hostname, preserving encoded credentials and all URL parameters.
            netloc = u.netloc.rsplit('@', 1)
            hostport = netloc[-1]
            require(hostport == old or hostport.startswith(old + ':'), 'UNEXPECTED_DEPENDENCY_URL')
            netloc[-1] = new + hostport[len(old):]
            result[key] = urlunsplit((u.scheme, '@'.join(netloc), u.path, u.query, u.fragment))
            require(original != result[key], 'DEPENDENCY_NOT_CHANGED')
    return result


def validate(items):
    for kind, item in items.items():
        c, h = item['Config'], item['HostConfig']
        require(item['Name'] == '/' + OLD[kind] and item['State']['Running'], 'SOURCE_NOT_RUNNING')
        require(item['Image'] == IMAGES[kind], 'SOURCE_IMAGE_CHANGED')
        require(list(item['NetworkSettings']['Networks']) == ['bidproposal-net'], 'SOURCE_NETWORK_CHANGED')
        for key in ['Privileged', 'Devices', 'Links', 'CapAdd', 'CapDrop', 'SecurityOpt', 'ExtraHosts', 'Dns', 'Tmpfs', 'Ulimits', 'ReadonlyRootfs']:
            require(not h.get(key), 'UNSUPPORTED_RUNTIME_OPTION')
        require(h.get('RestartPolicy', {}).get('Name') == 'unless-stopped', 'RESTART_POLICY_CHANGED')
        require(h.get('Memory', 0) == 0 and h.get('NanoCpus', 0) == 0, 'RESOURCE_LIMIT_CHANGED')
        require(h.get('LogConfig') == {'Type': 'json-file', 'Config': {}}, 'LOGGING_CHANGED')
        mount, destination = MOUNTS[kind]
        require(len(item['Mounts']) == 1, 'UNEXPECTED_MOUNT')
        m = item['Mounts'][0]
        require(m['Type'] == 'bind' and m['Source'] == str(SOURCE / 'data' / mount) and m['Destination'] == destination and m['RW'], 'UNEXPECTED_MOUNT')
        ports = h.get('PortBindings') or {}
        require(ports == ({'4070/tcp': [{'HostIp': '', 'HostPort': '4070'}]} if kind == 'app' else {}), 'PORT_CHANGED')
        require(c.get('Entrypoint') == ['docker-entrypoint.sh'], 'ENTRYPOINT_CHANGED')
        target_env(item, kind)


def office_fingerprint():
    item = inspect('office-documentserver')
    require(item['State']['Running'], 'SHARED_OFFICE_NOT_RUNNING')
    require(all(Path(m['Source']).is_relative_to('/srv/md0/office') for m in item['Mounts'] if m['Type'] == 'bind'), 'OFFICE_NOT_INDEPENDENT')
    return digest({'Id': item['Id'], 'Image': item['Image'], 'Mounts': sorted(item['Mounts'], key=lambda m: m['Destination'])})


def boundary():
    for root in [SOURCE, TARGET]:
        require(root.resolve() == root and not any(p.is_symlink() for p in [root, *root.parents]), 'ROOT_SYMLINK')
    require(SOURCE != TARGET and not SOURCE.is_relative_to(TARGET) and not TARGET.is_relative_to(SOURCE), 'ROOT_OVERLAP')
    for path in [TARGET / 'etc', TARGET / 'deploy', TARGET / 'data', TARGET / 'backups', BACKUP]:
        require(not path.is_symlink(), 'TARGET_SYMLINK')


def source_plan():
    boundary()
    items = {k: inspect(OLD[k]) for k in KINDS}
    validate(items)
    config = {}
    for name in CONFIG_PATHS:
        p = SOURCE / name
        require(p.is_file() and not p.is_symlink(), 'SOURCE_CONFIG_MISSING')
        config[name] = hashlib.sha256(p.read_bytes()).hexdigest()
    canonical = {}
    for kind, item in items.items():
        canonical[kind] = {key: copy.deepcopy(item[key]) for key in ['Id', 'Image', 'Config', 'HostConfig', 'Mounts']}
        canonical[kind]['Config']['Env'].sort()
        canonical[kind]['Mounts'].sort(key=lambda m: m['Destination'])
    value = {'runtime': canonical, 'config': config, 'office': office_fingerprint()}
    return items, digest(value), value['office']


def compose_health(health):
    value = {'test': [v.replace('$', '$$') for v in health['Test']]}
    for source, target in [('Interval', 'interval'), ('Timeout', 'timeout'), ('StartPeriod', 'start_period'), ('StartInterval', 'start_interval')]:
        if health.get(source):
            value[target] = str(health[source]) + 'ns'
    if 'Retries' in health:
        value['retries'] = health['Retries']
    return value


def compose(items):
    services = {}
    for kind, item in items.items():
        c, h = item['Config'], item['HostConfig']
        mount, destination = MOUNTS[kind]
        service = {'image': item['Image'], 'pull_policy': 'never', 'container_name': NEW[kind],
                   'hostname': NEW[kind], 'restart': h['RestartPolicy']['Name'], 'networks': ['jadera-net'],
                   'env_file': [{'path': '../etc/' + kind + '.env', 'format': 'raw'}],
                   'entrypoint': c['Entrypoint'], 'command': c['Cmd'], 'working_dir': c.get('WorkingDir') or '/',
                   'stop_grace_period': '120s', 'shm_size': h['ShmSize'],
                   'volumes': [{'type': 'bind', 'source': str(TARGET / 'data' / mount), 'target': destination,
                                'bind': {'create_host_path': False}}]}
        if c.get('User'):
            service['user'] = c['User']
        if c.get('StopSignal'):
            service['stop_signal'] = c['StopSignal']
        health = c.get('Healthcheck')
        if health:
            service['healthcheck'] = compose_health(health)
        if kind == 'app':
            service['ports'] = [{'target': 4070, 'published': '4070', 'protocol': 'tcp'}]
        services[kind] = service
    return {'name': 'jadera', 'services': services, 'networks': {'jadera-net': {'name': 'jadera-net'}}}


def state(value=None):
    path = BACKUP / 'state.private.json'
    if value is None:
        require(path.is_file() and not path.is_symlink(), 'STATE_MISSING')
        return json.loads(path.read_text())
    private(path.with_suffix('.next'), value)
    os.replace(path.with_suffix('.next'), path)


def tree(root):
    require(root.is_dir() and not root.is_symlink(), 'DATA_BOUNDARY')
    values = []
    for p in [root, *sorted(root.rglob('*'))]:
        s = p.lstat()
        if p.is_symlink():
            require(not Path(os.readlink(p)).is_absolute() and p.resolve().is_relative_to(root.resolve()), 'EXTERNAL_DATA_LINK')
            content = ['link', os.readlink(p)]
        elif p.is_file():
            h = hashlib.sha256()
            with p.open('rb') as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b''):
                    h.update(block)
            content = ['file', s.st_size, h.hexdigest()]
        else:
            require(p.is_dir(), 'UNSUPPORTED_DATA_OBJECT')
            content = ['dir']
        values.append([str(p.relative_to(root)), stat.S_IMODE(s.st_mode), s.st_uid, s.st_gid, content])
    return {'sha256': digest(values), 'objects': len(values)}


def sync_data(reverse=False):
    origin, destination = (TARGET, SOURCE) if reverse else (SOURCE, TARGET)
    receipts = {}
    for name, _ in MOUNTS.values():
        left, right = origin / 'data' / name, destination / 'data' / name
        require(left.resolve() == left and right.resolve() == right, 'DATA_SYMLINK')
        require(left.is_dir() and right.is_dir(), 'DATA_MISSING')
        run(['rsync', '-aHAX', '--numeric-ids', '--delete', str(left) + '/', str(right) + '/'], timeout=300)
        receipts[name] = tree(left)
        require(receipts[name] == tree(right), 'DATA_COPY_MISMATCH')
    return receipts


def no_other_writers(allowed):
    ids = run(['docker', 'ps', '-q']).splitlines()
    for item in json.loads(run(['docker', 'inspect', *ids])) if ids else []:
        for m in item['Mounts']:
            if m['RW'] and m['Type'] == 'bind' and any(Path(m['Source']).is_relative_to(root / 'data') for root in [SOURCE, TARGET]):
                require(item['Name'].lstrip('/') in allowed, 'UNEXPECTED_DATA_WRITER')


def wait_ready(kind, name):
    for _ in range(60):
        if kind == 'db':
            args = ['docker', 'exec', name, 'pg_isready', '-U', 'postgres', '-d', DB]
        elif kind == 'redis':
            args = ['docker', 'exec', name, 'redis-cli', 'ping']
        else:
            if inspect(name)['State'].get('Health', {}).get('Status') == 'healthy':
                return
            time.sleep(2)
            continue
        result = subprocess.run(args, capture_output=True, timeout=10)
        if result.returncode == 0:
            return
        time.sleep(1)
    raise MigrationError('SERVICE_NOT_READY')


def pg_facts(container, database=DB):
    prefix = ['docker', 'exec', container, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database, '-At']
    names = json.loads(run(prefix + ['-c', "SELECT coalesce(json_agg(ARRAY[schemaname,tablename] ORDER BY schemaname,tablename),'[]') FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');"]))
    result = []
    for schema, table in names:
        quote = lambda value: '"' + value.replace('"', '""') + '"'
        # Compare both row counts and a stable hash of every restored row.
        fact = run(prefix + ['-c', "SELECT count(*)||':'||encode(sha256(convert_to(coalesce(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY to_jsonb(t)::text),''),'UTF8')),'hex') FROM " + quote(schema) + '.' + quote(table) + ' t']).strip()
        count, row_hash = fact.split(':')
        result.append([schema, table, int(count), row_hash])
    return {'tables': len(result), 'rows': sum(row[2] for row in result), 'sha256': digest(result)}


def restore_check():
    name = 'jadera-migration-restore'
    require(name not in container_names(), 'RESTORE_CONTAINER_EXISTS')
    run(['docker', 'run', '-d', '--name', name, '--network', 'none', '--restart', 'no', '--tmpfs', '/var/lib/postgresql/data:rw',
         '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', IMAGES['db']], timeout=60)
    try:
        for _ in range(60):
            probe = subprocess.run(['docker', 'exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], capture_output=True, timeout=10)
            if probe.returncode == 0:
                break
            time.sleep(1)
        else:
            raise MigrationError('RESTORE_DB_NOT_READY')
        roles = run(['docker', 'exec', OLD['db'], 'psql', '-X', '-U', 'postgres', '-d', DB, '-At', '-c',
                     "SELECT format('CREATE ROLE %I;',rolname) FROM pg_roles WHERE rolname NOT LIKE 'pg_%' AND rolname <> 'postgres';"])
        run(['docker', 'exec', '-i', name, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], body=roles)
        run(['docker', 'exec', '-i', name, 'pg_restore', '--exit-on-error', '--no-owner', '--no-privileges', '-U', 'postgres', '-d', 'postgres'],
            timeout=120, body=(BACKUP / 'database.dump').read_bytes(), binary=True)
        return pg_facts(name, 'postgres')
    finally:
        run(['docker', 'rm', '-f', name])


def prepare(expected):
    items, fingerprint, office = source_plan()
    require(fingerprint == expected, 'SOURCE_FINGERPRINT_CHANGED')
    require(not BACKUP.exists() and not COMPOSE.exists() and not (TARGET / 'data').exists(), 'TARGET_DEPLOYMENT_EXISTS')
    require(not any((TARGET / 'etc' / name).exists() for name in ['.env', 'app.env', 'db.env', 'redis.env']), 'TARGET_ENV_EXISTS')
    require(not any(n in container_names() for n in NEW.values()), 'TARGET_CONTAINER_EXISTS')
    require('jadera-net' not in run(['docker', 'network', 'ls', '--format', '{{.Name}}']).splitlines(), 'TARGET_NETWORK_EXISTS')
    network = json.loads(run(['docker', 'network', 'inspect', 'bidproposal-net']))[0]
    require(set(network['Containers']) == {v['Id'] for v in items.values()}, 'SHARED_SOURCE_NETWORK')
    no_other_writers(set(OLD.values()))
    size = int(run(['du', '-sb', str(SOURCE / 'data')]).split()[0])
    require(shutil.disk_usage(TARGET.parent).free > 5 * size + 1024 ** 3, 'BACKUP_CAPACITY_REQUIRED')
    TARGET.mkdir(mode=0o755, exist_ok=True)
    for path in [TARGET / 'deploy', TARGET / 'etc', TARGET / 'data', TARGET / 'backups', BACKUP]:
        path.mkdir(mode=0o700 if path.name in ['etc', 'backups', 'directory-migration'] else 0o755, exist_ok=True)
    for kind, (mount, _) in MOUNTS.items():
        (TARGET / 'data' / mount).mkdir(mode=0o700)
        private(TARGET / 'etc' / (kind + '.env'), '\n'.join(k + '=' + v for k, v in target_env(items[kind], kind).items()) + '\n')
    private(BACKUP / 'source-inspect.private.json', items)
    for name in CONFIG_PATHS:
        private(BACKUP / name.replace('/', '--'), (SOURCE / name).read_bytes())
    replacements = target_env(items['app'], 'app')
    lines = (SOURCE / ENV_PATH).read_text().splitlines(keepends=True)
    original = ''.join(key + '=' + replacements[key] + '\n' if key in ['DATABASE_URL', 'REDIS_URL'] else line
                       for line in lines for key in [line.partition('=')[0]])
    private(TARGET / ENV_PATH, original)
    private(COMPOSE, compose(items))
    private(TARGET / VERSION_PATH, (SOURCE / VERSION_PATH).read_bytes())
    run(['docker', 'compose', '-f', str(COMPOSE), 'config', '--quiet'])
    for image in IMAGES.values():
        run(['docker', 'image', 'inspect', image])
    state({'schema': 'jadera-directory-migration/1', 'sourceFingerprint': expected, 'phase': 'prepared', 'office': office,
           'images': IMAGES, 'targetStarted': False, 'recovery': {k: 'jadera-recovery-' + k + '-' + expected[:12] for k in KINDS}})
    return {'phase': 'prepared', 'target': str(TARGET), 'writerChanged': False}


def apply(expected):
    value = state()
    require(value['sourceFingerprint'] == expected and value['phase'] == 'prepared', 'MIGRATION_PHASE_INVALID')
    _, fingerprint, office = source_plan()
    require(fingerprint == expected and office == value['office'], 'SOURCE_FINGERPRINT_CHANGED')
    no_other_writers(set(OLD.values()))
    value['tasksBefore'] = json.loads(run(['docker', 'exec', '--user', '0', OLD['app'], 'node', '-e', TASK_INSPECTOR]))
    require(value['tasksBefore']['inFlight'] == 0 and value['tasksBefore']['files'] > 0, 'ACTIVE_TASKS_REQUIRE_DRAIN')
    value['phase'] = 'quiescing'
    state(value)
    run(['docker', 'stop', '--time', '120', OLD['app']], timeout=135)
    # Recheck after the writer has stopped, closing the pre-stop task race.
    stopped_tasks = json.loads(run(['docker', 'run', '--rm', '--network', 'none', '--read-only', '--user', '0',
                                   '--env-file', str(TARGET / 'etc/app.env'), '--mount',
                                   'type=bind,source=' + str(SOURCE / 'data/workbench') + ',target=/data/workbench,readonly',
                                   '--entrypoint', 'node', IMAGES['app'], '-e', TASK_INSPECTOR]))
    require(stopped_tasks == value['tasksBefore'], 'TASK_CHANGED_DURING_DRAIN')
    # No writers may remain except the two storage engines.
    no_other_writers({OLD['db'], OLD['redis']})
    value['database'] = pg_facts(OLD['db'])
    require(value['database']['tables'] == 11, 'DATABASE_SHAPE_CHANGED')
    private(BACKUP / 'database.dump', run(['docker', 'exec', OLD['db'], 'pg_dump', '-Fc', '-U', 'postgres', DB], binary=True))
    private(BACKUP / 'roles.private.sql', run(['docker', 'exec', OLD['db'], 'pg_dumpall', '-U', 'postgres', '--globals-only']))
    value['restoredDatabase'] = restore_check()
    require(value['database'] == value['restoredDatabase'], 'DATABASE_RESTORE_MISMATCH')
    run(['docker', 'exec', OLD['redis'], 'redis-cli', 'SAVE'])
    for kind in ['redis', 'db']:
        run(['docker', 'stop', '--time', '120', OLD[kind]], timeout=135)
        require(not inspect(OLD[kind])['State']['Running'], 'SOURCE_STILL_RUNNING')
    no_other_writers(set())
    value['phase'] = 'source_stopped'
    state(value)
    run(['tar', '--acls', '--xattrs', '--numeric-owner', '-cpf', str(BACKUP / 'data.tar'), '-C', str(SOURCE), 'data'], timeout=180)
    value['copies'] = sync_data()
    value['phase'] = 'copied'
    state(value)
    # Retire the original manual deploy entry only after its exact backup exists.
    private(SOURCE / DEPLOY_SCRIPT, '#!/usr/bin/env bash\necho "Jadera moved to /srv/md0/jadera; legacy deployment is retired." >&2\nexit 1\n')
    for kind in KINDS:
        run(['docker', 'update', '--restart=no', OLD[kind]])
        run(['docker', 'rename', OLD[kind], value['recovery'][kind]])
    value['phase'] = 'starting'
    value['targetStarted'] = True
    state(value)
    private(TARGET / 'deploy' / MARKER, 'Jadera directory isolated; old runtime retained pending reviewed cloud cutover.\n')
    for kind in ['db', 'redis', 'app']:
        run(['docker', 'compose', '-f', str(COMPOSE), 'up', '-d', '--no-deps', '--pull', 'never', kind], timeout=120)
        wait_ready(kind, NEW[kind])
    value['activeDatabase'] = pg_facts(NEW['db'])
    require(value['activeDatabase'] == value['database'], 'ACTIVE_DATABASE_CHANGED')
    value['phase'] = 'complete'
    state(value)
    return verify(expected)


def verify(expected):
    value = state()
    require(value['sourceFingerprint'] == expected and value['phase'] == 'complete', 'MIGRATION_PHASE_INVALID')
    no_other_writers(set(NEW.values()))
    original = json.loads((BACKUP / 'source-inspect.private.json').read_text())
    for kind in KINDS:
        item = inspect(NEW[kind])
        require(item['State']['Running'] and item['Image'] == IMAGES[kind], 'TARGET_RUNTIME_CHANGED')
        require(env(item) == target_env(original[kind], kind), 'ENVIRONMENT_CHANGED')
        require(list(item['NetworkSettings']['Networks']) == ['jadera-net'], 'TARGET_NETWORK_CHANGED')
        require(item['HostConfig']['PortBindings'] == original[kind]['HostConfig']['PortBindings'], 'TARGET_PORT_CHANGED')
        mount, destination = MOUNTS[kind]
        require(len(item['Mounts']) == 1 and item['Mounts'][0]['Source'] == str(TARGET / 'data' / mount) and item['Mounts'][0]['Destination'] == destination, 'TARGET_MOUNT_CHANGED')
        old = inspect(value['recovery'][kind])
        require(not old['State']['Running'] and old['HostConfig']['RestartPolicy']['Name'] == 'no', 'RECOVERY_WRITER_ACTIVE')
    require(office_fingerprint() == value['office'], 'OFFICE_CHANGED')
    wait_ready('app', NEW['app'])
    tasks = json.loads(run(['docker', 'exec', '--user', '0', NEW['app'], 'node', '-e', TASK_INSPECTOR]))
    require(tasks == value['tasksBefore'], 'TASK_CHECKPOINT_CHANGED')
    return {'target': str(TARGET), 'phase': 'complete', 'singleWriter': True, 'imagesPreserved': True,
            'environmentPreserved': True, 'databaseRestoreVerified': value['restoredDatabase'], 'filesVerified': value['copies'],
            'sharedOfficeUnchanged': True, 'tasksPreserved': tasks, 'independentCloudCutover': False}


def rollback(expected):
    value = state()
    require(value['sourceFingerprint'] == expected and value['phase'] != 'rolled_back', 'MIGRATION_PHASE_INVALID')
    present = set(container_names())
    for kind in ['app', 'redis', 'db']:
        if NEW[kind] in present:
            run(['docker', 'stop', '--time', '120', NEW[kind]], timeout=135)
            run(['docker', 'update', '--restart=no', NEW[kind]])
    if value['targetStarted']:
        no_other_writers(set())
        value['rollbackDelta'] = sync_data(reverse=True)
        state(value)
    for kind in KINDS:
        if NEW[kind] in present:
            run(['docker', 'rename', NEW[kind], 'jadera-failed-' + kind + '-' + expected[:12]])
        if value['recovery'][kind] in present:
            run(['docker', 'rename', value['recovery'][kind], OLD[kind]])
        run(['docker', 'update', '--restart=unless-stopped', OLD[kind]])
    # Restore exact original deployment script only after preserving new writes.
    private(SOURCE / DEPLOY_SCRIPT, (BACKUP / 'deploy--deploy.sh').read_bytes())
    for kind in ['db', 'redis', 'app']:
        run(['docker', 'start', OLD[kind]])
        wait_ready(kind, OLD[kind])
    marker = TARGET / 'deploy' / MARKER
    if marker.exists():
        marker.rename(marker.with_suffix('.rolled-back'))
    require(office_fingerprint() == value['office'], 'OFFICE_CHANGED')
    value['phase'] = 'rolled_back'
    state(value)
    return {'phase': 'rolled_back', 'deltaPreserved': bool(value.get('rollbackDelta')), 'officeUnchanged': True}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['inspect', 'prepare', 'apply', 'verify', 'rollback'])
    parser.add_argument('--expected', default='')
    args = parser.parse_args()
    if args.action == 'inspect':
        _, fingerprint, _ = source_plan()
        result = {'readOnly': True, 'sourceFingerprint': fingerprint, 'source': str(SOURCE), 'target': str(TARGET)}
    else:
        require(os.geteuid() == 0, 'ROOT_REQUIRED')
        require(len(args.expected) == 64 and all(c in '0123456789abcdef' for c in args.expected), 'PLAN_REQUIRED')
        require(os.environ.get('JADERA_MIGRATION_APPROVED_PLAN') == args.expected, 'PRODUCTION_REVIEW_REQUIRED')
        require(os.environ.get('JADERA_MIGRATION_APPROVED_SCRIPT') == hashlib.sha256(Path(__file__).read_bytes()).hexdigest(), 'APPROVED_SCRIPT_MISMATCH')
        boundary()
        lock_root = Path('/run/jadera-directory-maintenance')
        lock_root.mkdir(mode=0o700, exist_ok=True)
        require(not lock_root.is_symlink() and lock_root.stat().st_uid == 0 and stat.S_IMODE(lock_root.stat().st_mode) == 0o700, 'LOCK_BOUNDARY')
        fd = os.open(lock_root / 'operation.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, 'w') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            result = globals()[args.action](args.expected)
    print(json.dumps({'ok': True, **result}))


if __name__ == '__main__':
    try:
        main()
    except (MigrationError, OSError, subprocess.TimeoutExpired, ValueError, KeyError) as error:
        # No raw exception, subprocess stderr, environment or customer rows.
        code = str(error) if isinstance(error, MigrationError) else 'DIRECTORY_MIGRATION_STOPPED'
        print(json.dumps({'ok': False, 'code': code, 'next': 'Inspect private phase; use reviewed rollback before retry.'}))
        raise SystemExit(2)
