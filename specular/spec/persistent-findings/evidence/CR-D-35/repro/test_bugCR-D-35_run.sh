#!/usr/bin/env bash
# usage: test_bugCR-D-35_run.sh <worktree with node_modules>
set -uo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
export TRAINTRACK_ROOT=$(cd "$1" && pwd)
cd "$TRAINTRACK_ROOT"
mkdir -p tests/repro_crd35
cp "$HERE"/test_bugCR-D-35_reminder_hour_after_timezone.test.tsx "$HERE"/test_bugCR-D-35_tz_env.js tests/repro_crd35/
trap 'rm -rf "$TRAINTRACK_ROOT/tests/repro_crd35"; git checkout -q -- src/state/DailyReminderSync.tsx' EXIT
run() { timeout 5m npx jest --runInBand --coverage=false --env "$TRAINTRACK_ROOT/tests/repro_crd35/test_bugCR-D-35_tz_env.js" tests/repro_crd35 2>&1; }
echo "=== unchanged source ($(git rev-parse --short HEAD), $(git status --porcelain -- src App.tsx | wc -l) source files modified)"
run; a=$?
echo "=== with test_bugCR-D-35_fix.patch"
patch -s -p1 < "$HERE/test_bugCR-D-35_fix.patch" && FIXED=1 run; b=$?
echo "exit codes: bug run $a, fixed run $b"
[ $a -eq 0 ] && [ $b -eq 0 ]
