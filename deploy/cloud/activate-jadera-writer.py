"""Reviewer-gated activation on the established Jadera data services."""
import fcntl
import hashlib
import importlib.util
import json
import math
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import re
import sys
import time

spec = importlib.util.spec_from_file_location('recovery_baseline', Path(__file__).with_name('active-recovery-baseline.py'))
baseline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(baseline)
route, runtime, base, require = baseline.route, baseline.runtime, baseline.base, baseline.require
ROOT = runtime.ROOT
READONLY_APP = baseline.refresh.APP
WRITER = 'jadera-cloud-app'
NEXT_WRITER = 'jadera-cloud-app-next'
PRIVATE_INPUT = ROOT / 'etc' / 'activation.json'
STAGING_APPS = (runtime.NAME, 'jadera-candidate-app')
DATA_SERVICES = {'jadera-candidate-db', 'jadera-candidate-redis'}
ACTIVATION = ROOT / 'activation'
HEX = re.compile(r'[a-f0-9]{64}')
WORKERS = {'JADERA_CLOUD_TENDER_WORKER_ENABLED': 'true',
           'JADERA_CLOUD_DELIVERY_WORKER_ENABLED': 'true',
           'JADERA_CLOUD_OFFICE_WORKER_ENABLED': 'false'}


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


def write_intent(path, value):
    runtime.same_file(path, value)
    descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(descriptor)
    finally:
        os.close(descriptor)


def read_bound(path, expected):
    require(isinstance(expected, str) and HEX.fullmatch(expected), 'ACTIVATION_DIGEST_REQUIRED')
    require(path.is_file() and path.stat().st_size <= 1024 * 1024, 'ACTIVATION_INPUT_MISSING')
    raw = runtime.private(path)
    require(digest(raw) == expected, 'ACTIVATION_INPUT_CHANGED')
    return json.loads(raw)


def accepted_readonly(previous, expected, acceptance):
    checks = acceptance.get('checks') or {}
    require(acceptance.get('schema') == 'jadera-readonly-refresh-authenticated-acceptance/1'
            and acceptance.get('revision') == previous['revision'] and acceptance.get('receiptSha256') == expected
            and acceptance.get('login') == 'vxture-sso-reauthorized' and acceptance.get('releaseMode') == 'read-only'
            and acceptance.get('currentWriterCount') == 0
            and all((checks.get(name) or {}).get('passed') is True for name in
                    ('tenderOriginalPreview', 'originalDownload', 'tenderView', 'writingView', 'historyMarkdown'))
            and checks['originalDownload'].get('matchesMigratedDatabase') is True, 'ACTIVATION_USER_ACCEPTANCE_REQUIRED')


def finite_price(value):
    return type(value) in (int, float) and math.isfinite(value) and value >= 0


def approved_budget(budget, policy, *, writing):
    require(isinstance(budget, dict) and isinstance(budget.get('providers'), dict), 'ACTIVATION_POLICY_INVALID')
    calls, input_limit, output_limit = (budget.get(key) for key in ('calls', 'input', 'output'))
    atlas, runos = (budget['providers'].get(key) for key in ('atlas', 'runos'))
    require(all(type(value) is int for value in (calls, input_limit, output_limit, atlas, runos))
            and 0 < calls <= 1000 and 0 < input_limit <= 16777216 and 0 < output_limit <= 1048576
            and atlas + runos == calls and atlas > 0 and (runos == 0 if writing else runos > 0),
            'ACTIVATION_POLICY_INVALID')
    estimate = ((input_limit + atlas * 1024) * policy['inputPerMillion']
                + output_limit * policy['outputPerMillion']) / 1000000
    require(math.isfinite(estimate) and estimate <= policy['maxTotalCny'], 'ACTIVATION_POLICY_LIMIT_EXCEEDED')


