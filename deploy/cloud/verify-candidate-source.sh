#!/usr/bin/env bash
# A control-script repair may resume an unchanged, already-journaled runtime.
# It must not silently change the runtime or apply DDL from a different tree.
set -euo pipefail
[[ "${GITHUB_SHA:?execution source required}" =~ ^[a-f0-9]{40}$ ]]
[[ "${CANDIDATE_REVISION:?runtime source required}" =~ ^[a-f0-9]{40}$ ]]
test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
git merge-base --is-ancestor "$CANDIDATE_REVISION" "$GITHUB_SHA"
test "$(git rev-parse "$CANDIDATE_REVISION:deploy/database")" = "$(git rev-parse "$GITHUB_SHA:deploy/database")"
for revision in $(printf '%s\n' "$GITHUB_SHA" "$CANDIDATE_REVISION" | sort -u); do
  checks="$(gh api --paginate "repos/${GITHUB_REPOSITORY:?}/commits/$revision/check-runs?per_page=100" --jq '.check_runs[] | [.name,.conclusion] | @tsv')"
  for check in quality-gate build test-coverage audit gitleaks independent-cloud-image; do
    grep -Fxq "$(printf '%s\tsuccess' "$check")" <<< "$checks"
  done
done
