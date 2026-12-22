#!/usr/bin/env bash
# Retained alternate-layout fixture. Production application releases enter via
# deploy.yml/application-release.yml and deploy/cloud/deploy-jadera-app.py.
# On-host deployment lifecycle for the jadera production stack. Invoked by CI
# (deploy.yml / rollback.yml) after the image build. Single-stack, prod only
# (ADR-002). worker02 is a data-array box, so a full-stack pull + up -d is fine.
#
#   bash deploy.sh all       # directories -> start -> verify -> prune
#   bash deploy.sh start     # pull image (GHCR primary, ACR fallback) + up -d
#   bash deploy.sh verify    # liveness and product readiness
#   bash deploy.sh prune     # drop release images except the running one
#
# The image tag + registries come from the environment CI sets:
#   IMAGE_REGISTRY / IMAGE_NAMESPACE / IMAGE_TAG (primary = GHCR),
#   FALLBACK_IMAGE_REGISTRY / FALLBACK_IMAGE_NAMESPACE (ACR).
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$DEPLOY_DIR/.." && pwd)"     # /srv/md0/jadera
ENV_FILE="$ROOT/etc/.env"
COMPOSE_FILE="$DEPLOY_DIR/docker-compose.yml"

# CI passes PRODUCT_CODE explicitly; the default keeps a bare on-host run working.
PRODUCT_CODE="${PRODUCT_CODE:-jadera}"
test "$PRODUCT_CODE" = jadera || { echo '[deploy] Only the registered Jadera identity is accepted' >&2; exit 1; }
PRODUCT_CODE_SNAKE="${PRODUCT_CODE//-/_}"
IMAGE_NAME="${PRODUCT_CODE}-app"
PROJECT_NAME="${PRODUCT_CODE}"
# The port the app listens on INSIDE the container. A LITERAL, matching the
# registry allocation and every other product on this host (atlas 3100, runos
# 3120, arda 3230). `verify` reaches it with `docker exec`, so it is the
# container side that matters here, never the published one.
#
# This was briefly read from the environment, and that is exactly how the
# 2026-08-17 deploy came to report a health failure against a container Docker
# had already marked healthy: CI does not export APP_PUBLISH_PORT over SSH, so
# the shell fell back to the default while the container listened on the
# operator .env's value. A constant cannot drift out of step with itself.
APP_CONTAINER_PORT=4070

# The published side, for the log only. If it ever disagrees with what the edge
# proxies to, that is the whole failure mode - so print it rather than leave the
# operator to infer it. Digits only, so quoting, spaces, CRLF and trailing
# comments fall away; last assignment wins, as the file itself means.
published_port() {
  local line=""
  if [ -f "$ENV_FILE" ]; then
    line="$(grep -E '^[[:space:]]*APP_PUBLISH_PORT[[:space:]]*=' "$ENV_FILE" | tail -n 1)"
  fi
  # Digits only, so quoting, spaces, a CRLF ending and a trailing comment all
  # fall away. No sed backreference: this file is copied into other repos, and
  # a backslash escape that survives one editor and not the next is how a
  # working script becomes a silently empty one.
  local v="$(printf '%s' "$line" | grep -oE '[0-9]+' | head -n 1)"
  printf '%s' "${v:-${APP_PUBLISH_PORT:-4070}}"
}
APP_PUBLISHED_PORT="$(published_port)"
# Persistent data lives OUTSIDE the deploy dir (which is rsync --delete'd on every
# deploy) - container-written data is root-owned and would otherwise break the
# next deploy's rsync. Absolute path under the stack root.
DATA_DIR="${DATA_DIR:-$ROOT/data}"

log() { echo "[deploy] $*"; }

compose() {
  PRODUCT_CODE="$PRODUCT_CODE" \
  PRODUCT_CODE_SNAKE="$PRODUCT_CODE_SNAKE" \
  PROJECT_NAME="$PROJECT_NAME" \
  DATA_DIR="$DATA_DIR" \
  APP_ENV_FILE="$ENV_FILE" \
  IMAGE_REGISTRY="${IMAGE_REGISTRY:-ghcr.io}" \
  IMAGE_NAMESPACE="${IMAGE_NAMESPACE:-vxture}" \
  IMAGE_TAG="${IMAGE_TAG:-latest}" \
  docker compose --project-name "$PROJECT_NAME" --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}

