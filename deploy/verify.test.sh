#!/usr/bin/env bash
# @package @jadera/app
# @layer Infrastructure
# @category test
# @author AI-Generated
# @date 2026-11-24
# Verify the deploy gate against controlled responses without Docker or a host.
set -euo pipefail
source_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
stage="$(mktemp -d -t jadera-verify.XXXXXXXX)"
cleanup() {
  case "$stage" in */jadera-verify.*) rm -rf -- "$stage" ;; *) exit 1 ;; esac
}
trap cleanup EXIT
mkdir -p "$stage/deploy/cloud" "$stage/deploy/database" "$stage/etc" "$stage/bin"
cp "$source_root/deploy/deploy.sh" "$stage/deploy/deploy.sh"
cp "$source_root/deploy/cloud/check-deploy-environment.py" "$source_root/deploy/cloud/check-host-identity.py" "$stage/deploy/cloud/"
cp -R "$source_root/deploy/database/ddl" "$stage/deploy/database/ddl"
printf 'APP_PUBLISH_PORT=4070\n' > "$stage/etc/.env"
printf 'services: {}\n' > "$stage/deploy/docker-compose.yml"
cat > "$stage/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$JADERA_VERIFY_LOG"
case "$*" in
  *'/api/health'*) test "$JADERA_VERIFY_HEALTH" = ok ;;
  *'/api/ready'*) test "$JADERA_VERIFY_READY" = ok ;;
  *'compose '*) exit 0 ;;
  *) echo 'Unexpected Docker operation' >&2; exit 99 ;;
esac
DOCKER
printf '#!/usr/bin/env bash\nexit 0\n' > "$stage/bin/sleep"
chmod +x "$stage/bin/docker" "$stage/bin/sleep"
export PATH="$stage/bin:$PATH" JADERA_VERIFY_LOG="$stage/calls"
export JADERA_VERIFY_HEALTH=ok JADERA_VERIFY_READY=ok
if PRODUCT_CODE=bidproposal bash "$stage/deploy/deploy.sh" verify > "$stage/output" 2>&1; then
  echo 'Retired environment identity incorrectly reached deployment' >&2; exit 1
fi
test ! -s "$stage/calls"
bash "$stage/deploy/deploy.sh" verify > "$stage/output"
grep -q 'verify OK (health and readiness 200' "$stage/output"
grep -q '/api/ready' "$stage/calls"
export JADERA_VERIFY_READY=fail
if bash "$stage/deploy/deploy.sh" verify > "$stage/output"; then
  echo 'Liveness incorrectly masked a failed readiness check' >&2; exit 1
fi
grep -q 'verify FAILED' "$stage/output"
! grep -q 'verify OK' "$stage/output"
export JADERA_VERIFY_HEALTH=fail JADERA_VERIFY_READY=ok
: > "$stage/calls"
if bash "$stage/deploy/deploy.sh" verify > "$stage/output"; then
  echo 'A failed liveness check passed verification' >&2; exit 1
fi
! grep -q '/api/ready' "$stage/calls"
echo 'Jadera deployment readiness gate: 3 scenarios passed'

