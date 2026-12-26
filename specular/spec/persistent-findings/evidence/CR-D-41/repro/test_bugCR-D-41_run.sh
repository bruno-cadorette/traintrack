#!/usr/bin/env bash
# CR-D-41: a typed leaderboard name is lost when the settings dialog closes
# without a blur event. Runs both parts side by side (about 10 s once built).
#   test_bugCR-D-41_run.sh <checkout with node_modules> [fixed]
# "fixed" tests builds made with test_bugCR-D-41_fix.patch applied, which must
# already be in dist/web-fixed and dist/android-fixed.
set -u
here=$(cd "$(dirname "$0")" && pwd)
cd "$1" || exit 2
suffix=${2:+-fixed}
export EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1 EXPECT=${2:-original}
if [ -z "$suffix" ]; then
  [ -z "$(git status --porcelain -- src)" ] || { echo "src/ is modified; refusing to test it as the original"; exit 2; }
  [ -d dist/web ] || timeout 5m npx expo export --platform web --output-dir dist/web || exit 2
  [ -d dist/android ] || timeout 5m npx expo export --platform android --no-bytecode --no-minify --output-dir dist/android || exit 2
fi
tmp=$(mktemp -d)
timeout 60 node "$here/test_bugCR-D-41_chrome.cjs" "dist/web$suffix" >"$tmp/a" 2>&1 & a=$!
timeout 60 node "$here/test_bugCR-D-41_android_host.cjs" "dist/android$suffix/_expo/static/js/android/"index-*.js >"$tmp/b" 2>&1 & b=$!
wait $a; ra=$?
wait $b; rb=$?
echo "===== source $(git rev-parse --short HEAD), $EXPECT code ====="
echo "--- A. web build in real Chrome (exit $ra)"; cat "$tmp/a"
echo "--- B. Android production bundle on a modelled native host (exit $rb)"; cat "$tmp/b"
rm -r "$tmp"
exit $((ra || rb))
