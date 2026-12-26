#!/usr/bin/env bash
# Runs test_bugMC-2_replay_erases_today.test.tsx inside a TrainTrack checkout.
#   $1            checkout (default: specular/.checkout, see prepare.sh)
#   $2            only the tests whose name matches, e.g. "MC-2" or "control" (default: both)
#   NODE_MODULES  installed dependencies for the same package-lock.json
# The source is not modified; the copied test and the config are removed at the
# end. File names are per process, so two runs can share a checkout.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "${1:-$HERE/../.checkout}" && pwd)"
FILTER="${2:-}"
NODE_MODULES="${NODE_MODULES:-$HERE/../../node_modules}"
TEST="test_bugMC-2_replay_erases_today.$$.test.tsx"
CONFIG="$SRC/jest.mc2.$$.config.js"

grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" || {
  echo "refusing: the leaderboard of $SRC is not 127.0.0.1:18090" >&2; exit 1; }
# Hard links: same files, no second copy on disk.
[ -d "$SRC/node_modules" ] || cp -al "$NODE_MODULES" "$SRC/node_modules"

trap 'rm -f "$SRC/tests/$TEST" "$CONFIG"' EXIT
cp "$HERE/test_bugMC-2_replay_erases_today.test.tsx" "$SRC/tests/$TEST"
# The project's own config, for Android (the back key).
echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android', testTimeout: 60000 };" > "$CONFIG"

cd "$SRC"
timeout 2m npx jest --config "$CONFIG" --runInBand --silent -t "$FILTER" "tests/$TEST" 2>&1
