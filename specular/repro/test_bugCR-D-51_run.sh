#!/usr/bin/env bash
# CR-D-51: run the previous version's app, then the new version's app on what it left.
#   ./test_bugCR-D-51_run.sh             the bug on ed7b97c
#   ./test_bugCR-D-51_run.sh --with-fix  also a copy with test_bugCR-D-51_fix.patch applied
# TRAINTRACK_SRC: a git checkout holding both commits; TRAINTRACK_MODULES: its node_modules.
# Runs without network (unshare -n): the old version names the production leaderboard.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=${TRAINTRACK_SRC:-$here/../.checkout}
modules=${TRAINTRACK_MODULES:-$here/../.checkout/node_modules}
modules=$(cd "$modules" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
prepare() { # <commit> <dir>
  mkdir "$work/$2"
  git -C "$src" archive "$1" -- . ':!specular' | tar -x -C "$work/$2"
  ln -s "$modules" "$work/$2/node_modules"
  cp "$here/test_bugCR-D-51_cleared_name_stays_public.test.tsx" "$work/$2/tests/crd51.test.tsx"
}
run() { # <phase> <dir> <title>
  local status=0
  (cd "$work/$2" && CRD51_PHASE=$1 CRD51_STATE="$work/state.json" \
    timeout 5m unshare -n node node_modules/jest/bin/jest.js --maxWorkers=1 --silent \
      --cacheDirectory="$work/cache-$2" tests/crd51.test.tsx) > "$work/$2.out" 2>&1 || status=$?
  echo "### $3"; cat "$work/$2.out"; echo "exit $status"
  return $status
}
prepare e2d8cde old
prepare ed7b97c new
run old old "previous version, e2d8cde"
if [ "${1:-}" != --with-fix ]; then
  run new new "new version, ed7b97c"
  exit
fi
prepare ed7b97c fixed
patch -s -d "$work/fixed" -p1 < "$here/test_bugCR-D-51_fix.patch"
run new new "new version, ed7b97c" & first=$!
CRD51_EXPECT=fixed run new fixed "new version, ed7b97c, with the patch" & second=$!
status=0
wait $first || status=$?
wait $second || status=$?
exit $status
