"""Regular application releases on the registered cloud data services."""
import fcntl
import importlib.util
import json
from pathlib import Path
import re
import sys

spec = importlib.util.spec_from_file_location('writer_core', Path(__file__).with_name('activate-jadera-writer.py'))
core = importlib.util.module_from_spec(spec)
spec.loader.exec_module(core)
require = core.require
SHA = re.compile(r'[a-f0-9]{40}')
HEX = re.compile(r'[a-f0-9]{64}')
FIELDS = {'schema', 'operation', 'controlRevision', 'runtimeRevision', 'image', 'inputSha256',
          'operationId', 'allowedSourceRevisions'}


def request(value):
    require(isinstance(value, dict) and value.keys() == FIELDS
            and value['schema'] == 'jadera-application-release/1'
            and value['operation'] in ('upgrade', 'rollback'), 'APP_RELEASE_REQUEST_INVALID')
    require(all(isinstance(value[key], str) and SHA.fullmatch(value[key])
                for key in ('controlRevision', 'runtimeRevision'))
            and isinstance(value['inputSha256'], str) and HEX.fullmatch(value['inputSha256'])
            and isinstance(value['image'], str)
            and re.fullmatch(r'ghcr\.io/vxture/jadera-app@sha256:[a-f0-9]{64}', value['image'])
            and isinstance(value['operationId'], str) and re.fullmatch(r'[1-9]\d{0,19}', value['operationId'], re.ASCII),
            'APP_RELEASE_REQUEST_INVALID')
    revisions = value['allowedSourceRevisions']
    require(isinstance(revisions, list) and 0 < len(revisions) <= 50000
            and all(isinstance(item, str) and SHA.fullmatch(item) for item in revisions)
            and len(set(revisions)) == len(revisions) and value['runtimeRevision'] in revisions,
            'APP_RELEASE_HISTORY_REQUIRED')
    return value


def read(path):
    return json.loads(core.runtime.private(path))


def require_idle():
    query = """BEGIN READ ONLY; SET LOCAL statement_timeout='15s';
SELECT json_build_object(
 'runnableRuns',(SELECT count(*) FROM execution.runs WHERE active_slot AND desired_state='running'
   AND observed_state IN ('queued','running','verifying','waiting_retry','reconciling')),
 'runningSteps',(SELECT count(*) FROM execution.steps WHERE status IN ('running','verifying','reconciling')),
 'liveLeases',(SELECT count(*) FROM execution.leases WHERE lease_until>clock_timestamp()),
 'unknownCalls',(SELECT count(*) FROM execution.provider_calls WHERE status='unknown'),
 'inflightCalls',(SELECT count(*) FROM execution.provider_calls c JOIN execution.steps s ON s.id=c.step_id
   WHERE c.status IN ('prepared','sent') AND s.status<>'succeeded'));
COMMIT;"""
    observed = json.loads(core.base.run(['docker', 'exec', '-i', 'jadera-candidate-db', 'psql', '-X', '-qAt',
                                        '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod',
                                        '-c', query]))
    require(observed.keys() == {'runnableRuns', 'runningSteps', 'liveLeases', 'unknownCalls', 'inflightCalls'}
            and all(type(value) is int and value == 0 for value in observed.values()), 'APP_RELEASE_WORK_IN_PROGRESS')
    return observed


def registered(name, active):
    directory = dict(core.promoted_writers()).get(name)
    require(directory is not None, 'APP_RELEASE_UNREGISTERED_WRITER')
    plan, app = core.recorded_writer(name, directory, active)
    return directory, plan, app


def compatible(source, target, operation):
    require(all(source[key] == target[key] for key in ('inputSha256', 'configurationHash', 'databaseSystemId')),
            'APP_RELEASE_DATA_OR_CONFIGURATION_CHANGED')
    require(source['revision'] in operation['allowedSourceRevisions'], 'APP_RELEASE_HISTORY_CHANGED')


