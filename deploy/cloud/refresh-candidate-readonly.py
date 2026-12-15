"""Replace the public read-only Jadera app, retaining a read-only rollback."""
import fcntl
import hashlib
import json
from pathlib import Path
import re
import sys

import importlib.util

spec = importlib.util.spec_from_file_location('public_readonly_route', Path(__file__).with_name('route-candidate-readonly.py'))
route = importlib.util.module_from_spec(spec)
spec.loader.exec_module(route)
runtime, base, require = route.runtime, route.base, route.require
ROOT = route.ROOT
APP = 'jadera-readonly-repair-app'


def pinned_route(image, revision, import_sha, archive_sha, staged_sha, current_sha):
    require(re.fullmatch(r'[a-f0-9]{64}', current_sha), 'ROUTE_FIXED_ARGUMENTS_REQUIRED')
    plan, original, imported, cloud = route.route_plan(image, revision, import_sha, archive_sha, staged_sha)
    directory = ROOT / 'public-readonly'
    current_bytes = runtime.private(directory / 'receipt.json')
    require(hashlib.sha256(current_bytes).hexdigest() == current_sha, 'ROUTE_PRIOR_RECEIPT_CHANGED')
    current = json.loads(current_bytes)
    previous = json.loads(runtime.private(directory / 'plan.json'))
    require(current.get('schema') == 'jadera-readonly-route-receipt/1' and current.get('routeReady') is True
            and current.get('publicRouteChanged') is True and current.get('currentWriterCount') == 0
            and current.get('automaticDispatch') is False, 'ROUTE_PRIOR_NOT_READONLY')
    require(all(previous.get(key) == current.get(key) for key in ['revision', 'image', 'planHash', 'origin'])
            and previous['revision'] != plan['revision']
            and previous.get('readOnlyConfigurationHash') == plan['readOnlyConfigurationHash'], 'ROUTE_PRIOR_PLAN_CHANGED')
    proof = current.get('sourceProof') or {}
    require(proof.get('finalFencedSnapshot') is True and proof.get('sourceMatchesImportedSnapshot') is True
            and proof.get('importReceiptSha256') == import_sha and proof.get('archiveSha256') == archive_sha
            and proof.get('sourceFingerprint') == plan['sourceFingerprint'], 'ROUTE_PRIOR_PROOF_CHANGED')
    plan = {**plan, 'schema': 'jadera-readonly-refresh-plan/1', 'previousReceiptSha256': current_sha}
    plan.pop('planHash')
    plan['planHash'] = base.fingerprint(plan)
    return plan, previous, original, imported, cloud


def rollback(previous):
    base.run(['docker', 'update', '--restart=no', APP])
    if base.inspect('container', APP)['State']['Running']:
        base.run(['docker', 'stop', '--time', '15', APP])
    require(not base.inspect('container', APP)['State']['Running'], 'ROUTE_REFRESH_ROLLBACK_UNCONFIRMED')
    if not base.inspect('container', route.APP)['State']['Running']:
        base.run(['docker', 'start', route.APP])
    base.run(['docker', 'update', '--restart=unless-stopped', route.APP])
    route.verify_public(previous)


def switch_readonly_app(plan, cloud, references, previous_running, candidate_running):
    base.run(['docker', 'update', '--restart=no', route.APP])
    if previous_running:
        base.run(['docker', 'stop', '--time', '15', route.APP])
    require(not base.inspect('container', route.APP)['State']['Running'], 'ROUTE_PORT_OWNER_CHANGED')
    if not candidate_running:
        base.run(['docker', 'start', APP])
    base.run(['docker', 'update', '--restart=unless-stopped', APP])
    route.inspect_app(base.inspect('container', APP), plan, cloud, references)
    route.verify_public(plan, APP)


def apply_refresh(plan, previous, original, imported, cloud):
    runtime.source_target(original, imported, fenced=True)
    previous_app = base.inspect('container', route.APP)
    route.inspect_app(previous_app, previous, cloud, runtime.image_references(previous['image']))

    directory = ROOT / 'public-readonly' / 'refresh'
    require(not directory.is_symlink(), 'ROUTE_ROOT_NOT_PRIVATE')
    directory.mkdir(mode=0o700, exist_ok=True)
    require(not directory.stat().st_mode & 0o077, 'ROUTE_ROOT_NOT_PRIVATE')
    intent, receipt = directory / 'plan.json', directory / 'receipt.json'
    candidate = base.inspect('container', APP, True)
    if candidate or not previous_app['State']['Running']:
        require(intent.is_file(), 'ROUTE_INTENT_CHANGED')
    runtime.same_file(intent, plan)
    references = runtime.image_references(plan['image'])
    if candidate:
        route.inspect_app(candidate, plan, cloud, references)
        require(not (candidate['State']['Running'] and previous_app['State']['Running']), 'ROUTE_PORT_OWNER_CHANGED')
    if receipt.exists() or receipt.is_symlink():
        result = json.loads(runtime.private(receipt))
        require(result.get('planHash') == plan['planHash'] and candidate and candidate['State']['Running']
                and not previous_app['State']['Running'], 'ROUTE_RECEIPT_CHANGED')
        route.verify_public(plan, APP)
        return result

    proof = route.source.prove(plan['importReceiptSha256'], plan['importArchiveSha256'], preview=False)
    if previous_app['State']['Running']:
        route.verify_public(previous)
    if not candidate:
        require(previous_app['State']['Running'], 'ROUTE_RECOVERY_UNCONFIRMED')
        candidate = route.create_readonly_app(APP, plan, cloud, references)

    try:
        switch_readonly_app(plan, cloud, references, previous_app['State']['Running'], candidate['State']['Running'])
        runtime.source_target(original, imported, fenced=True)
        result = {'schema': 'jadera-readonly-refresh-receipt/1', 'planHash': plan['planHash'], 'revision': plan['revision'],
                  'image': plan['image'], 'origin': route.PUBLIC, 'sourceProof': proof, 'routeReady': True,
                  'previousReceiptSha256': plan['previousReceiptSha256'], 'currentWriterCount': 0, 'normalUserVerified': False,
                  'automaticDispatch': False, 'publicRouteChanged': True}
        runtime.same_file(receipt, result)
        return result
    except Exception:
        require(not receipt.exists(), 'ROUTE_RECEIPT_WRITE_UNCONFIRMED')
        rollback(previous)
        raise


def main():
    require(len(sys.argv) == 8 and sys.argv[1] in ('--preview', '--apply'), 'ROUTE_FIXED_ARGUMENTS_REQUIRED')
    if sys.argv[1] == '--preview':
        plan, previous, original, imported, cloud = pinned_route(*sys.argv[2:])
        runtime.source_target(original, imported, fenced=True)
        route.inspect_app(base.inspect('container', route.APP), previous, cloud, runtime.image_references(previous['image']))
        route.verify_public(previous)
        proof = route.source.prove(plan['importReceiptSha256'], plan['importArchiveSha256'], preview=False)
        return {'plan': plan, 'sourceProof': proof, 'publicRouteChanged': False}
    lock = ROOT / 'prepare.lock'
    require(not lock.is_symlink(), 'ROUTE_LOCK_INVALID')
    with lock.open('a') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return apply_refresh(*pinned_route(*sys.argv[2:]))


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'(?:ROUTE|RUNTIME|CANDIDATE)_[A-Z_]+', str(error)) else 'ROUTE_REFRESH_UNCONFIRMED'
        print(json.dumps({'routeReady': False, 'code': code}))
        sys.exit(1)