#!/usr/bin/env bash
# The whole app against a phone whose storage does not answer one write
# (test_bugMC-8_write_never_settles.test.tsx). Two jest processes at the same
# time: the bug, and the three controls. Logs stay in confirmation/MC-8/.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(dirname "$HERE")/confirmation/MC-8"
SRC="${TRAINTRACK_WORKTREE:-$HERE/../.checkout}"
cd "$SRC" || exit 1
cp "$HERE/test_bugMC-8_write_never_settles.test.tsx" tests/test_bugMC-8_write_never_settles.test.tsx
run() {
  timeout 3m npx jest --preset jest-expo/android --runInBand --silent --testTimeout 120000 \
    tests/test_bugMC-8_write_never_settles.test.tsx -t "$1" > "$WORK/$2" 2>&1
}
run '^never' app_never.log & first=$!
run '^control' app_controls.log & second=$!
status=0
wait $first || status=1
wait $second || status=1
rm -f tests/test_bugMC-8_write_never_settles.test.tsx
cat "$WORK/app_never.log" "$WORK/app_controls.log"
exit $status
