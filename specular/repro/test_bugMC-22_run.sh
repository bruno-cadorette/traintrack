#!/usr/bin/env bash
# Usage: test_bugMC-22_run.sh <traintrack checkout with node_modules>
# Builds the unmodified web app if needed, then runs the browser reproduction. Exit 1 = bug present.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); app=$(cd "$1" && pwd)
if [ ! -f "$app/dist/web/index.html" ]; then
  (cd "$app" && timeout 9m env CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 npx expo export --platform web --output-dir dist/web)
fi
exec timeout 5m node --no-warnings "$here/test_bugMC-22_clock_forgets_study_time.mjs" "$app"
