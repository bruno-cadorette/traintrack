#!/usr/bin/env bash
# usage: test_bugMC-24_run.sh CHECKOUT [lost|kept] [jest args]
# CHECKOUT needs node_modules. "lost": the bug is expected (new version, ed7b97c);
# "kept": the stored game is expected to survive (previous version, e2d8cde).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "$1" && pwd)"
export EXPECT="${2:-lost}"
shift; shift || true
grep -q "127.0.0.1" "$SRC/src/leaderboard/config.ts" || { echo "leaderboard is not local" >&2; exit 1; }
COPY="$SRC/tests/test_bugMC-24.test.tsx"
trap 'rm -f "$COPY"' EXIT
cp "$HERE/test_bugMC-24_recovery_replaces_stored_game.test.tsx" "$COPY"
cd "$SRC"
timeout 4m npx jest --runInBand --silent "$COPY" "$@" 2>&1