def active_environment(cloud, policy, atlas, parser, now):
    require(isinstance(policy, dict) and isinstance(atlas, dict) and isinstance(parser, dict), 'ACTIVATION_POLICY_REQUIRED')
    require(atlas.get('route') == 'chat/default' and atlas.get('currency') == 'CNY'
            and isinstance(atlas.get('model'), str) and atlas['model'] and atlas.get('fallback') is None
            and atlas.get('requestPriceCny') == 0
            and parser.get('capability') == 'markitdown.document-to-markdown'
            and parser.get('version') == '1.0.0' and parser.get('registryState') == 'stable'
            and all(type(parser.get(key)) is int and parser[key] > 0
                    for key in ('activeProdEndpoints', 'activeJaderaGrants'))
            and all(HEX.fullmatch(str(evidence.get('evidenceSha256', ''))) for evidence in (atlas, parser)),
            'ACTIVATION_PROVIDER_EVIDENCE_REQUIRED')
    for policy_key in ('inputPerMillion', 'outputPerMillion'):
        verified = atlas.get(policy_key)
        require(finite_price(verified) and policy.get(policy_key) == verified and finite_price(policy.get(policy_key)),
                'ACTIVATION_PROVIDER_COST_MISMATCH')
    revision = policy.get('revision')
    require(isinstance(revision, str) and re.fullmatch(r'[a-zA-Z0-9_.-]{1,80}', revision)
            and finite_price(policy.get('maxTotalCny')), 'ACTIVATION_POLICY_INVALID')
    valid_until = policy.get('validUntil')
    try:
        until = datetime.fromisoformat(valid_until)
        require(until.tzinfo is not None and until > now + timedelta(minutes=5), 'ACTIVATION_POLICY_EXPIRED')
    except (TypeError, ValueError):
        raise ValueError('ACTIVATION_POLICY_EXPIRED') from None
    approved_budget(policy.get('contentBudget'), policy, writing=False)
    approved_budget(policy.get('writingBudget'), policy, writing=True)
    approved_budget({'calls': 7, 'input': 131072, 'output': 24576, 'providers': {'atlas': 6, 'runos': 1}},
                    policy, writing=False)
    allowed = {'revision', 'validUntil', 'inputPerMillion', 'outputPerMillion',
               'maxTotalCny', 'contentBudget', 'writingBudget'}
    require(policy.keys() <= allowed, 'ACTIVATION_POLICY_INVALID')
    return {**cloud, **WORKERS, 'JADERA_CLOUD_RELEASE_MODE': 'active',
            'JADERA_CLOUD_AI_ENDPOINT': atlas['route'], 'JADERA_CLOUD_AI_POLICY_REVISION': revision,
            'JADERA_CLOUD_DELIVERY_PROFILE': 'markdown-mvp',
            'JADERA_CLOUD_AI_COST_POLICY': json.dumps(policy, separators=(',', ':'), sort_keys=True)}


def require_current_policy(active):
    valid_until = datetime.fromisoformat(json.loads(active['JADERA_CLOUD_AI_COST_POLICY'])['validUntil'])
    require(valid_until > datetime.now(timezone.utc) + timedelta(minutes=5), 'ACTIVATION_POLICY_EXPIRED')


