#!/usr/bin/env bash
# CR-D-19: runs every case at the same time (three Jest processes and real Chrome).
# Usage: test_bugCR-D-19_run.sh <checkout> <web export dir>
# The checkout needs node_modules. The web export is built when it is missing.
# A, B, C, F and Chrome fail while the bug is present; D, E and G are controls and pass.
set -u
here=$(cd "$(dirname "$0")" && pwd); src=$1; web=$2
out=$(mktemp -d); name=test_bugCR-D-19_silent_failed_save.test.tsx
cp "$here/$name" "$src/tests/$name"
trap 'rm -rf "$src/tests/$name" "$out"' EXIT
cases() { (cd "$src" && timeout 90 npx jest --runInBand "tests/$name" -t "$1") > "$out/$2" 2>&1; }
chrome() {
  [ -f "$web/index.html" ] || (cd "$src" && EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1 \
    timeout 110 npx expo export --platform web --max-workers 1 --output-dir "$web") > "$out/export" 2>&1
  timeout 50 node "$here/test_bugCR-D-19_chrome.cjs" "$web" "$here/test_bugCR-D-19_save.json" "$out" > "$out/4" 2>&1
}
cases '^(A|B)\.' 1 & cases '^(C|F)\.' 2 & cases '^(D|E|G)\.' 3 & chrome & wait
for part in 1 2 3; do grep -E 'CR-D-19\]|✓|✕|^Tests:' "$out/$part"; done
cat "$out/4"
grep -q 'BUG REPRODUCED' "$out/4" && [ "$(cat "$out/1" "$out/2" | grep -c 'silent = true  lost = true')" = 4 ] &&
  { echo 'OVERALL: bug present'; exit 1; }
echo 'OVERALL: bug not shown'