# A stalled primary registry must reach the fallback, and two failed registries
# must never recreate the serving stack. The mock timeout returns immediately.
cat > "$stage/etc/.env" <<'ENV'
APP_PUBLISH_PORT=4070
JADERA_CLOUD_CLIENT_ID=jadera
JADERA_CLOUD_PRODUCT_ID=0b08ade1-a81b-4a82-b70f-99ca90df077f
JADERA_CLOUD_ORIGIN=https://jadera.ruyin.work
JADERA_CLOUD_REDIS_URL=redis://jadera-redis:6379
JADERA_CLOUD_DATABASE_URL=postgresql://jadera_svc:synthetic-only@jadera-db:5432/vxturebiz_jadera_prod
ENV
chmod 600 "$stage/etc/.env"
cp "$stage/etc/.env" "$stage/etc/valid.env"
export JADERA_VERIFY_DDL_RECEIPT="$stage/ddl.json"
python3 - "$source_root/deploy/database/ddl" "$JADERA_VERIFY_DDL_RECEIPT" <<'PY'
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1])
files=[root/name for name in ['00_baseline.sql','97_service_role.sql','98_column_locks.sql']]+sorted((root/'incr').glob('*.sql'))
Path(sys.argv[2]).write_text(json.dumps([{'name':str(p.relative_to(root)),'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'status':'applied'} for p in files]))
PY
cat > "$stage/bin/timeout" <<'TIMEOUT'
#!/usr/bin/env bash
printf 'timeout %s\n' "$*" >> "$JADERA_VERIFY_LOG"
shift 2
exec "$@"
TIMEOUT
cat > "$stage/bin/docker" <<'DOCKER'
#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "$JADERA_VERIFY_LOG"
case "$*" in
  'exec jadera-db psql '*)
    if [[ "$*" == *'json_agg'* ]]; then cat "$JADERA_VERIFY_DDL_RECEIPT";
    elif [ "${JADERA_VERIFY_MIGRATED:-yes}" = yes ]; then printf '%s\n' '{"database":"vxturebiz_jadera_prod","serviceRole":1,"oldRoles":0,"ddlReady":true}';
    else printf '%s\n' '{"database":"vxturebiz_jadera_prod","serviceRole":0,"oldRoles":1,"ddlReady":false}'; fi ;;
  'pull ghcr.io/vxture/jadera-app:sha-test') exit "$JADERA_PRIMARY_EXIT" ;;
  'pull backup.test/vxture/jadera-app:sha-test') exit "$JADERA_FALLBACK_EXIT" ;;
  'tag '*) exit 0 ;;
  'compose '*) exit 0 ;;
  *) echo 'Unexpected Docker operation' >&2; exit 99 ;;
esac
DOCKER
chmod +x "$stage/bin/timeout" "$stage/bin/docker"
export IMAGE_TAG=sha-test FALLBACK_IMAGE_REGISTRY=backup.test FALLBACK_IMAGE_NAMESPACE=vxture
export JADERA_PRIMARY_EXIT=0 JADERA_FALLBACK_EXIT=0
: > "$JADERA_VERIFY_LOG"
printf 'OIDC_CLIENT_ID=bidproposal\n' >> "$stage/etc/.env"
if bash "$stage/deploy/deploy.sh" start > "$stage/output"; then
  echo 'Old runtime configuration reached a regular release' >&2; exit 1
fi
[[ ! -s "$JADERA_VERIFY_LOG" ]]
cp "$stage/etc/valid.env" "$stage/etc/.env"
export JADERA_VERIFY_MIGRATED=no
if bash "$stage/deploy/deploy.sh" start > "$stage/output"; then
  echo 'Source database reached a regular release' >&2; exit 1
fi
! grep -q 'docker pull\| up -d' "$JADERA_VERIFY_LOG"
export JADERA_VERIFY_MIGRATED=yes
: > "$JADERA_VERIFY_LOG"
bash "$stage/deploy/deploy.sh" start > "$stage/output"
grep -q 'timeout --kill-after=10s 180 docker pull ghcr.io/' "$JADERA_VERIFY_LOG"
! grep -q 'docker pull backup.test' "$JADERA_VERIFY_LOG"
grep -q ' up -d' "$JADERA_VERIFY_LOG"
export JADERA_PRIMARY_EXIT=124
: > "$JADERA_VERIFY_LOG"
bash "$stage/deploy/deploy.sh" start > "$stage/output"
grep -q 'timeout --kill-after=10s 600 docker pull backup.test/' "$JADERA_VERIFY_LOG"
grep -q 'docker tag backup.test/' "$JADERA_VERIFY_LOG"
grep -q ' up -d' "$JADERA_VERIFY_LOG"
export JADERA_FALLBACK_EXIT=1
: > "$JADERA_VERIFY_LOG"
if bash "$stage/deploy/deploy.sh" start > "$stage/output"; then
  echo 'Two failed registry pulls incorrectly passed deployment' >&2; exit 1
fi
! grep -q ' up -d' "$JADERA_VERIFY_LOG"
echo 'Jadera deployment image pull: primary success, timeout fallback, double failure passed'
