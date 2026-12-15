"""Record a data-only recovery baseline after the old Jadera writer is fenced.

The report contains table counts and digests. It never returns row data, files,
credentials, or session contents. The release operator retains the prior
backup separately.
"""
import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import re
import subprocess
from datetime import datetime, timezone

spec = importlib.util.spec_from_file_location('public_refresh', Path(__file__).with_name('refresh-candidate-readonly.py'))
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)
route, runtime, base, require = refresh.route, refresh.runtime, refresh.base, refresh.require
CURRENT = refresh.ROOT / 'public-readonly' / 'refresh' / 'receipt.json'
DB = 'jadera-candidate-db'
DOMAIN = {'document', 'execution', 'proposal'}

# psql executes only SELECT statements built from quoted catalog identifiers.
# Sorting per-row digests makes the result independent of physical row order.
QUERY = r"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '12s';
SET LOCAL lock_timeout = '2s';
SET LOCAL TimeZone = 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL extra_float_digits = 3;
SELECT json_build_object('systemIdentifier', system_identifier::text)
FROM pg_catalog.pg_control_system();
SELECT format($sql$
 SELECT json_build_object('schema', %L, 'table', %L, 'rls', %L::bool, 'forceRls', %L::bool,
   'rows', count(*), 'sha256', encode(sha256(convert_to(
     coalesce(string_agg(h, '' ORDER BY h COLLATE "C"), ''), 'UTF8')), 'hex'))
 FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, 'UTF8')), 'hex') AS h FROM %I.%I AS t) AS sorted_rows
 $sql$, n.nspname, c.relname, c.relrowsecurity, c.relforcerowsecurity, n.nspname, c.relname)
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE c.relkind IN ('r', 'p') AND n.nspname !~ '^pg_' AND n.nspname <> 'information_schema'
ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"
\gexec
COMMIT;
"""


def snapshot(canonical_projects, provisioning_counts):
    completed = subprocess.run(['docker', 'exec', '-i', DB, 'psql', '-X', '-qAt', '-v',
                                'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod'],
                               input=QUERY, capture_output=True, text=True, timeout=40)
    require(completed.returncode == 0, 'BASELINE_DATABASE_UNAVAILABLE')
    system, *tables = [json.loads(line) for line in completed.stdout.splitlines() if line]
    require(str(system['systemIdentifier']).isdecimal(), 'BASELINE_DATABASE_IDENTITY_UNCONFIRMED')
    expected_domain_count = sum(t['schema'] in DOMAIN and t['rls'] and t['forceRls'] for t in tables)
    require(expected_domain_count == 79 and all(t['rls'] and t['forceRls'] for t in tables if t['schema'] in DOMAIN),
            'BASELINE_TENANT_FENCE_CHANGED')
    indexed = {(t['schema'], t['table']): t['rows'] for t in tables}
    expected = {('proposal', 'projects'): canonical_projects, ('execution', 'runs'): 0}
    expected.update({('vx_provision', name): provisioning_counts[name]
                     for name in ['app_instance', 'provision_seq', 'webhook_delivery']})
    require(len(tables) == len(indexed) and all(indexed.get(table) == rows for table, rows in expected.items()),
            'BASELINE_IMPORTED_DATA_CHANGED')
    return {'databaseSystemId': system['systemIdentifier'], 'domainTablesForceRls': expected_domain_count,
            'tableCount': len(tables), 'totalRows': sum(t['rows'] for t in tables),
            'databaseFingerprint': base.fingerprint(tables), 'executionRuns': indexed[('execution', 'runs')]}


def observe(expected_receipt_sha, expected_revision):
    require(re.fullmatch(r'[a-f0-9]{64}', expected_receipt_sha), 'BASELINE_RECEIPT_REQUIRED')
    payload = runtime.private(CURRENT)
    require(hashlib.sha256(payload).hexdigest() == expected_receipt_sha, 'BASELINE_RECEIPT_CHANGED')
    receipt = json.loads(payload)
    require(receipt['schema'] == 'jadera-readonly-refresh-receipt/1' and receipt['revision'] == expected_revision
            and receipt['routeReady'] and receipt['publicRouteChanged'] and receipt['currentWriterCount'] == 0,
            'BASELINE_PUBLIC_RECEIPT_UNCONFIRMED')
    proof = receipt['sourceProof']
    plan, original, imported, cloud = runtime.input_plan(receipt['image'], receipt['revision'], proof['importReceiptSha256'])
    require(plan['sourceFingerprint'] == proof['sourceFingerprint'] and proof['finalFencedSnapshot'],
            'BASELINE_SOURCE_FENCE_UNCONFIRMED')

    def verify_containers():
        runtime.source_target(original, imported, fenced=True)
        old_readonly = base.inspect('container', route.APP)
        require(old_readonly['State']['Status'] == 'exited' and old_readonly['HostConfig']['RestartPolicy']['Name'] == 'no',
                'BASELINE_PREVIOUS_ROUTE_STILL_RUNNING')
        app = base.inspect('container', refresh.APP)
        route.inspect_app(app, receipt, cloud, runtime.image_references(receipt['image']))
        require(app['State']['Running'], 'BASELINE_READONLY_NOT_RUNNING')
        return app['Id']

    container_id = verify_containers()
    route.verify_public(receipt, refresh.APP)
    final_source = route.source.prove(proof['importReceiptSha256'], proof['archiveSha256'], preview=False)
    require(final_source['sourceFingerprint'] == proof['sourceFingerprint'] and final_source['finalFencedSnapshot'],
            'BASELINE_SOURCE_FENCE_UNCONFIRMED')
    snapshot_args = (imported['canonical']['canonicalProjects'], proof['provisioningCounts'])
    first = snapshot(*snapshot_args)
    second = snapshot(*snapshot_args)
    require(first == second and verify_containers() == container_id, 'BASELINE_TARGET_DRIFT')
    return {'schema': 'jadera-active-recovery-baseline/1',
            'checkedAt': datetime.now(timezone.utc).isoformat(), 'revision': expected_revision,
            'readOnlyReceiptSha256': expected_receipt_sha, 'sourceFingerprint': proof['sourceFingerprint'],
            'sourceFenced': True, 'sameDatabaseInTwoReads': True, 'publicMode': 'read-only',
            'publicAppId': container_id, 'historicalFilesCompared': final_source['comparedFiles'], **first}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--receipt-sha', required=True)
    parser.add_argument('--revision', required=True)
    args = parser.parse_args()
    try:
        print(json.dumps(observe(args.receipt_sha, args.revision)))
    except Exception as error:
        allowed = r'(?:BASELINE|RUNTIME|ROUTE|CANDIDATE)_[A-Z_]+'
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(allowed, str(error)) else 'BASELINE_UNCONFIRMED'
        print(json.dumps({'error': code}))
        raise SystemExit(1)