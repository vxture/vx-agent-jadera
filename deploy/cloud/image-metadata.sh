#!/usr/bin/env bash
# One exact source, legal immutable tags; a branch name is never an image tag.
set -euo pipefail
[[ "${PASSED_SHA:?}" =~ ^[a-f0-9]{40}$ ]]
if [ "${REF_TYPE:?}" = tag ]; then
  [[ "${REF_NAME:?}" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
  stage=production
  tag="$REF_NAME"
  immutable="sha-${PASSED_SHA::7}"
else
  test "$REF_TYPE" = branch
  stage=dev
  tag="candidate-$PASSED_SHA"
  immutable="sha-${PASSED_SHA::7}-dev"
fi
printf 'image_tag=%s\nref_tag=%s\nstage=%s\n' "$immutable" "$tag" "$stage"