cmd_environment() {
  test -f "$ENV_FILE" || { log "missing $ENV_FILE"; exit 1; }
  test -f "$COMPOSE_FILE" || { log "missing $COMPOSE_FILE"; exit 1; }
  python3 "$DEPLOY_DIR/cloud/check-deploy-environment.py" "$ENV_FILE"
  log "environment OK ($ROOT; container :${APP_CONTAINER_PORT}, published :${APP_PUBLISHED_PORT})"
}

cmd_directories() {
  cmd_environment
  mkdir -p "$DATA_DIR/redis" "$DATA_DIR/db"
  log "directories ready ($DATA_DIR)"
}

cmd_start() {
  cmd_environment
  local reg="${IMAGE_REGISTRY:-ghcr.io}" ns="${IMAGE_NAMESPACE:-vxture}" tag="${IMAGE_TAG:-latest}"
  local primary="${reg}/${ns}/${IMAGE_NAME}:${tag}"
  log "pulling ${primary}"
  if ! timeout --kill-after=10s 180 docker pull "$primary"; then
    local fb="${FALLBACK_IMAGE_REGISTRY:-}/${FALLBACK_IMAGE_NAMESPACE:-}/${IMAGE_NAME}:${tag}"
    log "primary pull failed or timed out; trying fallback ${fb}"
    timeout --kill-after=10s 600 docker pull "$fb"
    docker tag "$fb" "$primary"
  fi
  # Only an already-migrated cloud target may reach Compose.
  timeout --kill-after=10s 120 env \
    PRODUCT_CODE="$PRODUCT_CODE" PRODUCT_CODE_SNAKE="$PRODUCT_CODE_SNAKE" \
    PROJECT_NAME="$PROJECT_NAME" DATA_DIR="$DATA_DIR" APP_ENV_FILE="$ENV_FILE" \
    IMAGE_REGISTRY="$reg" IMAGE_NAMESPACE="$ns" IMAGE_TAG="$tag" \
    docker compose --project-name "$PROJECT_NAME" --env-file "$ENV_FILE" -f "$COMPOSE_FILE" pull redis db || true
  compose up -d
  log "started"
}

cmd_verify() {
  local tries=0
  until [ "$tries" -ge 20 ]; do
    if docker exec "${PROJECT_NAME}-app" node -e "require('http').get('http://127.0.0.1:${APP_CONTAINER_PORT}/api/health',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))" >/dev/null 2>&1 &&
       docker exec "${PROJECT_NAME}-app" node -e "require('http').get('http://127.0.0.1:${APP_CONTAINER_PORT}/api/ready',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))" >/dev/null 2>&1; then
      log "verify OK (health and readiness 200 on container :${APP_CONTAINER_PORT}, published :${APP_PUBLISHED_PORT})"
      return 0
    fi
    tries=$((tries + 1))
    sleep 3
  done
  log "verify FAILED: health or readiness unavailable on container :${APP_CONTAINER_PORT} (published :${APP_PUBLISHED_PORT})"
  compose ps
  exit 1
}

cmd_prune() {
  # Keep only the image the RUNNING app container uses (owner decision
  # 2026-09-01: release images are ~330MB each and accumulate one per tag).
  # Runs after verify in `all`, so a deploy that failed verification never
  # prunes. Rollback is unaffected: rollback.yml re-pulls any historical tag
  # from the registry with CI credentials. Matches both the GHCR primary and
  # the ACR fallback alias (same trailing /<product>-app name).
  local keep_id
  keep_id="$(docker inspect --format '{{.Image}}' "${PROJECT_NAME}-app" 2>/dev/null || true)"
  if [ -z "$keep_id" ]; then
    log "prune skipped (no running app container)"
    return 0
  fi
  local pruned=0 ref id
  while IFS= read -r ref; do
    [ -n "$ref" ] || continue
    id="$(docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null || true)"
    if [ -n "$id" ] && [ "$id" != "$keep_id" ]; then
      if docker rmi "$ref" >/dev/null 2>&1; then
        pruned=$((pruned + 1))
        log "pruned ${ref}"
      fi
    fi
  done < <(docker images --format '{{.Repository}}:{{.Tag}}' | grep -E "/${IMAGE_NAME}:" || true)
  log "prune done (${pruned} old image(s) removed; kept the running one)"
}

cmd_all() {
  cmd_environment
  cmd_directories
  cmd_start
  cmd_verify
  cmd_prune
}

case "${1:-}" in
  all)         cmd_all ;;
  environment) cmd_environment ;;
  directories) cmd_directories ;;
  start)       cmd_start ;;
  verify)      cmd_verify ;;
  prune)       cmd_prune ;;
  *) echo "usage: bash deploy.sh {all|environment|directories|start|verify|prune}"; exit 1 ;;
esac
