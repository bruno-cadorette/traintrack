#!/usr/bin/env bash
# Runs the MC-7 reproduction against a TrainTrack checkout, unmodified.
#   TRAINTRACK_SRC   the checkout (default: specular/.checkout, see prepare.sh)
#   NODE_MODULES     its installed dependencies (default: the source repo's)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
NODE_MODULES="${NODE_MODULES:-$HERE/../../node_modules}"
SRC="$(cd "$SRC" && pwd)"
NAME=test_bugMC-7_remount_loses_change.test.tsx

grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" \
  || { echo "refusing: the leaderboard of $SRC is not 127.0.0.1:18090" >&2; exit 1; }

cleanup() {
  rm -f "$SRC/tests/$NAME" "$SRC/jest.mc7.config.js"
  if [ -n "${LINKED:-}" ]; then rm -f "$SRC/node_modules"; fi
}
trap cleanup EXIT
if [ ! -e "$SRC/node_modules" ]; then
  ln -s "$NODE_MODULES" "$SRC/node_modules"
  LINKED=1
fi
cp "$HERE/$NAME" "$SRC/tests/$NAME"
cat > "$SRC/jest.mc7.config.js" <<'J'
module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android', testTimeout: 120000 };
J

cd "$SRC"
echo "source: $(git rev-parse --short HEAD), changed app files: $(git status --porcelain -- src App.tsx index.ts | wc -l)"
# Two independent halves, side by side: the real app, and the provider alone.
LOGS="$(mktemp -d)"
part() {
  timeout 5m node node_modules/jest/bin/jest.js --config jest.mc7.config.js --runInBand \
    --runTestsByPath "tests/$NAME" -t "$2" >"$LOGS/$1" 2>&1
}
part app 'the real app' & APP=$!
part provider 'ProgressProvider alone' & PROVIDER=$!
STATUS=0
wait "$APP" || STATUS=1
wait "$PROVIDER" || STATUS=1
cat "$LOGS/app" "$LOGS/provider"
rm -rf "$LOGS"
exit "$STATUS"
