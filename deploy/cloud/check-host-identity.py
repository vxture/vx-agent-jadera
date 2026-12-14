"""Read-only pinned identity proof. Private values never enter the receipt."""
import argparse
import datetime
import hashlib
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit

PRODUCT = '0b08ade1-a81b-4a82-b70f-99ca90df077f'
RETIRED = re.compile(r'bidproposal|vx-agent-bid|vxture-ruyin|/srv/md0/ruyin', re.I)
LEGACY_KEYS = {'OIDC_CLIENT_ID', 'OIDC_CLIENT_SECRET', 'OIDC_ISSUER', 'DATABASE_URL', 'BID_RUNTIME'}
TARGETS = {
    'active': {'prefix': 'jadera-', 'root': '/srv/md0/jadera', 'network': 'jadera-net',
               'files': ['etc/.env', 'etc/app.env', 'etc/db.env', 'etc/redis.env']},
    'candidate': {'prefix': 'jadera-candidate-', 'root': '/srv/md0/jadera/candidate', 'network': 'jadera-candidate-net',
                  'files': ['etc/cloud.env', 'etc/db.env']},
}


def call(args):
    result = subprocess.run(args, capture_output=True, text=True, timeout=30)
    if result.returncode:
        raise ValueError('PROBE_UNAVAILABLE')
    return result.stdout


def environment(text):
    result = {}
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith('#'):
            continue
        key, separator, value = line.partition('=')
        key = key.strip()
        if not separator or not re.fullmatch(r'[A-Z_][A-Z0-9_]*', key) or key in result:
            raise ValueError('ENVIRONMENT_INVALID')
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ('"', "'"):
            value = value[1:-1]
        result[key] = value
    return result


def inspect_file(file):
    if file.is_symlink() or not file.is_file() or file.stat().st_mode & 0o077 or file.stat().st_size > 65536:
        raise ValueError('PRIVATE_FILE_INVALID')
    return environment(file.read_text())


def observe_containers(profile, unavailable):
    snapshots = {}
    for kind in ['app', 'db', 'redis']:
        name = profile['prefix'] + kind
        try:
            snapshots[kind] = json.loads(call(['docker', 'container', 'inspect', name]))[0]
        except Exception:
            unavailable.append('CONTAINER_UNAVAILABLE_' + kind.upper())
    return snapshots


def observe_files(profile, unavailable):
    files = {}
    for relative in profile['files']:
        file = Path(profile['root']) / relative
        required = relative == profile['files'][0]
        if not required and not file.exists() and not file.is_symlink():
            continue
        try:
            files[relative] = inspect_file(file)
        except Exception:
            unavailable.append('CONTROLLED_FILE_UNCONFIRMED')
    return files


def retired_environment(values):
    return any(RETIRED.search(k) or RETIRED.search(v) or k in LEGACY_KEYS for k, v in values.items())


def observe_running(unavailable):
    running = []
    try:
        for line in call(['docker', 'ps', '--format', '{{json .}}']).splitlines():
            row = json.loads(line)
            if not re.fullmatch(r'(?:jadera-[a-z0-9_.-]+|bidproposal[a-z0-9_.-]*)', row['Names']):
                continue
            # docker ps may display only an image ID after tags move. Inspect
            # the actual running config instead of trusting that display name.
            config = json.loads(call(['docker', 'container', 'inspect', row['Names']]))[0]['Config']
            values = environment('\n'.join(config['Env']))
            if RETIRED.search(row['Names'] + ' ' + config['Image']) or retired_environment(values):
                running.append(row['Names'])
    except Exception:
        unavailable.append('RUNNING_INVENTORY_UNCONFIRMED')
    return running


def observe_database(profile, unavailable):
    query = """SELECT json_build_object('database',current_database(),
      'oldRoles',(SELECT count(*) FROM pg_roles WHERE rolname ~ '^bidproposal'),
      'serviceRole',(SELECT count(*) FROM pg_roles WHERE rolname='jadera_svc' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls),
      'ownerRole',(SELECT count(*) FROM pg_roles WHERE rolname='jadera_domain_owner' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls))"""
    database = None
    try:
        database = json.loads(call(['docker', 'exec', profile['prefix'] + 'db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-At', '-c', query]))
    except Exception:
        unavailable.append('DATABASE_IDENTITY_UNCONFIRMED')
    return database


