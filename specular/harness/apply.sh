#!/usr/bin/env bash
# Instruments a TrainTrack checkout: the patch puts the emit points into the
# app's own source, the copies add the trace module and the scenarios.
#   TRAINTRACK_SRC   the checkout (default: specular/.checkout)
set -euo pipefail
HARNESS="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HARNESS/../.checkout}"

if ! grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts"; then
  echo "refusing: $SRC does not point its leaderboard at 127.0.0.1:18090" >&2
  exit 1
fi

if [ -d "$SRC/src/specular" ]; then
  "$HARNESS/clean.sh"
fi
git -C "$SRC" apply --check "$HARNESS/patches/instrumentation.patch"
git -C "$SRC" apply "$HARNESS/patches/instrumentation.patch"
mkdir -p "$SRC/src/specular" "$SRC/tests/specular"
cp "$HARNESS/src/app/trace.ts" "$SRC/src/specular/trace.ts"
cp -r "$HARNESS/src/tests/." "$SRC/tests/specular/"
cp -r "$HARNESS/src/server" "$SRC/tests/specular/server"
echo "instrumented $SRC"
