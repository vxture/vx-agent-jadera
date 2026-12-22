"""0017 only. Run from reviewer-gated db-init with an exact checked bundle."""
import fcntl
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import subprocess
import sys

spec = importlib.util.spec_from_file_location('writer', Path(__file__).with_name('activate-jadera-writer.py'))
writer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(writer)
base, runtime, require = writer.base, writer.runtime, writer.require
DB, CONT = 'vxturebiz_jadera_prod', 'jadera-candidate-db'
INCREMENT = 'incr/0017_jadera_content_foundation.sql'
REMOVED = {'proposal.projects': ['created_by_kind', 'created_by_ref', 'owner_ref', 'access_level'],
           'execution.artifacts': ['compilation_version_id']}


def checked(args, *, data=None, stdin=None, stdout=None, timeout=180):
    result = subprocess.run(args, input=data, stdin=stdin, stdout=stdout or subprocess.PIPE,
                            stderr=subprocess.PIPE, timeout=timeout)
    require(result.returncode == 0, 'DB17_PROCESS_FAILED')
    return result.stdout


def sql(query, database=DB):
    require(database == DB or re.fullmatch(r'jadera_schema17_[a-f0-9]{12}', database), 'DB17_TARGET_INVALID')
    return checked(['docker', 'exec', '-i', CONT, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1',
                    '-U', 'postgres', '-d', database], data=query.encode()).decode().strip()


def literal(value):
    return "'" + str(value).replace("'", "''") + "'"


def relation(name):
    require(re.fullmatch(r'[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*', name), 'DB17_RELATION_INVALID')
    return '.'.join('"' + part + '"' for part in name.split('.'))


def row_digest(name):
    removed = REMOVED.get(name, [])
    expression = 'to_jsonb(t)' + ''.join('-' + literal(key) for key in removed)
    return "SELECT json_build_object('rows',count(*),'sha256',encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE \"C\"),''),'UTF8')),'hex')) FROM (SELECT encode(sha256(convert_to((" + expression + ")::text,'UTF8')),'hex') h FROM " + relation(name) + ' t) r'


def tables():
    return json.loads(sql("SELECT coalesce(json_agg(n.nspname||'.'||c.relname ORDER BY n.nspname,c.relname),'[]'::json) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname !~ '^pg_' AND n.nspname NOT IN ('information_schema','jadera_migration')"))


def snapshot(names, database=DB):
    query = ' UNION ALL '.join('SELECT ' + literal(name) + ' AS name,(' + row_digest(name) + ') AS value' for name in names)
    return json.loads(sql("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;SET LOCAL TimeZone='UTC';SET LOCAL DateStyle='ISO, YMD';SET LOCAL extra_float_digits=3;SELECT json_object_agg(name,value) FROM (" + query + ') x;COMMIT;', database))


def catalog(database=DB):
    return json.loads(sql("SELECT json_build_object('tables',count(*),'columns',sum((SELECT count(*) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped)),'foreignKeys',(SELECT count(*) FROM pg_constraint k JOIN pg_namespace s ON s.oid=k.connamespace WHERE s.nspname IN ('proposal','document','execution') AND k.contype='f'),'checks',(SELECT count(*) FROM pg_constraint k JOIN pg_namespace s ON s.oid=k.connamespace WHERE s.nspname IN ('proposal','document','execution') AND k.contype='c'),'isolated',bool_and(c.relrowsecurity AND c.relforcerowsecurity)) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('proposal','document','execution') AND c.relkind='r'", database))


def valid_catalog(manifest, database=DB):
    actual = catalog(database)
    require(actual == {**manifest['expected'], 'isolated': True}, 'DB17_CATALOG_CHANGED')
    return actual


def links(manifest, database=DB):
    result = json.loads(sql("BEGIN READ ONLY;SELECT coalesce(json_agg(t),'[]'::json) FROM (" + manifest['links'] + ') t;COMMIT;', database))
    require(not any(item['severity'] == 'error' for item in result), 'DB17_CONTENT_LINKS_INVALID')
    return result