def load_plan(image, revision, input_sha, *, rollback):
    inputs = read_bound(PRIVATE_INPUT, input_sha)
    require(inputs.get('schema') == 'jadera-writer-activation-input/1'
            and inputs.get('mode') == 'markdown-mvp', 'ACTIVATION_SCOPE_REQUIRED')
    previous_hash = inputs.get('readOnlyReceiptSha256')
    previous = read_bound(baseline.CURRENT, previous_hash)
    require(previous.get('schema') == 'jadera-readonly-refresh-receipt/1' and previous['routeReady']
            and previous['publicRouteChanged'] and previous['currentWriterCount'] == 0
            and previous['automaticDispatch'] is False, 'ACTIVATION_READONLY_RECEIPT_REQUIRED')
    proof = previous['sourceProof']
    require(proof['finalFencedSnapshot'] and proof['sourceMatchesImportedSnapshot'], 'ACTIVATION_SOURCE_FENCE_REQUIRED')
    image, revision, import_sha = runtime.arguments(image, revision, proof['importReceiptSha256'])
    pin, original, imported, cloud = runtime.input_plan(image, revision, import_sha)
    acceptance = read_bound(ROOT / 'etc' / 'readonly-acceptance.json', inputs.get('normalUserEvidenceSha256'))
    accepted_readonly(previous, previous_hash, acceptance)
    expected_data = read_bound(ROOT / 'etc' / 'active-baseline.json', inputs.get('baselineSha256'))
    require(expected_data.get('schema') == 'jadera-active-recovery-baseline/1'
            and expected_data['publicMode'] == 'read-only'
            and expected_data['readOnlyReceiptSha256'] == previous_hash
            and expected_data['revision'] == previous['revision'] and expected_data['sourceFenced'] is True
            and expected_data['sameDatabaseInTwoReads'] is True and expected_data['executionRuns'] == 0
            and expected_data['sourceFingerprint'] == pin['sourceFingerprint'], 'ACTIVATION_BASELINE_CHANGED')
    now = datetime.now(timezone.utc)
    try:
        approved_at = datetime.fromisoformat(inputs.get('approvedAt'))
    except (TypeError, ValueError):
        raise ValueError('ACTIVATION_APPROVAL_TIMESTAMP_REQUIRED') from None
    require(approved_at.tzinfo is not None and approved_at <= now, 'ACTIVATION_APPROVAL_TIMESTAMP_REQUIRED')
    # Validate that the same input can restore read-only mode after policy expiry.
    active = active_environment(cloud, inputs.get('policy'), inputs.get('atlas'), inputs.get('parser'), approved_at)
    if not rollback:
        require_current_policy(active)
    plan = {'schema': 'jadera-writer-plan/1', 'revision': revision, 'image': image, 'inputSha256': input_sha,
            'previousReadOnlyReceiptSha256': previous_hash, 'configurationHash': base.fingerprint(active),
            'databaseFingerprint': expected_data['databaseFingerprint'], 'databaseSystemId': expected_data['databaseSystemId']}
    return {**plan, 'planHash': base.fingerprint(plan)}, previous, original, imported, cloud, active, expected_data


def fenced(container):
    return container['State']['Status'] in ('created', 'exited') and container['HostConfig']['RestartPolicy']['Name'] == 'no'


def public_readonly(previous, cloud):
    app = base.inspect('container', READONLY_APP)
    route.inspect_app(app, previous, cloud, runtime.image_references(previous['image']))
    return app


def inventory(original, expected_running):
    source = route.inspect_source(original)
    require(fenced(source) and fenced(base.inspect('container', route.APP)), 'ACTIVATION_LEGACY_WRITER_RUNNING')
    network = base.inspect('network', base.NETWORK)
    attached = {row['Name'] for row in (network.get('Containers') or {}).values()}
    require(attached == DATA_SERVICES | expected_running, 'ACTIVATION_UNKNOWN_NETWORK_PEER')
    for name in DATA_SERVICES:
        item = base.inspect('container', name)
        require(item['State']['Running'] and not item['HostConfig'].get('PortBindings'), 'ACTIVATION_DATA_SERVICE_CHANGED')
        kind = name.rsplit('-', 1)[1]
        label = item['Config'].get('Labels') or {}
        mounts = [m['Source'] for m in item['Mounts'] if m['Type'] == 'bind']
        require(mounts == [str(ROOT / 'data' / kind)] and label.get('vxture.jadera.plan') == original['planHash']
                and label.get('vxture.jadera.source-db') == original['source']['ids']['db'],
                'ACTIVATION_DATA_SERVICE_CHANGED')


