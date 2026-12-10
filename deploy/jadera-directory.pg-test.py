"""Real disposable PostgreSQL restore test; synthetic data only, Linux CI."""
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import time
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('migration', Path(__file__).with_name('migrate-jadera-directory.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
name = 'jadera-directory-ci-source'
subprocess.run(['docker', 'pull', 'postgres:16-alpine'], check=True, capture_output=True)
image = subprocess.check_output(['docker', 'image', 'inspect', 'postgres:16-alpine', '--format', '{{.Id}}'], text=True).strip()
subprocess.run(['docker', 'run', '-d', '--name', name, '--network', 'none', '--tmpfs', '/var/lib/postgresql/data:rw',
                '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', image], check=True, capture_output=True)
try:
    for _ in range(60):
        if subprocess.run(['docker', 'exec', name, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], capture_output=True).returncode == 0:
            break
        time.sleep(1)
    else:
        raise RuntimeError('CI source not ready')
    sql = """CREATE ROLE synthetic_svc;
CREATE SCHEMA business;
CREATE TABLE business.files(id integer PRIMARY KEY, tenant text, body text);
INSERT INTO business.files VALUES(1,'tenant-a','Chinese 中文'),(2,'tenant-b','second');
ALTER TABLE business.files ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolated ON business.files USING (tenant = current_setting('app.tenant',true));
GRANT USAGE ON SCHEMA business TO synthetic_svc;
GRANT SELECT ON business.files TO synthetic_svc;
CREATE TABLE business.empty(id integer);
"""
    subprocess.run(['docker', 'exec', '-i', name, 'psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres'], input=sql, text=True, check=True, capture_output=True)
    with tempfile.TemporaryDirectory() as directory, patch.object(m, 'BACKUP', Path(directory)), \
         patch.dict(m.OLD, {'db': name}), patch.dict(m.IMAGES, {'db': image}), patch.object(m, 'DB', 'postgres'):
        before = m.pg_facts(name, 'postgres')
        dump = m.run(['docker', 'exec', name, 'pg_dump', '-Fc', '-U', 'postgres', 'postgres'], binary=True)
        (Path(directory) / 'database.dump').write_bytes(dump)
        restored = m.restore_check()
        assert restored == before, (restored, before)
        assert before['tables'] == 2 and before['rows'] == 2
        subprocess.run(['docker', 'exec', name, 'psql', '-X', '-U', 'postgres', '-c', "UPDATE business.files SET body='changed' WHERE id=1"], check=True, capture_output=True)
        assert m.pg_facts(name, 'postgres')['sha256'] != before['sha256'], 'Same-count content change must be detected'
    print(json.dumps({'realPostgresRestore': True, 'tables': 2, 'rows': 2, 'sameCountCorruptionDetected': True, 'syntheticOnly': True}))
finally:
    subprocess.run(['docker', 'rm', '-f', name], check=True, capture_output=True)
