#!/bin/bash
# Runs test_bugCR-D-38_replayed_daily_pays_twice.test.tsx against the unmodified
# app, one jest process per test, in parallel. Exit 0 = reproduced: both BUG
# tests fail with the expected observations and both controls pass.
# Usage: [ONLY="0 1 2 3"] test_bugCR-D-38_run.sh [source checkout] [node_modules]
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${1:-$HERE/../.checkout}
MODULES=${2:-$HERE/../../node_modules}
TEST=test_bugCR-D-38_replayed_daily_pays_twice.test.tsx
NAMES=("a missed day pays once" "only opening the next day" "replaying one solved daily" "replaying five solved dailies")
cd "$SRC" || exit 2
echo "source: $(git rev-parse HEAD 2>/dev/null || echo 'not a git checkout'), modified src files: $(git status --porcelain -- src App.tsx 2>/dev/null | wc -l)"
LINKED=
if [ ! -e node_modules ]; then ln -s "$MODULES" node_modules; LINKED=1; fi
cp "$HERE/$TEST" "tests/$TEST"
LOGS=$(mktemp -d)
trap 'rm -f "tests/$TEST"; rm -rf "$LOGS"; [ -n "$LINKED" ] && rm -f node_modules' EXIT
PIDS=
for I in ${ONLY:-0 1 2 3}; do
  timeout 3m npx jest --runInBand --forceExit "tests/$TEST" -t "${NAMES[$I]}" > "$LOGS/$I" 2>&1 &
  PIDS="$PIDS $!"
done
wait $PIDS
for I in ${ONLY:-0 1 2 3}; do
  echo "== ${NAMES[$I]}"
  # Drops only the skipped-test lines and the library stack frames.
  grep -vE '^ +○ |^ +at .*node_modules' "$LOGS/$I"
done
cat "$LOGS"/* > "$LOGS/all"
SEEN=$(grep -cxF -e '  observed shop balance: 45 -> 55' \
  -e '  observed leaderboard: tickets 45 -> 55, dayTickets 0 -> 10' \
  -e '  observed five replays: 185 -> 285, historian unlocked: true' "$LOGS/all")
BUGS=$(grep -cE '^ +✕ BUG' "$LOGS/all"); FAILED=$(grep -cE '^ +✕ ' "$LOGS/all"); PASS=$(grep -cE '^ +✓ CONTROL' "$LOGS/all")
echo "expected observations: $SEEN/3, BUG tests failing: $BUGS/2, other failures: $((FAILED - BUGS)), controls passing: $PASS/2"
if [ "$SEEN" = 3 ] && [ "$BUGS" = 2 ] && [ "$FAILED" = 2 ] && [ "$PASS" = 2 ]; then
  echo "RESULT: BUG REPRODUCED"; exit 0
fi
echo "RESULT: not reproduced as described"; exit 1
