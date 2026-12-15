"""Regular releases may upgrade a migrated cloud target, never create it.

Data import, source fencing and canonical target selection belong to the
reviewed cutover. This read-only guard runs BEFORE image pulls/Compose writes.
"""
import importlib.util
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from urllib.parse import urlsplit

spec = importlib.util.spec_from_file_location('host_identity', Path(__file__).with_name('check-host-identity.py'))
identity = importlib.util.module_from_spec(spec)
spec.loader.exec_module(identity)


def checksums():
    ddl = Path(__file__).resolve().parents[1] / 'database/ddl'
    files = [ddl / name for name in ['00_baseline.sql', '97_service_role.sql', '98_column_locks.sql']]
    files += sorted((ddl / 'incr').glob('*.sql'))
    if len(files) < 4:
        raise ValueError('DDL_MANIFEST_REQUIRED')
    return {str(file.relative_to(ddl)): hashlib.sha256(file.read_bytes()).hexdigest() for file in files}


def verify(file, query):
    values = identity.inspect_file(file)
    expected = {'JADERA_CLOUD_CLIENT_ID': 'jadera', 'JADERA_CLOUD_PRODUCT_ID': identity.PRODUCT,
                'JADERA_CLOUD_ORIGIN': 'https://jadera.ruyin.work', 'JADERA_CLOUD_REDIS_URL': 'redis://jadera-redis:6379'}
    if any(values.get(k) != v for k, v in expected.items()) or any(identity.RETIRED.search(k) or identity.RETIRED.search(v) or k in identity.LEGACY_KEYS for k, v in values.items()):
        raise ValueError('CLOUD_CONFIGURATION_REQUIRED')
    url = urlsplit(values.get('JADERA_CLOUD_DATABASE_URL', ''))
    if url.scheme not in ['postgres', 'postgresql'] or url.username != 'jadera_svc' or url.hostname != 'jadera-db' or url.port != 5432 or url.path != '/vxturebiz_jadera_prod' or not url.password or url.query or url.fragment:
        raise ValueError('CLOUD_DATABASE_REQUIRED')
    result = query()
    if {k: v for k, v in result.items() if k != 'ddl'} != {'database': 'vxturebiz_jadera_prod', 'serviceRole': 1, 'oldRoles': 0, 'ddlReady': True}:
        raise ValueError('MIGRATED_TARGET_REQUIRED')
    applied = result.get('ddl')
    if not isinstance(applied, list) or any(row.get('status') != 'applied' for row in applied) or len({row['name'] for row in applied}) != len(applied) or {row['name']: row['sha256'] for row in applied} != checksums():
        raise ValueError('EXACT_DDL_REQUIRED')
    return {'ready': True, 'product': 'jadera', 'readOnly': True, 'schemaApplied': False}


def query():
    sql = """SELECT json_build_object('database',current_database(),
      'serviceRole',(SELECT count(*) FROM pg_roles WHERE rolname='jadera_svc' AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls),
      'oldRoles',(SELECT count(*) FROM pg_roles WHERE rolname ~ '^bidproposal'),
      'ddlReady',to_regclass('jadera_migration.ddl_journal') IS NOT NULL)"""
    result = subprocess.run(['docker', 'exec', 'jadera-db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-At', '-c', sql], capture_output=True, text=True, timeout=15)
    if result.returncode:
        raise ValueError('MIGRATED_TARGET_UNCONFIRMED')
    value = json.loads(result.stdout)
    if not value.get('ddlReady'):
        raise ValueError('MIGRATED_TARGET_UNCONFIRMED')
    receipt = subprocess.run(['docker', 'exec', 'jadera-db', 'psql', '-X', '-U', 'postgres', '-d', 'vxturebiz_jadera_prod', '-At', '-c', "SELECT coalesce(json_agg(json_build_object('name',file_name,'sha256',sha256,'status',status)),'[]'::json) FROM jadera_migration.ddl_journal"], capture_output=True, text=True, timeout=15)
    if receipt.returncode:
        raise ValueError('EXACT_DDL_UNCONFIRMED')
    return {**value, 'ddl': json.loads(receipt.stdout)}


if __name__ == '__main__':
    try:
        if len(sys.argv) != 2:
            raise ValueError('CONTROLLED_FILE_REQUIRED')
        print(json.dumps(verify(Path(sys.argv[1]), query)))
    except Exception:
        print(json.dumps({'ready': False, 'code': 'CLOUD_MIGRATION_REQUIRED', 'readOnly': True}))
        raise SystemExit(1)
