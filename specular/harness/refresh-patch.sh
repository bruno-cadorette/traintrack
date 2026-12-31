#!/usr/bin/env bash
# After editing emit points in the instrumented checkout: makes them the new patch.
# Refuses if the checkout has changes that are not emit points' files.
set -euo pipefail
HARNESS="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HARNESS/../.checkout}"

# Not part of the instrumentation: the local leaderboard address and the removed results folder.
others="$(git -C "$SRC" diff --name-only -- . ':!src' ':!specular')"
if [ -n "$others" ]; then
  echo "changes outside src, not part of the instrumentation:" >&2
  echo "$others" >&2
  exit 1
fi
git -C "$SRC" diff -- src ':!src/leaderboard/config.ts' > "$HARNESS/patches/instrumentation.patch"
echo "patches/instrumentation.patch: $(grep -c '^+++' "$HARNESS/patches/instrumentation.patch") files"