def staging_apps(original):
    running = set()
    for name in STAGING_APPS:
        app = base.inspect('container', name)
        expected = 'vxture.jadera.runtime-plan' if name == runtime.NAME else 'vxture.jadera.plan'
        labels = app['Config'].get('Labels') or {}
        require(labels.get(expected) and not app['HostConfig'].get('PortBindings')
                and app['HostConfig']['NetworkMode'] == base.NETWORK and not app['Mounts'],
                'ACTIVATION_STAGING_APP_CHANGED')
        workers = route.env_values(app)
        require(all(workers.get(key) in (None, 'false') for key in WORKERS), 'ACTIVATION_STAGING_WORKER_RUNNING')
        if name != runtime.NAME:
            require(labels[expected] == original['planHash'], 'ACTIVATION_STAGING_APP_CHANGED')
        if app['State']['Running']:
            running.add(name)
        else:
            require(fenced(app), 'ACTIVATION_STAGING_APP_CHANGED')
    return running


def verify_initial_data(plan, previous, original, imported, cloud, expected_data):
    require(public_readonly(previous, cloud)['Id'] == expected_data['publicAppId'], 'ACTIVATION_READONLY_APP_CHANGED')
    inventory(original, {READONLY_APP} | staging_apps(original))
    route.verify_public(previous, READONLY_APP)
    proof = previous['sourceProof']
    source = route.source.prove(proof['importReceiptSha256'], proof['archiveSha256'], preview=False)
    require(source['sourceFingerprint'] == expected_data['sourceFingerprint']
            and source['finalFencedSnapshot'], 'ACTIVATION_SOURCE_FENCE_REQUIRED')
    args = (imported['canonical']['canonicalProjects'], proof['provisioningCounts'])
    observed = baseline.snapshot(*args)
    require(observed == baseline.snapshot(*args) and all(observed[key] == expected_data[key] for key in
            ['databaseSystemId', 'databaseFingerprint']), 'ACTIVATION_BASELINE_CHANGED')
    return {**observed, 'sourceFenced': True, 'publicMode': 'read-only'}


def inspect_writer(container, plan, active):
    env = route.env_values(container)
    config, host = container['Config'], container['HostConfig']
    reference = config['Image']
    require(reference in runtime.image_references(plan['image'])
            and runtime.verified_image(reference, plan['revision']) == container['Image']
            and env.get('GIT_SHA') == plan['revision'], 'ACTIVATION_WRITER_IMAGE_CHANGED')
    require((config.get('Labels') or {}).get('vxture.jadera.activation-plan') == plan['planHash']
            and all(env.get(key) == value for key, value in active.items()), 'ACTIVATION_WRITER_ENVIRONMENT_CHANGED')
    require(host['PortBindings'] == route.PORTS and host['NetworkMode'] == base.NETWORK
            and host['ReadonlyRootfs'] and config['User'] == 'nextjs' and not container['Mounts']
            and 'ALL' in (host['CapDrop'] or []) and 'no-new-privileges:true' in (host['SecurityOpt'] or []),
            'ACTIVATION_WRITER_ISOLATION_CHANGED')


def create_writer(plan, active, app=WRITER):
    reference, _ = runtime.acquire_image(runtime.image_references(plan['image']), plan['revision'])
    env = ACTIVATION / 'cloud.env'
    require(all('\n' not in value and '\r' not in value for value in active.values()), 'ACTIVATION_ENVIRONMENT_INVALID')
    content = ''.join(f'{key}={value}\n' for key, value in sorted(active.items()))
    if env.exists() or env.is_symlink():
        require(runtime.private(env).decode() == content, 'ACTIVATION_ENVIRONMENT_CHANGED')
    else:
        base.secure_file(env, content)
    base.run(['docker', 'create', '--pull=never', '--name', app, '--network', base.NETWORK, '--restart', 'no',
              '--publish', '4070:4070', '--security-opt', 'no-new-privileges:true',
              '--label', 'vxture.jadera.activation-plan=' + plan['planHash'], '--env-file', str(env),
              '--read-only', '--tmpfs', '/tmp:rw,size=64m,mode=1777', '--cap-drop', 'ALL',
              '--pids-limit', '128', '--memory', '768m', '--cpus', '1.0', reference])
    inspect_writer(base.inspect('container', app), plan, active)


