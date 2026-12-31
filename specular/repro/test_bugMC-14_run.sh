#!/usr/bin/env bash
# Runs the MC-14 reproduction against an unmodified TrainTrack checkout.
#   test_bugMC-14_run.sh [checkout]     DEPS: a checkout with node_modules
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/../.checkout}"
DEPS="${DEPS:-$HERE/../../node_modules}"
TEST=tests/bugMC-14_reminder_wrong_day.test.tsx
cd "$SRC"
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" src/leaderboard/config.ts || { echo "refusing: leaderboard is not local" >&2; exit 1; }
LINKED=
[ -e node_modules ] || { ln -s "$DEPS" node_modules; LINKED=1; }
trap 'rm -f "$TEST"; [ -z "$LINKED" ] || rm -f node_modules' EXIT
echo "source: $(git rev-parse HEAD 2>/dev/null || echo "not a checkout"), changed files under src/ and App.tsx: $(git status --porcelain -- src App.tsx 2>/dev/null | wc -l)"
cp "$HERE/test_bugMC-14_reminder_wrong_day.test.tsx" "$TEST"
export TZ=America/Toronto
timeout 5m npx --no-install jest --preset jest-expo/android --runInBand --verbose --silent "$TEST"
