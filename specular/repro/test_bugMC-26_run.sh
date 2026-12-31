#!/usr/bin/env bash
# MC-26: bash test_bugMC-26_run.sh [checkout] [scenario ids...]   (about 45 s once the builds exist)
# Needs node 22, python3, Playwright's Chromium, and a checkout with node_modules whose
# LEADERBOARD_URL is http://127.0.0.1:18090. The builds are kept in MC26_WORK for the next run.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "${1:-${TRAINTRACK_SRC:-$HERE/../.checkout}}" && pwd)"; shift || true
WORK="${MC26_WORK:-/tmp/mc26}"; mkdir -p "$WORK/bin"
V=0.40.6; SHA=0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f
# Never talk to the production leaderboard.
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" || { echo "refusing: checkout does not point at 127.0.0.1:18090"; exit 2; }

server() {
  [ -x "$WORK/bin/pocketbase" ] && return
  curl -fsSL -o "$WORK/pb.zip" "https://github.com/pocketbase/pocketbase/releases/download/v$V/pocketbase_${V}_linux_amd64.zip"
  echo "$SHA  $WORK/pb.zip" | sha256sum -c - && unzip -q -o "$WORK/pb.zip" -d "$WORK/bin"
}
web() {
  [ -f "$WORK/dist/index.html" ] && return
  (cd "$SRC" && CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 timeout 540 npx expo export --platform web --output-dir "$WORK/dist")
}
server > "$WORK/pb.log" 2>&1 & A=$!
web > "$WORK/dist.log" 2>&1 & B=$!
wait $A; wait $B
echo "app: $(git -C "$SRC" log -1 --format='%h %s'); src changes: $(git -C "$SRC" diff --name-only -- src App.tsx | tr '\n' ' ')(only LEADERBOARD_URL)"
echo "server: $("$WORK/bin/pocketbase" --version), stock"
echo
DIST="$WORK/dist" PB_BIN="$WORK/bin/pocketbase" WORK="$WORK" timeout 150 node "$HERE/test_bugMC-26_late_first_submission.mjs" "$@"
