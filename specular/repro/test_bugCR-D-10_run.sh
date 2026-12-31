#!/bin/bash
# Runs test_bugCR-D-10_import_reminder.test.tsx against the unmodified app, with
# the Android and iOS jest presets in parallel (about 15 s). Exit 0 = bug
# reproduced on every preset: the two BUG tests fail with the expected
# observations and every control passes.
# Usage: [PRESETS="android ios"] test_bugCR-D-10_run.sh [source checkout] [node_modules]
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${1:-$HERE/../.checkout}
MODULES=${2:-$HERE/../../node_modules}
PRESETS=${PRESETS:-android ios}
TEST=test_bugCR-D-10_import_reminder.test.tsx
cd "$SRC" || exit 2
echo "source: $(git rev-parse HEAD 2>/dev/null || echo 'not a git checkout'), modified src files: $(git status --porcelain -- src App.tsx 2>/dev/null | wc -l)"
LINKED=
if [ ! -e node_modules ]; then ln -s "$MODULES" node_modules; LINKED=1; fi
cp "$HERE/$TEST" "tests/$TEST"
LOGS=$(mktemp -d)
trap 'rm -f "tests/$TEST"; [ -n "$LINKED" ] && rm -f node_modules; rm -rf "$LOGS"' EXIT
PIDS=
for OS in $PRESETS; do
  timeout 3m npx jest --runInBand --forceExit --config \
    "{\"preset\":\"jest-expo/$OS\",\"setupFilesAfterEnv\":[\"<rootDir>/jest.setup.js\"]}" \
    "tests/$TEST" > "$LOGS/$OS" 2>&1 &
  PIDS="$PIDS $!"
done
wait $PIDS
STATUS=0
for OS in $PRESETS; do
  OUT=$LOGS/$OS
  cat "$OUT"
  BUGS=$(grep -cE '^ +✕ BUG' "$OUT"); FAILED=$(grep -cE '^ +✕ ' "$OUT"); PASS=$(grep -cE '^ +✓ ' "$OUT")
  # The BUG tests must fail for the right reason: these exact observations.
  SEEN=$(grep -cxF -e '  observed after 5 days: {"switchOn":true,"prompts":0,"scheduled":0,"warning":false}' \
    -e '  scheduled: same day=0, next day=7' "$OUT")
  echo "== $OS: expected bug observations: $SEEN/2, BUG tests failing: $BUGS/2, other failures: $((FAILED - BUGS)), tests passing: $PASS/5"
  [ "$SEEN" = 2 ] && [ "$BUGS" = 2 ] && [ "$FAILED" = 2 ] && [ "$PASS" = 3 ] || STATUS=1
done
[ $STATUS = 0 ] && echo "RESULT: BUG REPRODUCED" || echo "RESULT: not reproduced as described"
exit $STATUS
