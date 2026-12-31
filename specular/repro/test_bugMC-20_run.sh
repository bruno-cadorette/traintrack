#!/usr/bin/env bash
# Usage: test_bugMC-20_run.sh <worktree with node_modules>     (offline, under a minute)
# Bug run: unchanged sources, in the worktree. Patched run: test_bugMC-20_fix.patch in a temporary
# copy, so the sources of the worktree are never edited. The parts are independent; 3 run at once.
set -u
W=$(cd "${1:?worktree}" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
T=tests/zz_bugMC-20.test.tsx
C=jest.mc20.config.js
TMP=$(mktemp -d)
trap 'rm -f "$W/$T" "$W/$C"; rm -rf "$TMP"' EXIT
git -C "$W" diff --quiet HEAD -- src || { echo "src/ is not clean"; exit 2; }

P=$TMP/patched
cp -a --reflink=auto "$W" "$P" && rm "$P/.git" || exit 2
patch -s -d "$P" -p1 < "$HERE/test_bugMC-20_fix.patch" || exit 2
for D in "$W" "$P"; do
  echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android' };" > "$D/$C"
  cp "$HERE/test_bugMC-20_overlapping_reminder_syncs.test.tsx" "$D/$T"
done

part() { # name, directory, expect-fixed flag, jest arguments
  local name=$1 dir=$2 fixed=$3; shift 3
  (cd "$dir" && MC20_FIXED=$fixed timeout 4m npx jest --runInBand "$@") > "$TMP/$name.log" 2>&1
  echo $? > "$TMP/$name.exit"
}
NOT_SWEEP='^(?!.*Level 1-c)'
part 1-bug-scenarios "$W" 0 -c $C -t "$NOT_SWEEP" $T &
part 2-bug-tap-gaps "$W" 0 -c $C -t 'Level 1-c' $T &
part 3-patched-scenarios "$P" 1 -c $C -t "$NOT_SWEEP" $T &
wait -n
part 4-patched-tap-gaps "$P" 1 -c $C -t 'Level 1-c' $T &
wait -n
part 5-patched-existing-tests "$P" 1 tests/app tests/HomeScreen.test.tsx &
wait

echo "commit $(git -C "$W" rev-parse --short HEAD)"
STATUS=0
for LOG in "$TMP"/*.log; do
  NAME=$(basename "$LOG" .log)
  echo; echo "################ $NAME (exit $(cat "$TMP/$NAME.exit"))"
  cat "$LOG"
  [ "$(cat "$TMP/$NAME.exit")" = 0 ] || STATUS=1
done
echo; echo "overall: $([ $STATUS = 0 ] && echo 'every part as expected' || echo 'A PART FAILED')"
exit $STATUS
