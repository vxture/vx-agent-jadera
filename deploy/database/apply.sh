#!/usr/bin/env bash
# Run only from the existing reviewer-gated db-init workflow. No startup DDL.
set -euo pipefail
DDL="${JADERA_DDL_DIR:?exact checked-out DDL required}"
ACTION="${JADERA_DDL_ACTION:?apply or verify required}"
CONT=jadera-db
DB=vxturebiz_jadera_prod
ENV_FILE=/srv/md0/jadera/etc/.env
TARGET="${JADERA_DDL_TARGET:-active}"
if [ "$TARGET" = candidate ]; then
  CONT=jadera-candidate-db
  ENV_FILE=/srv/md0/jadera/candidate/etc/cloud.env
  [[ "${JADERA_CANDIDATE_PLAN_HASH:?candidate plan required}" =~ ^[a-f0-9]{64}$ ]] || exit 1
  test "$(docker inspect -f '{{index .Config.Labels "vxture.jadera.target"}}' "$CONT")" = candidate
  test "$(docker inspect -f '{{index .Config.Labels "vxture.jadera.plan"}}' "$CONT")" = "$JADERA_CANDIDATE_PLAN_HASH"
  test "$(docker inspect -f '{{index .Config.Labels "vxture.jadera.source-db"}}' "$CONT")" = "$(docker inspect -f '{{.Id}}' jadera-db)"
  test "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Source}}{{end}}{{end}}' "$CONT")" = /srv/md0/jadera/candidate/data/db
  test "$(docker inspect -f '{{.Id}}' "$CONT")" != "$(docker inspect -f '{{.Id}}' jadera-db)"
  source_instance="$(docker exec -i jadera-db psql -U postgres -d postgres -X -At -v ON_ERROR_STOP=1 -c 'SELECT system_identifier FROM pg_control_system()')"
  target_instance="$(docker exec -i "$CONT" psql -U postgres -d postgres -X -At -v ON_ERROR_STOP=1 -c 'SELECT system_identifier FROM pg_control_system()')"
  [[ "$source_instance" =~ ^[0-9]+$ && "$target_instance" =~ ^[0-9]+$ ]] || exit 1
  test "$source_instance" != "$target_instance" || { echo 'Candidate must use an independent PostgreSQL instance'; exit 1; }
else
  test "$TARGET" = active