def idle():
    result = json.loads(sql("SELECT json_build_object('steps',(SELECT count(*) FROM execution.steps WHERE status IN ('running','verifying','reconciling')),'leases',(SELECT count(*) FROM execution.leases WHERE lease_until>clock_timestamp()),'unknown',(SELECT count(*) FROM execution.provider_calls WHERE status='unknown'),'runnableRuns',(SELECT count(*) FROM execution.runs WHERE active_slot AND observed_state IN ('queued','running','verifying','waiting_retry','reconciling')))"))
    require(not any(result.values()), 'DB17_ACTIVE_WORK_REQUIRED_TO_FINISH')


def journal(manifest):
    rows = json.loads(sql("SELECT coalesce(json_object_agg(file_name,json_build_object('sha256',sha256,'status',status)),'{}'::json) FROM jadera_migration.ddl_journal"))
    expected = {item['name']: item['sha256'] for item in manifest['ddl']}
    require(rows.keys() <= expected.keys(), 'DB17_UNREVIEWED_DDL')
    for name, digest in expected.items():
        if name != INCREMENT or name in rows:
            require(rows.get(name) == {'sha256': digest, 'status': 'applied'}, 'DB17_DDL_DRIFT')
    return INCREMENT in rows


def bundle():
    root = Path(__file__).resolve().parents[1]
    manifest = json.loads((root / 'content-foundation-release.json').read_text())
    require(manifest['schema'] == 'jadera-schema17-release/1' and manifest['database'] == DB
            and manifest['container'] == CONT and manifest['ddl'][-1]['name'] == INCREMENT,
            'DB17_BUNDLE_INVALID')
    for item in manifest['ddl']:
        require(re.fullmatch(r'(?:incr/)?[a-zA-Z0-9_]+\.sql', item['name']), 'DB17_BUNDLE_INVALID')
        require(hashlib.sha256((root / 'database/ddl' / item['name']).read_bytes()).hexdigest() == item['sha256'], 'DB17_BUNDLE_DRIFT')
    return manifest, (root / 'database/ddl' / INCREMENT).read_text()


def apply_sql(increment, manifest, revision, before):
    require(increment.count('BEGIN;') == 1 and increment.rstrip().endswith('COMMIT;'), 'DB17_TRANSACTION_REQUIRED')
    checks = []
    for name, value in before.items():
        checks.append('IF (' + row_digest(name) + ')::jsonb IS DISTINCT FROM ' + literal(json.dumps(value)) + "::jsonb THEN RAISE EXCEPTION 'DB17_DATA_CHANGED'; END IF;")
    checks.append("IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('proposal','document','execution') AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity) <> 80 THEN RAISE EXCEPTION 'DB17_ISOLATION_CHANGED'; END IF;")
    end = 'DO $guard$ BEGIN ' + ''.join(checks) + ' END $guard$;\n'
    end += "INSERT INTO jadera_migration.ddl_journal(file_name,sha256,source_revision,status,applied_at) VALUES(" + ','.join(literal(value) for value in (INCREMENT, manifest['ddl'][-1]['sha256'], revision, 'applied')) + ',clock_timestamp());\nCOMMIT;\n'
    body = increment.rstrip()[:-len('COMMIT;')]
    body = body.replace('BEGIN;', "BEGIN;SET LOCAL TimeZone='UTC';SET LOCAL DateStyle='ISO, YMD';SET LOCAL extra_float_digits=3;SET LOCAL lock_timeout='10s';SET LOCAL statement_timeout='60s';", 1)
    return body + end