def inventory(original, source, target):
    running = {name for name in {source, target}
               if (core.base.inspect('container', name, True) or {}).get('State', {}).get('Running')}
    require(len(running) <= 1, 'APP_RELEASE_MULTIPLE_WRITERS')
    core.inventory(original, running)
    return running


def upgrade_context(plan, original, active, operation):
    directory = core.ACTIVATION / ('release-' + plan['revision'])
    target = core.WRITER + '-' + plan['revision']
    switch = directory / 'switch.json'
    if switch.is_file():
        intent = read(switch)
        require(intent['planHash'] == plan['planHash'] and core.upgraded_writer_plan(directory) == plan,
                'APP_RELEASE_PLAN_CHANGED')
        source = intent['source']
        _, prior, _ = registered(source, active)
        require(prior['planHash'] == intent['sourcePlanHash'], 'APP_RELEASE_PLAN_CHANGED')
    else:
        source, prior = core.active_writer(active)
        if prior['revision'] == plan['revision']:
            require(prior == plan, 'APP_RELEASE_PLAN_CHANGED')
            target = source
        else:
            require(target not in dict(core.promoted_writers()), 'APP_RELEASE_USE_ROLLBACK')
    compatible(prior, plan, operation)
    target_app = core.base.inspect('container', target, True)
    if target_app:
        core.inspect_writer(target_app, plan, active)
    running = inventory(original, source, target)
    return {'source': source, 'prior': prior, 'target': target, 'running': running}


def rollback_context(plan, original, active, operation):
    directory = core.ACTIVATION / 'application-rollbacks' / operation['operationId']
    intent_path = directory / 'intent.json'
    if intent_path.is_file():
        intent = read(intent_path)
        require(intent['requestHash'] == core.base.fingerprint(operation), 'APP_RELEASE_REQUEST_CHANGED')
        source, target = intent['source'], intent['target']
        _, prior, _ = registered(source, active)
        _, previous, _ = registered(target, active)
        require(prior['planHash'] == intent['sourcePlanHash']
                and previous['planHash'] == intent['targetPlanHash'], 'APP_RELEASE_PLAN_CHANGED')
    else:
        source, prior = core.active_writer(active)
        source_directory, _, _ = registered(source, active)
        switch_path = source_directory / 'switch.json'
        require(switch_path.is_file(), 'APP_RELEASE_NO_PREDECESSOR')
        switch = read(switch_path)
        require(switch['planHash'] == prior['planHash'], 'APP_RELEASE_PLAN_CHANGED')
        target = switch['source']
        _, previous, _ = registered(target, active)
        require(previous['planHash'] == switch['sourcePlanHash'], 'APP_RELEASE_PLAN_CHANGED')
        intent = {'requestHash': core.base.fingerprint(operation), 'source': source, 'target': target,
                  'sourcePlanHash': prior['planHash'], 'targetPlanHash': previous['planHash']}
    require(previous == plan and previous['revision'] != prior['revision'], 'APP_RELEASE_PREDECESSOR_MISMATCH')
    compatible(prior, previous, operation)
    running = inventory(original, source, target)
    require(not (directory / 'reverted.json').exists(), 'APP_RELEASE_PREVIOUS_ATTEMPT_RESTORED')
    return {'directory': directory, 'intent': intent, 'source': source, 'prior': prior,
            'target': target, 'running': running}


def receipt(plan, operation, context, app_id):
    return {'schema': 'jadera-application-release-receipt/1', 'operation': operation['operation'],
            'controlRevision': operation['controlRevision'], 'revision': plan['revision'], 'image': plan['image'],
            'sourceRevision': context['prior']['revision'], 'appId': app_id,
            'databaseSystemId': plan['databaseSystemId'], 'currentWriterCount': 1,
            'sameDatabaseReused': True, 'onlineBusinessVerified': False}


def secure_directory(path):
    path.mkdir(mode=0o700, exist_ok=True)
    require(path.is_dir() and not path.is_symlink() and path.stat().st_mode & 0o077 == 0,
            'APP_RELEASE_PRIVATE_DIRECTORY_REQUIRED')


