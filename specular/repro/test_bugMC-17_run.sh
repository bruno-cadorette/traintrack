#!/usr/bin/env bash
# Runs the MC-17 reproduction against a TrainTrack checkout.
#   test_bugMC-17_run.sh jest    [checkout]   the app in jest, real HTTP, mocked clock
#   test_bugMC-17_run.sh browser [checkout]   the exported web app in Chrome, nothing mocked
# DEPS: a node_modules folder for this checkout. Needs root: everything runs in a
# network namespace with loopback and a dead end, so no request can reach the real leaderboard.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
KIND="${1:-jest}"
SRC="$(cd "${2:-$HERE/../.checkout}" && pwd)"
DEPS="${DEPS:-$HERE/../../node_modules}"
TEST=tests/bugMC-17_never_retried.test.tsx
export HERE SRC DEPS TEST TZ=America/Toronto CI=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1
cd "$SRC"
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" src/leaderboard/config.ts || { echo "refusing: leaderboard is not local" >&2; exit 1; }
echo "source: $(git rev-parse HEAD), changed files under src/ and App.tsx: $(git status --porcelain -- src App.tsx | wc -l)"
WEB="$(mktemp -d)"
export WEB
mkdir -p node_modules
trap 'rm -rf "$WEB" "$SRC/$TEST"; rmdir "$SRC/node_modules" 2>/dev/null || true' EXIT
case "$KIND" in
  jest)
    cp "$HERE/test_bugMC-17_never_retried.test.tsx" "$TEST"
    RUN='timeout 9m npx --no-install jest --preset jest-expo/android --runInBand --verbose --silent "$TEST"' ;;
  browser)
    RUN='timeout 5m npx --no-install expo export --platform web --output-dir "$WEB" >"$WEB.log" 2>&1 || { cat "$WEB.log"; exit 1; }
         rm -f "$WEB.log"; timeout 6m node "$HERE/test_bugMC-17_browser.mjs" "$WEB"' ;;
  *) echo "jest or browser" >&2; exit 2 ;;
esac
export RUN
unshare -mn bash -euo pipefail -c '
  mount --bind "$DEPS" "$SRC/node_modules"
  python3 -I "$HERE/test_bugMC-17_net.py"
  cd "$SRC"; eval "$RUN"'