def stop(app):
    base.run(['docker', 'update', '--restart=no', app])
    if base.inspect('container', app)['State']['Running']:
        base.run(['docker', 'stop', '--time', '45', app])
    require(fenced(base.inspect('container', app)), 'ACTIVATION_STOP_UNCONFIRMED')


def verify_database(plan):
    sql = 'SELECT system_identifier FROM pg_catalog.pg_control_system()'
    identifier = base.run(['docker', 'exec', 'jadera-candidate-db', 'psql', '-X', '-qAt',
                           '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-c', sql]).strip()
    require(identifier == plan['databaseSystemId'], 'ACTIVATION_DATABASE_INSTANCE_CHANGED')


def verify_active(plan, original, active, name=WRITER):
    app = base.inspect('container', name)
    inspect_writer(app, plan, active)
    require(app['State']['Running'] and fenced(base.inspect('container', READONLY_APP)),
            'ACTIVATION_WRITER_STATE_UNCONFIRMED')
    require(not staging_apps(original), 'ACTIVATION_STAGING_APP_RUNNING')
    inventory(original, {name})
    verify_database(plan)
    for _ in range(10):
        try:
            values = [route.fetch_json(url + '/api/ready') for url in ('http://127.0.0.1:4070', route.PUBLIC)]
            if all(value.get('revision') == plan['revision'] and value.get('status') == 'ready'
                   and value.get('product') == 'jadera' and value.get('releaseMode') == 'active'
                   and value.get('capabilities', {}).get('ai') == 'configured_not_attested'
                   for value in values):
                return app['Id']
        except Exception:
            pass
        time.sleep(2)
    raise ValueError('ACTIVATION_PUBLIC_READINESS_UNCONFIRMED')


def recover(plan, previous, original, cloud, active):
    writer = base.inspect('container', WRITER)
    inspect_writer(writer, plan, active)
    stop(WRITER)
    verify_database(plan)
    require(fenced(route.inspect_source(original)) and fenced(base.inspect('container', route.APP)),
            'ACTIVATION_LEGACY_WRITER_RUNNING')
    readonly = public_readonly(previous, cloud)
    staging = staging_apps(original)
    inventory(original, staging | ({READONLY_APP} if readonly['State']['Running'] else set()))
    if not readonly['State']['Running']:
        base.run(['docker', 'start', READONLY_APP])
    if readonly['HostConfig']['RestartPolicy']['Name'] != 'unless-stopped':
        base.run(['docker', 'update', '--restart=unless-stopped', READONLY_APP])
    route.verify_public(previous, READONLY_APP)
    # The existing database and object namespace are reused. No snapshot is restored.
    inventory(original, {READONLY_APP} | staging_apps(original))
    return {'schema': 'jadera-writer-readonly-recovery/1', 'planHash': plan['planHash'],
            'revision': previous['revision'], 'currentWriterCount': 0, 'sameDatabaseReused': True}


