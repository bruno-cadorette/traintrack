#!/usr/bin/env bash
# Usage: test_bugCR-7_run.sh [checkout] [node_modules directory]     (offline, about 30 s)
# Runs the same test on the old source (e2d8cde), the new one, and the new one with
# test_bugCR-7_fix.patch, plus the project's reminder tests and type check on the patched source.
# Everything runs in temporary copies, in parallel; the checkout (default: specular/.checkout) is only read.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(cd "${1:-$HERE/../.checkout}" && pwd)
NM=$(cd "${2:-$W/node_modules}" && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
FILES="App.tsx app.json assets babel.config.js index.ts jest.config.js jest.setup.js package.json src tests tsconfig.json"
mkdir "$TMP/old" "$TMP/new"
git -C "$W" archive e2d8cde $FILES | tar -x -C "$TMP/old" || exit 2
(cd "$W" && tar -c $FILES) | tar -x -C "$TMP/new" || exit 2
cp "$W/src/leaderboard/config.ts" "$TMP/old/src/leaderboard/config.ts"
cp -a "$TMP/new" "$TMP/fixed"
patch -s -d "$TMP/fixed" -p1 < "$HERE/test_bugCR-7_fix.patch" || exit 2
cp -a "$TMP/fixed" "$TMP/fixed-project-checks"
for S in old new fixed fixed-project-checks; do ln -s "$NM" "$TMP/$S/node_modules"; done

scenario() {
  cd "$TMP/$1" || exit 2
  echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android' };" > jest.cr7.config.js
  cp "$HERE/test_bugCR-7_reminder_syncs.test.tsx" tests/zz_bugCR-7.test.tsx
  CR7_SOURCE=$1 timeout 4m npx jest --runInBand -c jest.cr7.config.js tests/zz_bugCR-7.test.tsx
}
checks() {
  cd "$TMP/fixed-project-checks" || exit 2
  timeout 2m npx jest --runInBand tests/app/reminders.test.ts tests/state/DailyReminderSync.test.tsx &&
    timeout 2m npx tsc --noEmit && echo "type check: no error"
}
for S in old new fixed; do (scenario $S) > "$TMP/$S.log" 2>&1 & PIDS="${PIDS-} $S:$!"; done
(checks) > "$TMP/fixed-project-checks.log" 2>&1 & PIDS="$PIDS fixed-project-checks:$!"

echo "worktree commit $(git -C "$W" rev-parse --short HEAD)"
STATUS=0
for P in $PIDS; do
  wait "${P#*:}"; CODE=$?
  echo; echo "################ ${P%%:*} (exit $CODE)"; cat "$TMP/${P%%:*}.log"
  [ $CODE = 0 ] || STATUS=1
done
exit $STATUS
