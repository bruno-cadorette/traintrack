#!/usr/bin/env bash
# MC-13: builds the unmodified web export, writes the puzzle routes, then runs the browser test.
# Usage: test_bugMC-13_run.sh [source checkout with node_modules]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="${1:-$here/../.checkout}"
cd "$src"
work="$(mktemp -d)"
copied=tests/test_bugMC-13_routes.test.ts
trap 'rm -rf "$work" "$copied"' EXIT
cp "$here/test_bugMC-13_routes.test.ts" "$copied"
echo "source $(git rev-parse --short HEAD), changed files: $(git status --porcelain --untracked-files=no | wc -l)"

EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 CI=1 timeout 5m npx expo export --platform web --output-dir "$work/web" >"$work/build.log" 2>&1 &
build=$!
ROUTES_OUT="$work/routes.json" timeout 2m npx jest --maxWorkers=1 "$copied" >"$work/routes.log" 2>&1 || { cat "$work/routes.log"; exit 2; }
wait "$build" || { cat "$work/build.log"; exit 2; }

timeout 95 node "$here/test_bugMC-13_clock_back.mjs" "$work/web" "$work/routes.json" ${SHOTS:-}