def apply(plan, previous, original, imported, cloud, active, expected_data):
    ACTIVATION.mkdir(mode=0o700, exist_ok=True)
    require(not ACTIVATION.is_symlink() and not ACTIVATION.stat().st_mode & 0o077, 'ACTIVATION_PRIVATE_DIRECTORY_REQUIRED')
    journal, switch, attempt, receipt, restored = (ACTIVATION / name for name in
        ('plan.json', 'switch.json', 'start.json', 'receipt.json', 'recovery.json'))
    intent = {'planHash': plan['planHash']}
    require(not restored.exists() and not restored.is_symlink(), 'ACTIVATION_ALREADY_RECOVERED')
    writer = base.inspect('container', WRITER, True)
    if writer:
        require(journal.is_file(), 'ACTIVATION_WRITER_UNJOURNALED')
        inspect_writer(writer, plan, active)
    write_intent(journal, plan)
    if receipt.exists() or receipt.is_symlink():
        result = json.loads(runtime.private(receipt))
        require(result['planHash'] == plan['planHash']
                and verify_active(plan, original, active) == result['appId'], 'ACTIVATION_RECEIPT_CHANGED')
        return result
    if attempt.exists() or attempt.is_symlink():
        require(switch.is_file(), 'ACTIVATION_SWITCH_INTENT_REQUIRED')
        write_intent(switch, intent)
        write_intent(attempt, intent)
        # The start may have succeeded before interruption. Only observe it.
        app_id = verify_active(plan, original, active)
    elif switch.exists() or switch.is_symlink():
        write_intent(switch, intent)
        # A previous invocation may have stopped only part of the old route.
        # Restore availability without risking a first start from that state.
        write_intent(restored, recover(plan, previous, original, cloud, active))
        raise ValueError('ACTIVATION_INTERRUPTED_SWITCH_RESTORED')
    else:
        verify_initial_data(plan, previous, original, imported, cloud, expected_data)
        if not writer:
            create_writer(plan, active)
        else:
            require(fenced(writer), 'ACTIVATION_WRITER_UNJOURNALED')
        require_current_policy(active)
        write_intent(switch, intent)
        try:
            for name in STAGING_APPS:
                stop(name)
            stop(READONLY_APP)
            inventory(original, set())
            observed = baseline.snapshot(imported['canonical']['canonicalProjects'],
                                         previous['sourceProof']['provisioningCounts'])
            require(all(observed[key] == expected_data[key] for key in ('databaseSystemId', 'databaseFingerprint')),
                    'ACTIVATION_BASELINE_CHANGED')
            write_intent(attempt, intent)
            base.run(['docker', 'start', WRITER])
            app_id = verify_active(plan, original, active)
        except Exception:
            write_intent(restored, recover(plan, previous, original, cloud, active))
            raise
    base.run(['docker', 'update', '--restart=unless-stopped', WRITER])
    result = {'schema': 'jadera-writer-activation-receipt/1', 'planHash': plan['planHash'],
              'revision': plan['revision'], 'appId': app_id, 'image': plan['image'],
              'databaseSystemId': plan['databaseSystemId'], 'baselineFingerprint': plan['databaseFingerprint'],
              'currentWriterCount': 1, 'profile': 'markdown-mvp', 'onlineBusinessVerified': False}
    write_intent(receipt, result)
    return result


def prior_plan():
    return json.loads(runtime.private(ACTIVATION / 'plan.json'))


def upgraded_writer_plan(directory):
    return json.loads(runtime.private(directory / 'plan.json'))


def restore_previous_writer(plan, prior, original, active, directory, source=WRITER, replacement=NEXT_WRITER):
    marker = directory / 'schema-upgrade.json'
    if marker.is_file():
        value = json.loads(runtime.private(marker))
        require(value.get('migration') == 'incr/0017_jadera_content_foundation.sql'
                and re.fullmatch(r'[a-f0-9]{64}', value.get('sha256', '')), 'ACTIVATION_SCHEMA_MARKER_CHANGED')
        state = base.run(['docker', 'exec', 'jadera-candidate-db', 'psql', '-X', '-qAt', '-v',
                          'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-c',
                          "SELECT sha256||':'||status FROM jadera_migration.ddl_journal WHERE file_name='incr/0017_jadera_content_foundation.sql'"])
        require(not state.strip(), 'ACTIVATION_SCHEMA_UPGRADE_REQUIRES_RESUME')
    stop(replacement)
    previous = base.inspect('container', source)
    inspect_writer(previous, prior, active)
    inventory(original, {source} if previous['State']['Running'] else set())
    verify_database(prior)
    if not previous['State']['Running']:
        require(fenced(previous), 'ACTIVATION_WRITER_STATE_UNCONFIRMED')
        base.run(['docker', 'start', source])
    base.run(['docker', 'update', '--restart=unless-stopped', source])
    verify_active(prior, original, active, source)
    write_intent(directory / 'reverted.json', {'planHash': plan['planHash'], 'revision': prior['revision']})