def observe_runtime(profile, snapshots, unavailable):
    health, ready, closure = None, None, None
    if 'app' in snapshots:
        # Only aggregate dependency/identity facts leave the container.
        script = """const fs=require('node:fs'),path=require('node:path');let independent=true;
        function walk(p){for(const e of fs.readdirSync(p,{withFileTypes:true})){const n=path.join(p,e.name);
        if(/(?:better-sqlite3|@vxture[+/]ruyin|@bidproposal[+/]|\\.env(?:\\.|$)|\\.npmrc$)/i.test(n))independent=false;
        if(e.isDirectory())walk(n);}}walk('/app');
        if(fs.existsSync('/app/portals/app')||fs.existsSync('/app/portals/desktop'))independent=false;
        (async()=>{const h=await fetch('http://127.0.0.1:4070/api/health',{signal:AbortSignal.timeout(5000)}),r=await fetch('http://127.0.0.1:4070/api/ready',{signal:AbortSignal.timeout(10000)});
        const health=await h.json(),ready=await r.json();console.log(JSON.stringify({independent,health:{product:health.product,runtime:health.runtime,revision:health.revision},ready:{status:ready.status,revision:ready.revision,http:r.status}}));})().catch(()=>process.exit(1));"""
        try:
            result = json.loads(call(['docker', 'exec', profile['prefix'] + 'app', 'node', '-e', script]))
            health, ready, closure = result['health'], result['ready'], result['independent']
        except Exception:
            unavailable.append('RUNTIME_PROBE_UNCONFIRMED')
    return health, ready, closure


def observe(target):
    profile, unavailable = TARGETS[target], []
    snapshots = observe_containers(profile, unavailable)
    files = observe_files(profile, unavailable)
    running = observe_running(unavailable)
    database = observe_database(profile, unavailable)
    health, ready, closure = observe_runtime(profile, snapshots, unavailable)
    return {'containers': snapshots, 'files': files, 'runningRetired': running, 'database': database,
            'health': health, 'ready': ready, 'closure': closure, 'unavailable': unavailable}


def require(failures):
    def need(ok, code):
        if not ok:
            failures.append(code)
    return need


def assess_app(container, snapshot, target, revision, values, mounts, need):
    profile = TARGETS[target]
    config, host = container['Config'], container['HostConfig']
    need(bool(re.fullmatch(r'ghcr\.io/vxture/jadera-app(?::[a-zA-Z0-9_.-]+|@sha256:[a-f0-9]{64})', config['Image'])), 'PRODUCT_IMAGE_MISMATCH')
    need(values.get('GIT_SHA') == revision, 'RUNTIME_REVISION_MISMATCH')
    security = [config.get('User') == 'nextjs', host.get('ReadonlyRootfs') is True,
                'ALL' in (host.get('CapDrop') or []), 'no-new-privileges:true' in (host.get('SecurityOpt') or [])]
    need(all(security), 'APP_SECURITY_MISMATCH')
    need(not mounts, 'APP_HOST_DATA_MOUNT')
    expected = {'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': PRODUCT,
                'JADERA_CLOUD_ORIGIN': 'https://jadera.ruyin.work'}
    need(all(values.get(key) == value for key, value in expected.items()), 'PRODUCT_ENVIRONMENT_MISMATCH')
    url = urlsplit(values.get('JADERA_CLOUD_DATABASE_URL', ''))
    database = [url.scheme in ['postgres', 'postgresql'], url.username == 'jadera_svc',
                url.hostname == profile['prefix'] + 'db', url.port == 5432, url.path == '/vxturebiz_jadera_prod',
                not url.query, not url.fragment, bool(url.password)]
    need(all(database), 'DATABASE_CONNECTION_MISMATCH')
    need(values.get('JADERA_CLOUD_REDIS_URL') == 'redis://' + profile['prefix'] + 'redis:6379', 'REDIS_CONNECTION_MISMATCH')
    for entries in snapshot['files'].values():
        need(all(values.get(k) == v for k, v in entries.items() if k.startswith('JADERA_CLOUD_')), 'CONTROLLED_ENVIRONMENT_DRIFT')
    if target == 'candidate':
        need(not host.get('PortBindings'), 'CANDIDATE_PUBLIC_PORT')


