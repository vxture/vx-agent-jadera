#!/usr/bin/env bash
# Shared exact-source guard for regular releases, migration and schema operators.
set -euo pipefail
exec python3 "$(dirname "$0")/verify-release-source.py"