def upgrade_receipt(plan, app_id):
    return {'schema': 'jadera-writer-upgrade-receipt/1', 'revision': plan['revision'], 'image': plan['image'],
            'appId': app_id, 'currentWriterCount': 1, 'sameDatabaseReused': True, 'onlineBusinessVerified': False}


def promoted_writers():
    """Resolve the first two fixed names and subsequent revision-bound releases."""
    yield WRITER, ACTIVATION
    legacy = ACTIVATION / 'upgrade'
    if (legacy / 'receipt.json').is_file():
        yield NEXT_WRITER, legacy
    for directory in ACTIVATION.glob('release-*'):
        if re.fullmatch(r'release-[a-f0-9]{40}', directory.name) and (directory / 'receipt.json').is_file():
            yield WRITER + '-' + directory.name.removeprefix('release-'), directory


def recorded_writer(name, directory, active):
    source_plan = upgraded_writer_plan(directory)
    receipt = json.loads(runtime.private(directory / 'receipt.json'))
    writer = base.inspect('container', name)
    inspect_writer(writer, source_plan, active)
    require(receipt['planHash'] == source_plan['planHash'] and receipt['appId'] == writer['Id'],
            'ACTIVATION_UPGRADE_BASE_REQUIRED')
    return source_plan, writer


def active_writer(active):
    peers = []
    for name, directory in promoted_writers():
        item = base.inspect('container', name)
        if item['State']['Running']:
            peers.append((name, directory))
    require(len(peers) == 1, 'ACTIVATION_WRITER_STATE_UNCONFIRMED')
    name, directory = peers[0]
    source_plan, _ = recorded_writer(name, directory, active)
    return name, source_plan


def replace_active(plan, original, active, *, preview=False):
    directory = ACTIVATION / ('release-' + plan['revision'])
    replacement = WRITER + '-' + plan['revision']
    switch = directory / 'switch.json'
    if switch.is_file():
        intent = json.loads(runtime.private(switch))
        require(not preview and intent['planHash'] == plan['planHash']
                and upgraded_writer_plan(directory) == plan, 'ACTIVATION_PLAN_CHANGED')
        source = intent['source']
        source_directory = dict(promoted_writers()).get(source)
        require(source_directory is not None, 'ACTIVATION_UPGRADE_BASE_REQUIRED')
        prior, old_writer = recorded_writer(source, source_directory, active)
        require(prior['planHash'] == intent['sourcePlanHash'], 'ACTIVATION_UPGRADE_BASE_REQUIRED')
        app = base.inspect('container', replacement)
        inspect_writer(app, plan, active)
        if not app['State']['Running']:
            if not (directory / 'reverted.json').is_file():
                restore_previous_writer(plan, prior, original, active, directory, source, replacement)
            raise ValueError('ACTIVATION_INTERRUPTED_UPGRADE_RESTORED')
        require(fenced(old_writer), 'ACTIVATION_WRITER_STATE_UNCONFIRMED')
        return finish_replacement(plan, original, active, directory, replacement)
    source, prior = active_writer(active)
    require(all(plan[key] == prior[key] for key in ('inputSha256', 'configurationHash', 'databaseSystemId'))
            and prior['revision'] != plan['revision'], 'ACTIVATION_UPGRADE_BASE_REQUIRED')
    verify_active(prior, original, active, source)
    app = base.inspect('container', replacement, True)
    if app:
        require(upgraded_writer_plan(directory) == plan and fenced(app), 'ACTIVATION_WRITER_UNJOURNALED')
        inspect_writer(app, plan, active)
    if preview:
        return {'plan': plan, 'priorRevision': prior['revision'], 'sameDatabaseReused': True, 'publicMode': 'active'}
    directory.mkdir(mode=0o700, exist_ok=True)
    require(not directory.is_symlink() and directory.stat().st_mode & 0o077 == 0, 'ACTIVATION_PRIVATE_DIRECTORY_REQUIRED')
    write_intent(directory / 'plan.json', plan)
    if not app:
        create_writer(plan, active, replacement)
    write_intent(switch, {'planHash': plan['planHash'], 'source': source, 'sourcePlanHash': prior['planHash']})
    try:
        stop(source)
        inventory(original, set())
        base.run(['docker', 'start', replacement])
        return finish_replacement(plan, original, active, directory, replacement)
    except Exception:
        restore_previous_writer(plan, prior, original, active, directory, source, replacement)
        raise


