#!/usr/bin/env bash
# CR-D-8: runs the native jest test and the browser test side by side.
#   test_bugCR-D-8_run.sh <checkout with node_modules> <web export dir>
# Web export: npx expo export --platform web --output-dir <web export dir>
# Exit 1 means the defect was observed, 0 means the behaviour is as expected.
set -u
here="$(cd "$(dirname "$0")" && pwd)"; tree="$(cd "$1" && pwd)"; web="$(cd "$2" && pwd)"
out="$(mktemp -d)"; copy="$tree/tests/bugCR-D-8.test.tsx"
trap 'rm -f "$copy"; rm -r "$out"' EXIT
cp "$here/test_bugCR-D-8_stale_name.test.tsx" "$copy"
(cd "$tree" && timeout 3m npx jest --maxWorkers=1 --colors=false tests/bugCR-D-8.test.tsx) >"$out/jest" 2>&1 & jest=$!
timeout 2m node "$here/test_bugCR-D-8_browser.mjs" "$web" >"$out/browser" 2>&1 & browser=$!
wait $jest; j=$?; wait $browser; b=$?
echo "source: $(git -C "$tree" rev-parse --short HEAD), $(git -C "$tree" status --short src | wc -l) changed source file(s)"
echo "=== jest (exit $j)"; cat "$out/jest"
echo "=== browser (exit $b)"; cat "$out/browser"
[ $j -eq 0 ] && [ $b -eq 0 ]
