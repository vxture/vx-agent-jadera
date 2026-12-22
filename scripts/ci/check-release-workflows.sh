#!/usr/bin/env bash
# YAML/expression/reusable-workflow validation. Bash blocks are syntax-tested
# separately in release-contracts.test.py, including the SSH transport wrapper.
set -euo pipefail
version=1.7.12
sha256=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
directory=$(mktemp -d)
trap 'rm -rf -- "$directory"' EXIT
curl -fsSL --retry 3 --connect-timeout 15 --max-time 90 \
  --proto '=https' --proto-redir '=https' --tlsv1.2 \
  "https://github.com/rhysd/actionlint/releases/download/v$version/actionlint_${version}_linux_amd64.tar.gz" \
  -o "$directory/actionlint.tgz"
printf '%s  %s\n' "$sha256" "$directory/actionlint.tgz" | sha256sum -c -
tar -xzf "$directory/actionlint.tgz" -C "$directory" actionlint
"$directory/actionlint" -shellcheck= .github/workflows/deploy.yml \
  .github/workflows/rollback.yml .github/workflows/application-release.yml \
  .github/workflows/build.yml .github/workflows/activate-writer.yml .github/workflows/ci.yml
