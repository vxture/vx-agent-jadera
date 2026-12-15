"""Expose the exact Jadera candidate under the existing ingress, with zero writers."""
import fcntl
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import sys
import time


def load(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


runtime = load('candidate_runtime', 'stage-candidate-runtime.py')
source = load('final_source', 'prove-final-source.py')
base = runtime.base
require = runtime.require
ROOT = runtime.ROOT
SOURCE_APP = 'jadera-app'
APP = 'jadera-readonly-app'
PUBLIC = 'https://jadera.ruyin.work'
PORTS = {'4070/tcp': [{'HostIp': '', 'HostPort': '4070'}]}


def env_values(container):
    return dict(line.split('=', 1) for line in container['Config']['Env'] if '=' in line)


def readonly_values(cloud):
    return {**cloud, **dict.fromkeys(runtime.WORKERS, 'false'), 'JADERA_CLOUD_RELEASE_MODE': 'read-only'}


def inspect_source(original):
    app = base.inspect('container', SOURCE_APP)
    require(app['Id'] == original['source']['ids']['app'] and app['Image'] == original['source']['images']['app'], 'ROUTE_SOURCE_CHANGED')
    require(app['HostConfig']['PortBindings'] == PORTS, 'ROUTE_SOURCE_PORT_CHANGED')
    return app


def inspect_app(app, plan, cloud, references):
    env = env_values(app)
    host, config = app['HostConfig'], app['Config']
    reference = next((item for item in references if item == config['Image']), None)
    require(reference and app['Image'] == runtime.verified_image(reference, plan['revision']), 'ROUTE_IMAGE_CHANGED')
    require((config.get('Labels') or {}).get('vxture.jadera.route-plan') == plan['planHash'], 'ROUTE_INTENT_CHANGED')
    require(env.get('GIT_SHA') == plan['revision'] and all(env.get(k) == v for k, v in readonly_values(cloud).items()), 'ROUTE_ENVIRONMENT_CHANGED')
    require(host['PortBindings'] == PORTS and host['NetworkMode'] == base.NETWORK and not app['Mounts'], 'ROUTE_ISOLATION_CHANGED')
    require(host['ReadonlyRootfs'] and config['User'] == 'nextjs' and 'ALL' in (host['CapDrop'] or []) and 'no-new-privileges:true' in (host['SecurityOpt'] or []), 'ROUTE_SANDBOX_CHANGED')


def route_plan(image, revision, receipt_sha, archive_sha, staged_sha):
    image, revision, receipt_sha = runtime.arguments(image, revision, receipt_sha)
    require(all(re.fullmatch(r'[a-f0-9]{64}', value) for value in [archive_sha, staged_sha]), 'ROUTE_FIXED_ARGUMENTS_REQUIRED')
    require(ROOT.resolve() == ROOT and ROOT.is_dir() and not ROOT.stat().st_mode & 0o077, 'ROUTE_ROOT_NOT_PRIVATE')
    staged_bytes = runtime.private(ROOT / 'runtime/receipt.json')
    require(hashlib.sha256(staged_bytes).hexdigest() == staged_sha, 'ROUTE_STAGING_RECEIPT_CHANGED')
    staged = json.loads(staged_bytes)
    require(staged.get('schema') == 'jadera-candidate-runtime-receipt/1' and staged.get('runtimeReady') is True and staged.get('publicRouteChanged') is False and staged.get('automaticDispatch') is False and staged.get('importReceiptSha256') == receipt_sha, 'ROUTE_STAGING_UNCONFIRMED')
    pin, original, imported, cloud = runtime.input_plan(image, revision, receipt_sha)
    require(cloud.get('JADERA_CLOUD_ORIGIN') == PUBLIC, 'ROUTE_ORIGIN_CHANGED')
    staged_plan = json.loads(runtime.private(ROOT / 'runtime/plan.json'))
    previous_ref = next((ref for ref in runtime.image_references(staged['image']) if ref == staged.get('mirrorImage', staged['image'])), None)
    previous = base.inspect('container', runtime.NAME)
    require(staged_plan['planHash'] == staged['planHash'] and previous['State']['Running'] and previous_ref, 'ROUTE_STAGING_UNCONFIRMED')
    runtime.inspect_runtime(previous, staged_plan, cloud, previous_ref, runtime.verified_image(previous_ref, staged['revision']))
    plan = {**pin, 'schema': 'jadera-readonly-route-plan/1', 'importArchiveSha256': archive_sha,
            'stagedReceiptSha256': staged_sha, 'readOnlyConfigurationHash': base.fingerprint(readonly_values(cloud)), 'origin': PUBLIC}
    plan.pop('planHash')
    return {**plan, 'planHash': base.fingerprint(plan)}, original, imported, cloud


def fetch_json(endpoint):
    return json.loads(base.run(['curl', '--fail', '--silent', '--show-error', '--max-time', '8', endpoint]))


def verify_public(plan, app=APP):
    for _ in range(12):
        try:
            local = fetch_json('http://127.0.0.1:4070/api/ready')
            public = fetch_json(PUBLIC + '/api/ready')
            if all(v.get('product') == 'jadera' and v.get('revision') == plan['revision'] and v.get('status') == 'ready' and v.get('releaseMode') == 'read-only' for v in [local, public]):
                break
        except Exception:
            pass
        time.sleep(2)
    else:
        raise ValueError('ROUTE_PUBLIC_READINESS_UNCONFIRMED')
    checks = """
    (async()=>{const local='http://127.0.0.1:4070';
    const login=await fetch(local+'/auth/login',{redirect:'manual',signal:AbortSignal.timeout(4000)});
    const authorize=new URL(login.headers.get('location'));
    if(login.status!==307||authorize.searchParams.get('client_id')!=='jadera'||authorize.searchParams.get('redirect_uri')!=='https://jadera.ruyin.work/auth/callback')throw Error('login');
    for(const p of ['/api/jadera/projects','/api/webhooks/vxture']){
      const r=await fetch(local+p,{method:'POST',signal:AbortSignal.timeout(4000)});
      const b=await r.json();
      if(r.status!==503||(b.error?.code??b.reason)!=='BUSINESS_READ_ONLY')throw Error('write-mode');
    }})().catch(()=>process.exit(1));
    """
    base.run(['docker', 'exec', app, 'node', '-e', checks])


def create_readonly_app(app, plan, cloud, references):
    reference, _ = runtime.acquire_image(references, plan['revision'])
    args = ['docker', 'create', '--pull=never', '--name', app, '--network', base.NETWORK, '--restart', 'no',
            '--publish', '4070:4070', '--security-opt', 'no-new-privileges:true',
            '--label', 'vxture.jadera.route-plan=' + plan['planHash'], '--env-file', str(ROOT / 'etc/cloud.env'),
            '--read-only', '--tmpfs', '/tmp:rw,size=64m,mode=1777', '--cap-drop', 'ALL',
            '--pids-limit', '128', '--memory', '768m', '--cpus', '1.0', '--env', 'JADERA_CLOUD_RELEASE_MODE=read-only']
    for key in runtime.WORKERS:
        args += ['--env', key + '=false']
    base.run(args + [reference])
    current = base.inspect('container', app)
    inspect_app(current, plan, cloud, references)
    return current


def rollback(original, plan, cloud, references):
    # Revert to the pre-cutover route only while the new app is bound to read-only.
    candidate = base.inspect('container', APP, True)
    if candidate:
        inspect_app(candidate, plan, cloud, references)
        base.run(['docker', 'update', '--restart=no', APP])
        if candidate['State']['Running']:
            base.run(['docker', 'stop', '--time', '15', APP])
        require(not base.inspect('container', APP)['State']['Running'], 'ROUTE_ROLLBACK_UNCONFIRMED')
    old = inspect_source(original)
    base.run(['docker', 'update', '--restart=unless-stopped', SOURCE_APP])
    if not old['State']['Running']:
        base.run(['docker', 'start', SOURCE_APP])
    require(inspect_source(original)['State']['Running'], 'ROUTE_ROLLBACK_UNCONFIRMED')


def apply_route(plan, original, imported, cloud):
    directory = ROOT / 'public-readonly'
    require(not directory.is_symlink(), 'ROUTE_ROOT_NOT_PRIVATE')
    directory.mkdir(mode=0o700, exist_ok=True)
    require(not directory.stat().st_mode & 0o077, 'ROUTE_ROOT_NOT_PRIVATE')
    current = base.inspect('container', APP, True)
    if current:
        require((directory / 'plan.json').is_file(), 'ROUTE_INTENT_CHANGED')
    runtime.same_file(directory / 'plan.json', plan)
    references = runtime.image_references(plan['image'])
    old = inspect_source(original)
    if old['State']['Running']:
        runtime.source_target(original, imported)
        source.prove(plan['importReceiptSha256'], plan['importArchiveSha256'], preview=True)
    else:
        require(current is not None, 'ROUTE_RECOVERY_UNCONFIRMED')
        runtime.source_target(original, imported, fenced=True)
    if current:
        inspect_app(current, plan, cloud, references)
        require(not current['State']['Running'] or not old['State']['Running'], 'ROUTE_WRITER_STATE_UNCONFIRMED')
    else:
        current = create_readonly_app(APP, plan, cloud, references)
    published_receipt = directory / 'receipt.json'
    if published_receipt.exists() or published_receipt.is_symlink():
        # A replay after success must never roll back an established route.
        original_receipt = json.loads(runtime.private(published_receipt))
        require(original_receipt.get('planHash') == plan['planHash'] and not old['State']['Running'] and current['State']['Running'], 'ROUTE_RECEIPT_CHANGED')
        verify_public(plan)
        return original_receipt
    try:
        if old['State']['Running']:
            base.run(['docker', 'update', '--restart=no', SOURCE_APP])
            base.run(['docker', 'stop', '--time', '45', SOURCE_APP])
        proof = source.prove(plan['importReceiptSha256'], plan['importArchiveSha256'], preview=False)
        if not current['State']['Running']:
            base.run(['docker', 'start', APP])
        base.run(['docker', 'update', '--restart=unless-stopped', APP])
        inspect_app(base.inspect('container', APP), plan, cloud, references)
        verify_public(plan)
        runtime.source_target(original, imported, fenced=True)
        result = {'schema': 'jadera-readonly-route-receipt/1', 'planHash': plan['planHash'], 'revision': plan['revision'],
                  'image': plan['image'], 'origin': PUBLIC, 'sourceProof': proof, 'routeReady': True,
                  'publicRouteChanged': True, 'currentWriterCount': 0, 'normalUserVerified': False, 'automaticDispatch': False}
        runtime.same_file(published_receipt, result)
        return result
    except Exception:
        require(not published_receipt.exists(), 'ROUTE_RECEIPT_WRITE_UNCONFIRMED')
        rollback(original, plan, cloud, references)
        raise


def main():
    require(len(sys.argv) == 7 and sys.argv[1] in ('--preview', '--apply'), 'ROUTE_FIXED_ARGUMENTS_REQUIRED')
    plan, original, imported, cloud = route_plan(*sys.argv[2:])
    if sys.argv[1] == '--preview':
        inspect_source(original)
        runtime.source_target(original, imported)
        proof = source.prove(plan['importReceiptSha256'], plan['importArchiveSha256'], preview=True)
        return {'plan': plan, 'sourceProof': proof, 'publicRouteChanged': False}
    lock = ROOT / 'prepare.lock'
    require(not lock.is_symlink(), 'ROUTE_LOCK_INVALID')
    with lock.open('a') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return apply_route(plan, original, imported, cloud)


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'(?:ROUTE|RUNTIME|CANDIDATE)_[A-Z_]+', str(error)) else 'ROUTE_OPERATION_UNCONFIRMED'
        print(json.dumps({'routeReady': False, 'code': code}))
        sys.exit(1)
