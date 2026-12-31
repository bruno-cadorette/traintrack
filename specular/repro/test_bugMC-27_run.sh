#!/usr/bin/env bash
# usage: test_bugMC-27_run.sh CHECKOUT [lost|kept] TESTFILE [jest args]
# CHECKOUT needs node_modules. "lost": the bug is expected (ed7b97c); "kept": the
# progress is expected to survive (previous version e2d8cde, or a candidate fix).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "$1" && pwd)"
export EXPECT="$2"
TEST="$3"
shift 3
grep -q "'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" || { echo "leaderboard is not local" >&2; exit 1; }
COPY="$SRC/tests/$(basename "$TEST")"
trap 'rm -f "$COPY"' EXIT
cp "$HERE/$(basename "$TEST")" "$COPY"
cd "$SRC"
timeout 4m npx jest --runInBand --silent "$COPY" "$@" 2>&1
