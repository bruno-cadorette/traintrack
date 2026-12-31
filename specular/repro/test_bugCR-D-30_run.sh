#!/usr/bin/env bash
# CR-D-30: runs the Jest reproduction, its controls and the real-Chrome
# reproduction at the same time, on a scratch copy of the source.
# Usage: test_bugCR-D-30_run.sh [patch to apply first]
set -u
here=$(cd "$(dirname "$0")" && pwd)
src=$here/../.checkout
modules=${NODE_MODULES:-$here/../../node_modules}
tmp=$(mktemp -d /tmp/crd30-run.XXXXXX)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/app" "$tmp/work"
git -C "$src" archive HEAD | tar -x -C "$tmp/app"
ln -s "$modules" "$tmp/app/node_modules"
[ $# -gt 0 ] && (cd "$tmp/app" && git apply "$1")
test=test_bugCR-D-30_extra_leaderboard_record.test.tsx
cp "$here/$test" "$tmp/app/tests/"
cp "$here/test_bugCR-D-30_save.json" "$tmp/work/save.json"
cd "$tmp/app"
jest_part() { timeout 150s npx jest --maxWorkers=1 "tests/$test" -t "$1" >"$tmp/$1.log" 2>&1; echo "jest '$1' exit $?" >>"$tmp/$1.log"; }
browser_part() {
  timeout 120s npx expo export --platform web --output-dir "$tmp/dist" >"$tmp/build.log" 2>&1 || { cat "$tmp/build.log"; return 1; }
  # A private network namespace keeps port 18090 to this run: nothing can leave the machine.
  timeout 90s unshare -rn python3 -I "$here/test_bugCR-D-30_netns.py" node "$here/test_bugCR-D-30_browser.mjs" "$tmp/dist" "$tmp/work" >"$tmp/browser.log" 2>&1
  echo "browser exit $?" >>"$tmp/browser.log"
}
jest_part control & jest_part BUG & browser_part & wait
echo "source: $(git -C "$src" rev-parse HEAD)${1:+ + $(basename "$1")}"
grep -vhE '^\s+at |^\s*$' "$tmp/control.log" "$tmp/BUG.log"
cat "$tmp/browser.log"