fi
run() { docker exec -i "$CONT" psql -U postgres -d "$DB" -X -v ON_ERROR_STOP=1 "$@"; }
if [ "$ACTION" = verify ]; then
  test -n "$(run -At -c "SELECT to_regclass('jadera_migration.ddl_journal')")"
  for file in "$DDL/00_baseline.sql" "$DDL/97_service_role.sql" "$DDL/98_column_locks.sql" "$DDL"/incr/*.sql; do
    name="${file#"$DDL/"}"
    [[ "$name" =~ ^[a-zA-Z0-9_./-]+$ ]] || exit 1
    sum="$(sha256sum "$file" | cut -d ' ' -f1)"
    previous="$(run -At -c "SELECT sha256 || ':' || status FROM jadera_migration.ddl_journal WHERE file_name='$name'")"
    test "$previous" = "$sum:applied" || { echo 'DDL verification requires exact applied checksums'; exit 1; }
  done
  run -c "SELECT rolname,rolcanlogin,rolsuper,rolbypassrls FROM pg_roles WHERE rolname IN ('jadera_svc','jadera_domain_owner');"
  run -c "SELECT table_schema,table_name FROM information_schema.tables WHERE table_schema IN ('proposal','document','execution') ORDER BY 1,2;"
  exit 0
fi
test "$ACTION" = apply
exec 9>/tmp/jadera-ddl.lock
flock -n 9 || { echo 'Another Jadera DDL operation owns the lock'; exit 1; }
writer=jadera-app
if [ "$TARGET" = candidate ]; then writer=jadera-candidate-app; fi
test -z "$(docker ps --filter name="^${writer}$" --format '{{.Names}}')" || { echo 'Stop the Jadera writer before reviewed DDL'; exit 1; }
test -r "$ENV_FILE"
test -r "$DDL/00_baseline.sql"
[[ "${JADERA_SOURCE_REVISION:?}" =~ ^[a-f0-9]{40}$ ]] || exit 1
shopt -s nullglob
increments=("$DDL"/incr/*.sql)
test "${#increments[@]}" = "${JADERA_EXPECTED_INCREMENTS:?increment count required}"
existing="$(run -At -c "SELECT to_regclass('jadera_migration.ddl_journal') IS NOT NULL")"
if [ "$existing" != t ]; then
  domains="$(run -At -c "SELECT count(*) FROM information_schema.tables WHERE table_schema IN ('proposal','document','execution')")"
  test "$domains" = 0 || { echo 'Existing domain schema requires a reviewed checksum-adoption receipt'; exit 1; }
fi
run <<'SQL'
CREATE SCHEMA IF NOT EXISTS jadera_migration;
REVOKE ALL ON SCHEMA jadera_migration FROM PUBLIC;
CREATE TABLE IF NOT EXISTS jadera_migration.ddl_journal (
  file_name text PRIMARY KEY, sha256 varchar(64) NOT NULL,
  source_revision varchar(40) NOT NULL,
  status varchar(16) NOT NULL CHECK (status IN ('started','applied')),
  started_at timestamptz NOT NULL DEFAULT now(), applied_at timestamptz
);
REVOKE ALL ON jadera_migration.ddl_journal FROM PUBLIC;
SQL
apply_file() {
  local file="$1" name sum previous
  name="${file#"$DDL/"}"
  [[ "$name" =~ ^[a-zA-Z0-9_./-]+$ ]] || exit 1
  sum="$(sha256sum "$file" | cut -d ' ' -f1)"
  previous="$(run -At -c "SELECT sha256 || ':' || status FROM jadera_migration.ddl_journal WHERE file_name='$name'")"
  if [ -n "$previous" ]; then
    test "$previous" = "$sum:applied" || { echo "Changed or interrupted DDL requires reviewed recovery: $name"; exit 1; }
    return
  fi
  echo "[jadera-db] apply $name"
  # Historical files have their own transaction boundaries. Record intent FIRST:
  # a crash between DDL commit and receipt must stop, never replay retired roles.
  run -c "INSERT INTO jadera_migration.ddl_journal(file_name,sha256,source_revision,status) VALUES('$name','$sum','${JADERA_SOURCE_REVISION:?source pin required}','started')" >/dev/null
  run < "$file"
  run -c "UPDATE jadera_migration.ddl_journal SET status='applied',applied_at=now() WHERE file_name='$name' AND sha256='$sum' AND status='started'" >/dev/null
}
for f in "$DDL/00_baseline.sql" "$DDL/97_service_role.sql" "$DDL/98_column_locks.sql"; do apply_file "$f"; done
applied=0
for f in "$DDL"/incr/*.sql; do
  apply_file "$f"
  applied=$((applied+1))
done
test "$applied" = "${JADERA_EXPECTED_INCREMENTS:?increment count required}"
run -c "REVOKE ALL ON jadera_migration.ddl_journal FROM jadera_svc" >/dev/null
# Fresh installs use the already-provisioned protected password. Existing roles
# keep their password; this workflow never generates or rotates credentials.
has_password="$(run -At -c "SELECT rolpassword IS NOT NULL FROM pg_authid WHERE rolname='jadera_svc'")"
if [ "$has_password" != t ]; then
  python3 - "$ENV_FILE" <<'PY' | run >/dev/null
import sys,urllib.parse
from pathlib import Path
values={}
for line in Path(sys.argv[1]).read_text().splitlines():
    if '=' in line and not line.lstrip().startswith('#'):
        k,v=line.split('=',1);values[k.strip()]=v.strip().strip('"').strip("'")
url=urllib.parse.urlsplit(values.get('JADERA_CLOUD_DATABASE_URL',''))
if url.username!='jadera_svc' or not url.password or url.path!='/vxturebiz_jadera_prod':
    raise SystemExit('Protected Jadera service credential is required')
password=urllib.parse.unquote(url.password).replace("'","''")
print("ALTER ROLE jadera_svc PASSWORD '"+password+"';")
PY
fi
echo '[jadera-db] exact DDL applied; existing runtime identity preserved'
