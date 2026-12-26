#!/usr/bin/env bash
# Runs the two MC-6 tests side by side against the MC-6 worktree (about 30 s).
# They assert the promised behavior, so a non-zero exit means the bug is present.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
T=tests/test_bugMC-6_free_board_paid_twice.test.tsx
LOGS="$(mktemp -d)"
cp "$HERE/$(basename $T)" "$SRC/$T"
trap 'rm -rf "$SRC/$T" "$LOGS"' EXIT
cd "$SRC" || exit 2
timeout 4m npx jest --runInBand "$T" -t 'whatever the number of replays' >"$LOGS/1" 2>&1 & P1=$!
timeout 4m npx jest --runInBand "$T" -t 'again and again' >"$LOGS/2" 2>&1 & P2=$!
wait $P1; R1=$?
wait $P2; R2=$?
cat "$LOGS/1" "$LOGS/2"
echo "exit codes: $R1 $R2"
[ $R1 -eq 0 ] && [ $R2 -eq 0 ]
