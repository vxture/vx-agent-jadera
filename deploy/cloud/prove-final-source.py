"""Read-only comparison of source business data against the pinned import."""
import hashlib
import importlib.util
import json
from datetime import datetime, timezone
from pathlib import Path
import re
import sys

spec = importlib.util.spec_from_file_location('candidate_import', Path(__file__).with_name('stage-candidate-import.py'))
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


def prove(receipt_sha, archive_sha, *, preview):
    require = candidate.require
    require(all(re.fullmatch(r'[a-f0-9]{64}', value) for value in [receipt_sha, archive_sha]), 'CANDIDATE_IMPORT_FIXED_ARGUMENTS_REQUIRED')
    root = candidate.ROOT
    require(root.resolve() == root and root.is_dir() and root.stat().st_mode & 0o077 == 0, 'CANDIDATE_IMPORT_INPUT_CHANGED')

    def private_path(relative, limit):
        file = root / relative
        require(file.resolve() == file and file.is_file() and file.stat().st_mode & 0o077 == 0 and file.stat().st_size <= limit, 'CANDIDATE_IMPORT_INPUT_CHANGED')
        return file

    receipt_bytes = private_path('import/receipt.json', 1024 * 1024).read_bytes()
    require(hashlib.sha256(receipt_bytes).hexdigest() == receipt_sha, 'CANDIDATE_IMPORT_INPUT_CHANGED')
    receipt = json.loads(receipt_bytes)
    require(receipt.get('schema') == 'jadera-candidate-import-receipt/1' and receipt.get('automaticDispatch') is False and receipt.get('finalFencedSnapshot') is False, 'CANDIDATE_IMPORT_PLAN_CHANGED')
    values, plan, source = candidate.read_inputs(archive_sha, receipt['planHash'])
    require(receipt.get('sourceFingerprint') == plan['sourceFingerprint'], 'CANDIDATE_IMPORT_PLAN_CHANGED')
    c3 = json.loads(values[candidate.C3_FILE])
    counts = {}
    for container in source['containers']:
        for task in container['rows']['task_instances']:
            state = json.loads(task['data']).get('state')
            require(state in ['completed', 'failed', 'cancelled'], 'CANDIDATE_IMPORT_SOURCE_TASK_OPEN')
            counts[state] = counts.get(state, 0) + 1

    def source_connections():
        original = json.loads(private_path('plan.json', 1024 * 1024).read_bytes())
        database = json.loads(candidate.call(['docker', 'inspect', 'jadera-db']))[0]
        require(database['Id'] == original['source']['ids']['db'] and database['State']['Running'], 'CANDIDATE_IMPORT_SOURCE_CHANGED')
        query = "SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'"
        command = ['docker', 'exec', 'jadera-db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_bidproposal_prod', '-Atc', query]
        return int(candidate.call(command).strip())

    before = source_connections()
    if not preview:
        require(before == 0, 'CANDIDATE_IMPORT_SOURCE_DATABASE_BUSY')
    app_id = candidate.observe_source(plan, source, c3, fenced=not preview)
    after = source_connections()
    if not preview:
        require(after == 0, 'CANDIDATE_IMPORT_SOURCE_DATABASE_BUSY')
    return {'schema': 'jadera-final-source-comparison/1', 'checkedAt': datetime.now(timezone.utc).isoformat(),
            'sourceApp': app_id, 'sourceFingerprint': source['sourceFingerprint'], 'importReceiptSha256': receipt_sha, 'archiveSha256': archive_sha,
            'comparedFiles': len(source['sourceFiles']), 'provisioningCounts': {name: len(rows) for name, rows in c3['rows'].items()},
            'taskStates': counts, 'sourceDatabaseConnections': after, 'sourceMatchesImportedSnapshot': True,
            'finalFencedSnapshot': not preview, 'publicRouteChanged': False}


if __name__ == '__main__':
    try:
        candidate.require(len(sys.argv) == 4 and sys.argv[1] in ('--preview', '--fenced'), 'CANDIDATE_IMPORT_FIXED_ARGUMENTS_REQUIRED')
        print(json.dumps(prove(sys.argv[2], sys.argv[3], preview=sys.argv[1] == '--preview')))
    except Exception as error:
        code = str(error) if isinstance(error, ValueError) and re.fullmatch(r'CANDIDATE_IMPORT_[A-Z_]+', str(error)) else 'CANDIDATE_IMPORT_SOURCE_UNCONFIRMED'
        print(json.dumps({'sourceMatchesImportedSnapshot': False, 'code': code, 'finalFencedSnapshot': False, 'publicRouteChanged': False}))
        sys.exit(1)