def assess_containers(snapshot, target, revision, need):
    profile = TARGETS[target]
    records = []
    for kind, container in snapshot['containers'].items():
        config, host = container['Config'], container['HostConfig']
        need(container['State']['Running'], 'CONTAINER_NOT_RUNNING')
        need(list(container['NetworkSettings']['Networks']) == [profile['network']], 'NETWORK_MISMATCH')
        need(not RETIRED.search(config['Image']), 'RETIRED_RUNNING_IMAGE')
        values = environment('\n'.join(config['Env']))
        need(not retired_environment(values), 'RETIRED_CONTAINER_ENVIRONMENT')
        mounts = [m for m in container.get('Mounts', []) if m['Type'] == 'bind']
        need(not any(RETIRED.search(m['Source']) for m in mounts), 'RETIRED_ACTIVE_MOUNT')
        if kind == 'app':
            assess_app(container, snapshot, target, revision, values, mounts, need)
        else:
            need(len(mounts) == 1 and mounts[0]['Source'] == profile['root'] + '/data/' + kind, 'DATA_MOUNT_MISMATCH')
            need(not host.get('PortBindings'), 'DATABASE_PUBLIC_PORT')
        records.append({'container': profile['prefix'] + kind, 'imageId': container['Image'],
                        'configurationHash': hashlib.sha256(json.dumps(values, sort_keys=True).encode()).hexdigest()})
    return records


def assess(snapshot, target, revision):
    profile = TARGETS[target]
    failures = list(snapshot['unavailable'])
    need = require(failures)
    records = assess_containers(snapshot, target, revision, need)
    need(set(snapshot['containers']) == {'app', 'db', 'redis'}, 'TARGET_INCOMPLETE')
    need(profile['files'][0] in snapshot['files'], 'PRIMARY_ENVIRONMENT_MISSING')
    for values in snapshot['files'].values():
        need(not retired_environment(values), 'RETIRED_CONTROLLED_ENVIRONMENT')
    db = snapshot['database'] or {}
    need(db.get('database') == 'vxturebiz_jadera_prod' and db.get('oldRoles') == 0 and db.get('serviceRole') == 1 and db.get('ownerRole') == 1, 'DATABASE_IDENTITY_INCOMPLETE')
    health, ready = snapshot['health'] or {}, snapshot['ready'] or {}
    need(health.get('product') == 'jadera' and health.get('runtime') == 'independent-cloud' and health.get('revision') == revision, 'HEALTH_IDENTITY_MISMATCH')
    need(ready.get('status') == 'ready' and ready.get('http') == 200 and ready.get('revision') == revision, 'READINESS_UNCONFIRMED')
    need(snapshot['closure'] is True, 'LEGACY_RUNTIME_CLOSURE')
    if target == 'active':
        need(not snapshot['runningRetired'], 'RETIRED_PRODUCT_STILL_RUNNING')
    result = {'schema': 'jadera-host-identity/2', 'target': target, 'revision': revision,
              'ready': not failures, 'activeRuntimeIdentityVerified': target == 'active' and not failures,
              'productionCutoverVerified': False, 'normalUserVerified': False,
              'sourceRetiredStillRunning': bool(snapshot['runningRetired']), 'failures': sorted(set(failures)),
              'containers': records, 'readOnly': True}
    result['receiptHash'] = hashlib.sha256(json.dumps(result, sort_keys=True).encode()).hexdigest()
    return result


if __name__ == '__main__':
    try:
        parser = argparse.ArgumentParser()
        parser.add_argument('--target', choices=TARGETS, default='active')
        parser.add_argument('--revision', required=True)
        args = parser.parse_args()
        if not re.fullmatch(r'[a-f0-9]{40}', args.revision):
            raise ValueError('REVISION_REQUIRED')
        result = assess(observe(args.target), args.target, args.revision)
        result['observedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
        print(json.dumps(result))
        raise SystemExit(0 if result['ready'] else 2)
    except Exception:
        print(json.dumps({'ready': False, 'code': 'HOST_INSPECTION_UNAVAILABLE', 'readOnly': True}))
        raise SystemExit(1)