def finish_replacement(plan, original, active, directory, replacement):
    app_id = verify_active(plan, original, active, replacement)
    if base.inspect('container', replacement)['HostConfig']['RestartPolicy']['Name'] == 'no':
        base.run(['docker', 'update', '--restart=unless-stopped', replacement])
    write_intent(directory / 'receipt.json', {'planHash': plan['planHash'], 'appId': app_id})
    return upgrade_receipt(plan, app_id)


def main():
    require(len(sys.argv) == 5 and sys.argv[1] in ('--preview', '--apply', '--rollback', '--upgrade', '--preview-upgrade'),
            'ACTIVATION_FIXED_ARGUMENTS_REQUIRED')
    action, image, revision, input_sha = sys.argv[1:]
    if action == '--preview':
        values = load_plan(image, revision, input_sha, rollback=False)
        plan, previous, original, imported, cloud, _, expected_data = values
        observation = verify_initial_data(plan, previous, original, imported, cloud, expected_data)
        return {'plan': plan, 'sourceFenced': observation['sourceFenced'], 'publicMode': observation['publicMode']}
    if action == '--preview-upgrade':
        plan, _, original, _, _, active, _ = load_plan(image, revision, input_sha, rollback=False)
        return replace_active(plan, original, active, preview=True)
    lock = ROOT / 'prepare.lock'
    require(lock.is_file() and not lock.is_symlink(), 'ACTIVATION_LOCK_INVALID')
    with lock.open('r') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        values = load_plan(image, revision, input_sha, rollback=action == '--rollback')
        if action == '--apply':
            return apply(*values)
        plan, previous, original, _, cloud, active, _ = values
        if action == '--upgrade':
            return replace_active(plan, original, active)
        for name, directory in promoted_writers():
            if name in (WRITER, NEXT_WRITER):
                continue
            running = base.inspect('container', name)
            if not fenced(running):
                registered, _ = recorded_writer(name, directory, active)
                require(registered == plan, 'ACTIVATION_PLAN_CHANGED')
                stop(name)
                result = recover(prior_plan(), previous, original, cloud, active)
                write_intent(ACTIVATION / 'recovery.json', result)
                return result
        prior = prior_plan()
        replacement = base.inspect('container', NEXT_WRITER, True)
        if replacement and not fenced(replacement):
            require(upgraded_writer_plan(ACTIVATION / 'upgrade') == plan, 'ACTIVATION_PLAN_CHANGED')
            inspect_writer(replacement, plan, active)
            stop(NEXT_WRITER)
        else:
            require(prior == plan or upgraded_writer_plan(ACTIVATION / 'upgrade') == plan,
                    'ACTIVATION_PLAN_CHANGED')
        result = recover(prior, previous, original, cloud, active)
        write_intent(ACTIVATION / 'recovery.json', result)
        return result


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'(?:ACTIVATION|BASELINE|ROUTE|RUNTIME|CANDIDATE)_[A-Z_]+', str(error)) else 'ACTIVATION_UNCONFIRMED'
        print(json.dumps({'code': code}))
        sys.exit(1)
