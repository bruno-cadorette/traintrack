#!/usr/bin/env bash
# MC-15 reproduction: the whole app under jest, then the shipped web build in Chrome.
# The two parts are independent and run side by side (about 15 s once built).
# Usage: bash test_bugMC-15_run.sh [checkout with node_modules] [web export dir]
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(cd "$HERE/.." && pwd)/confirmation/MC-15"
SRC="$(cd "${1:-$HERE/../.checkout}" && pwd)"
WEB="${2:-$WORK/web}"
NAME=test_bugMC-15_stale_archive_day.test.tsx
TMP="$(mktemp -d)"
trap 'rm -f "$SRC/tests/$NAME"; rm -rf "$TMP"' EXIT
[ -d "$SRC/node_modules" ] || { echo "run npm ci in $SRC first" >&2; exit 2; }
cd "$SRC"
echo "checkout $(git rev-parse --short HEAD), changed product files: $(git status --short -- src App.tsx | wc -l)"
if [ ! -f "$WEB/index.html" ]; then
  EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1 timeout 5m npx expo export --platform web --output-dir "$WEB" > "$TMP/build.log" 2>&1 || { cat "$TMP/build.log"; exit 2; }
fi
cp "$HERE/$NAME" "tests/$NAME"
TZ=America/Toronto timeout 2m npx jest --maxWorkers=2 "tests/$NAME" > "$TMP/jest.log" 2>&1 & JEST=$!
timeout 2m node "$HERE/test_bugMC-15_browser.mjs" "$WEB" "$WORK/shots" > "$TMP/browser.log" 2>&1 & BROWSER=$!
wait $JEST; A=$?
wait $BROWSER; B=$?
echo; echo "=== jest, whole app (exit $A)"; cat "$TMP/jest.log"
echo; echo "=== Chrome, web build (exit $B)"; cat "$TMP/browser.log"
[ $A -eq 0 ] && [ $B -eq 0 ]
