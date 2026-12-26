#!/usr/bin/env bash
# Builds the unmodified app for the web and runs the CR-D-3 reproduction in Chromium.
# Needs node_modules in the worktree and Playwright in /opt/node-tools.
set -u
OUT="$(cd "$(dirname "$0")/.." && pwd)"
W=${1:-$OUT/.checkout}
export OUT_DIR=$OUT/confirmation/CR-D-3 TZ=UTC EXPO_OFFLINE=1 CI=1 EXPO_NO_TELEMETRY=1
if [ ! -f "$OUT_DIR/webbuild/index.html" ]; then
  (cd "$W" && timeout 9m npx expo export --platform web --output-dir "$OUT_DIR/webbuild") || exit 2
fi
timeout 6m node "$OUT/repro/test_bugCR-D-3_stale_reset.mjs" "$W" "$OUT_DIR/webbuild"