def backup_and_rehearse(directory, revision, manifest, increment, before):
    dump = directory / 'database.dump'
    if not dump.exists():
        partial = directory / 'database.partial'
        require(not partial.exists(), 'DB17_PARTIAL_BACKUP_REQUIRES_REVIEW')
        fd = os.open(partial, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            checked(['docker', 'exec', CONT, 'pg_dump', '-U', 'postgres', '-d', DB, '-Fc'], stdout=stream)
            stream.flush()
            os.fsync(stream.fileno())
        require(0 < partial.stat().st_size <= 268435456, 'DB17_BACKUP_SIZE_INVALID')
        partial.rename(dump)
    require(not dump.is_symlink() and dump.stat().st_mode & 0o077 == 0, 'DB17_BACKUP_PRIVATE_REQUIRED')
    rehearsal = 'jadera_schema17_' + revision[:12]
    exists = sql('SELECT count(*) FROM pg_database WHERE datname=' + literal(rehearsal)) == '1'
    require(not exists, 'DB17_REHEARSAL_EXISTS_REVIEW_REQUIRED')
    checked(['docker', 'exec', CONT, 'createdb', '-U', 'postgres', '--template=template0', rehearsal])
    sql('REVOKE ALL ON DATABASE "' + rehearsal + '" FROM PUBLIC,jadera_svc')
    with dump.open('rb') as stream:
        checked(['docker', 'exec', '-i', CONT, 'pg_restore', '-U', 'postgres', '--exit-on-error', '-d', rehearsal], stdin=stream)
    require(sql("SELECT has_database_privilege('jadera_svc'," + literal(rehearsal) + ",'CONNECT')") == 'f', 'DB17_REHEARSAL_RUNTIME_ACCESS')
    require(snapshot(list(before), rehearsal) == before, 'DB17_BACKUP_RESTORE_MISMATCH')
    sql(increment, rehearsal)
    valid_catalog(manifest, rehearsal)
    links(manifest, rehearsal)
    require(snapshot(list(before), rehearsal) == before, 'DB17_REHEARSAL_DATA_CHANGED')
    receipt = {'sha256': hashlib.sha256(dump.read_bytes()).hexdigest(), 'bytes': dump.stat().st_size,
               'restoredAndMigrated': True, 'database': rehearsal}
    writer.write_intent(directory / 'backup.json', receipt)
    checked(['docker', 'exec', CONT, 'dropdb', '-U', 'postgres', rehearsal])
    return receipt


def finish(directory, release_dir, replacement, plan, original, active, manifest, system_id):
    finished = writer.finish_replacement(plan, original, active, release_dir, replacement)
    receipt = {**finished, 'schema': 'jadera-schema17-release-receipt/1', 'databaseSystemId': system_id,
               'ddlSha256': manifest['ddl'][-1]['sha256'], 'catalog': catalog(), 'oldFieldsUnchanged': True,
               'backup': json.loads(runtime.private(directory / 'backup.json')), 'productionDatabaseUpgraded': True}
    writer.write_intent(directory / 'receipt.json', receipt)
    return receipt


def upgrade(image, revision, input_sha, system_id, old_revision, *, preview=False):
    require(re.fullmatch(r'[a-f0-9]{40}', old_revision) and re.fullmatch(r'[0-9]{10,24}', system_id), 'DB17_PINS_REQUIRED')
    manifest, increment = bundle()
    plan, _, original, _, _, active, _ = writer.load_plan(image, revision, input_sha, rollback=False)
    require(plan['databaseSystemId'] == system_id, 'DB17_DATABASE_ID_CHANGED')
    writer.verify_database(plan)
    applied = journal(manifest)
    directory = writer.ROOT / 'schema-upgrades' / revision
    release_dir = writer.ACTIVATION / ('release-' + revision)
    replacement = writer.WRITER + '-' + revision
    if (directory / 'receipt.json').is_file():
        require(applied, 'DB17_RECEIPT_WITHOUT_DDL')
        writer.verify_active(plan, original, active, replacement)
        valid_catalog(manifest)
        receipt = json.loads(runtime.private(directory / 'receipt.json'))
        require(receipt['revision'] == revision and receipt['databaseSystemId'] == system_id
                and receipt['ddlSha256'] == manifest['ddl'][-1]['sha256'], 'DB17_RECEIPT_CHANGED')
        return receipt
    if (directory / 'intent.json').is_file():
        intent = json.loads(runtime.private(directory / 'intent.json'))
        require(intent['planHash'] == plan['planHash'] and intent['oldRevision'] == old_revision
                and intent['systemId'] == system_id, 'DB17_INTENT_CHANGED')
        source, prior = intent['source'], intent['prior']
        require(prior['revision'] == old_revision, 'DB17_WRITER_PIN_CHANGED')
        if preview:
            return {'ready': False, 'recoveryRequired': True, 'schemaApplied': applied}
        candidate = base.inspect('container', replacement, True)
        if candidate and candidate['State']['Running']:
            require(applied and (directory / 'data-verified.json').is_file(), 'DB17_UNVERIFIED_RUNNING_WRITER')
            valid_catalog(manifest)
            return finish(directory, release_dir, replacement, plan, original, active, manifest, system_id)
        require(release_dir.is_dir() and json.loads(runtime.private(release_dir / 'plan.json')) == plan,
                'DB17_RELEASE_PLAN_CHANGED')
        if not candidate:
            writer.create_writer(plan, active, replacement)
    else:
        require(not applied, 'DB17_UNJOURNALED_UPGRADE')
        source, prior = writer.active_writer(active)
        require(prior['revision'] == old_revision, 'DB17_WRITER_PIN_CHANGED')
        writer.verify_active(prior, original, active, source)
        idle()
        links(manifest)
        require(catalog() == {'tables': 79, 'columns': 1225, 'foreignKeys': 261, 'checks': 295, 'isolated': True}, 'DB17_PRIOR_CATALOG_CHANGED')
        if preview:
            return {'ready': True, 'database': CONT, 'systemId': system_id, 'fromRevision': old_revision,
                    'toRevision': revision, 'sameDatabaseReused': True, 'sourceStopped': False}
        runtime.acquire_image(runtime.image_references(image), revision)
        directory.parent.mkdir(mode=0o700, exist_ok=True)
        require(not directory.parent.is_symlink() and directory.parent.stat().st_mode & 0o077 == 0, 'DB17_PRIVATE_DIRECTORY_REQUIRED')
        directory.mkdir(mode=0o700)
        require(not directory.is_symlink() and directory.stat().st_mode & 0o077 == 0, 'DB17_PRIVATE_DIRECTORY_REQUIRED')
        writer.write_intent(directory / 'intent.json', {'planHash': plan['planHash'], 'oldRevision': old_revision,
                            'systemId': system_id, 'source': source, 'prior': prior})
        release_dir.mkdir(mode=0o700)
        writer.write_intent(release_dir / 'plan.json', plan)
        writer.create_writer(plan, active, replacement)
        writer.write_intent(release_dir / 'switch.json', {'planHash': plan['planHash'], 'source': source, 'sourcePlanHash': prior['planHash']})
    try:
        writer.write_intent(release_dir / 'schema-upgrade.json', {'migration': INCREMENT, 'sha256': manifest['ddl'][-1]['sha256']})
        writer.stop(source)
        writer.inventory(original, set())
        idle()
        if not applied:
            links(manifest)
            before = snapshot(tables())
            writer.write_intent(directory / 'before.json', before)
            backup_and_rehearse(directory, revision, manifest, increment, before)
            sql(apply_sql(increment, manifest, revision, before))
        require(journal(manifest), 'DB17_COMMIT_UNCONFIRMED')
        valid_catalog(manifest)
        links(manifest)
        before = json.loads(runtime.private(directory / 'before.json'))
        require(snapshot(list(before)) == before, 'DB17_POST_COMMIT_DATA_CHANGED')
        writer.write_intent(directory / 'data-verified.json', {'oldFieldsUnchanged': True})
        base.run(['docker', 'start', replacement])
        return finish(directory, release_dir, replacement, plan, original, active, manifest, system_id)
    except Exception:
        if not journal(manifest):
            writer.restore_previous_writer(plan, prior, original, active, release_dir, source, replacement)
        raise


def main():
    require(len(sys.argv) == 7, 'DB17_FIXED_ARGUMENTS_REQUIRED')
    image, revision, input_sha, system_id, old_revision, mode = sys.argv[1:]
    require(mode in ('--preview', '--apply'), 'DB17_FIXED_ARGUMENTS_REQUIRED')
    with (writer.ROOT / 'prepare.lock').open('r') as held:
        fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return upgrade(image, revision, input_sha, system_id, old_revision, preview=mode == '--preview')


if __name__ == '__main__':
    try:
        print(json.dumps(main()))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'[A-Z][A-Z0-9_]+', str(error)) else 'DB17_OPERATION_UNCONFIRMED'
        print(json.dumps({'code': code}))
        sys.exit(1)