def finish_rollback(plan, original, active, operation, context):
    app_id = core.verify_active(plan, original, active, context['target'])
    if core.base.inspect('container', context['target'])['HostConfig']['RestartPolicy']['Name'] != 'unless-stopped':
        core.base.run(['docker', 'update', '--restart=unless-stopped', context['target']])
    result = receipt(plan, operation, context, app_id)
    core.write_intent(context['directory'] / 'receipt.json', result)
    return result


def restore_source(original, active, context):
    core.stop(context['target'])
    source = core.base.inspect('container', context['source'])
    core.inspect_writer(source, context['prior'], active)
    core.inventory(original, {context['source']} if source['State']['Running'] else set())
    core.verify_database(context['prior'])
    if not source['State']['Running']:
        require(core.fenced(source), 'APP_RELEASE_WRITER_STATE_UNKNOWN')
        core.base.run(['docker', 'start', context['source']])
    core.base.run(['docker', 'update', '--restart=unless-stopped', context['source']])
    core.verify_active(context['prior'], original, active, context['source'])
    core.write_intent(context['directory'] / 'reverted.json', {'sourcePlanHash': context['prior']['planHash']})


def apply_rollback(plan, original, active, operation, context):
    directory = context['directory']
    secure_directory(directory.parent)
    secure_directory(directory)
    core.write_intent(directory / 'intent.json', context['intent'])
    if context['running'] == {context['target']}:
        return finish_rollback(plan, original, active, operation, context)
    require_idle()
    try:
        core.stop(context['source'])
        core.inventory(original, set())
        core.verify_database(plan)
        target = core.base.inspect('container', context['target'])
        require(core.fenced(target), 'APP_RELEASE_WRITER_STATE_UNKNOWN')
        core.base.run(['docker', 'start', context['target']])
        return finish_rollback(plan, original, active, operation, context)
    except Exception:
        restore_source(original, active, context)
        raise


def perform(operation, *, preview):
    operation = request(operation)
    plan, _, original, _, _, active, _ = core.load_plan(
        operation['image'], operation['runtimeRevision'], operation['inputSha256'], rollback=False)
    core.verify_database(plan)
    context = (upgrade_context if operation['operation'] == 'upgrade' else rollback_context)(
        plan, original, active, operation)
    already_target = context['running'] == {context['target']}
    idle = None if already_target else require_idle()
    if preview:
        if already_target:
            core.verify_active(plan, original, active, context['target'])
        return {'schema': 'jadera-application-release-preview/1', 'readOnly': True,
                'operation': operation['operation'], 'revision': plan['revision'], 'image': plan['image'],
                'sourceRevision': context['prior']['revision'], 'databaseSystemId': plan['databaseSystemId'],
                'sameDatabaseReused': True, 'alreadyTarget': already_target, 'idle': idle}
    if operation['operation'] == 'rollback':
        return apply_rollback(plan, original, active, operation, context)
    if already_target:
        return receipt(plan, operation, context, core.verify_active(plan, original, active, context['target']))
    result = core.replace_active(plan, original, active)
    return receipt(plan, operation, context, result['appId'])


def main():
    require(len(sys.argv) == 3 and sys.argv[1] in ('--preview', '--apply'), 'APP_RELEASE_FIXED_ARGUMENTS_REQUIRED')
    path = Path(sys.argv[2])
    require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 4194304,
            'APP_RELEASE_REQUEST_INVALID')
    operation = request(read(path))
    if sys.argv[1] == '--preview':
        return perform(operation, preview=True)
    lock = core.ROOT / 'prepare.lock'
    require(lock.is_file() and not lock.is_symlink(), 'APP_RELEASE_LOCK_INVALID')
    with lock.open('r') as held:
        try:
            fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ValueError('APP_RELEASE_OPERATION_BUSY') from None
        return perform(operation, preview=False)


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(
            r'(?:APP_RELEASE|ACTIVATION|BASELINE|ROUTE|RUNTIME|CANDIDATE)_[A-Z_]+', str(error)) else 'APP_RELEASE_UNCONFIRMED'
        print(json.dumps({'code': code}))
        sys.exit(1)
