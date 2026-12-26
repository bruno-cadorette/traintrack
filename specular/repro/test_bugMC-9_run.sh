#!/usr/bin/env bash
# MC-9: runs the app twice (two processes, one SQLite file) for each case.
# Usage: test_bugMC-9_run.sh <traintrack checkout with node_modules>
# MC9_LOGS=<dir> keeps the full jest output.
# Exit 0 when the bug shows: the session's wins are lost only in read_fails_once.
set -u
repo=$(cd "$1" && pwd)
here=$(cd "$(dirname "$0")" && pwd)
dir="$repo/tests/mc9"
work=$(mktemp -d)
mkdir -p "$dir"
trap 'rm -rf "$dir" "$work"' EXIT
cp "$here/test_bugMC-9_failed_read_loses_session.test.tsx" "$dir/mc9.test.tsx"
cd "$repo" || exit 2

cases="healthy writes_fail_then_recover read_fails_once"
logs=${MC9_LOGS:-$work}
mkdir -p "$logs"

run() { # case phase
  MC9_CASE=$1 MC9_PHASE=$2 MC9_DB="$work/$1.sqlite" \
    timeout 3m npx jest --maxWorkers=1 --forceExit tests/mc9/mc9.test.tsx \
    >"$logs/$1.$2.out" 2>"$logs/$1.$2.err"
}
play() { # case: the session, then the relaunch, on the case's own storage file
  run "$1" session || { echo broken >"$work/$1.kept"; return; }
  run "$1" relaunch || { echo broken >"$work/$1.kept"; return; }
  if grep -q 'RESULT kept' "$logs/$1.relaunch.out"; then echo yes; else echo no; fi >"$work/$1.kept"
}

# The cases share nothing but the source, so they run side by side.
for case in $cases; do play "$case" & done
wait
for case in $cases; do
  grep -hE '^===|^  (\[(device|screen|disk)\]|RESULT|✓|✕)' "$logs/$case.session.out" "$logs/$case.relaunch.out"
  grep -hE '^\s+● |^\s+(Expected|Received)|^\s*TypeError|^\s*Error:' "$logs/$case".*.err | sort -u
done

kept() { cat "$work/$1.kept"; }
echo
echo "wins of the session still there after the relaunch:"
for case in $cases; do echo "  $case: $(kept "$case")"; done
if [ "$(kept healthy) $(kept writes_fail_then_recover) $(kept read_fails_once)" = "yes yes no" ]; then
  echo "MC-9 REPRODUCED"
else
  echo "MC-9 not reproduced"; exit 1
fi
