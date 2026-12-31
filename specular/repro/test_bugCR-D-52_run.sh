#!/usr/bin/env bash
# CR-D-52: runs the two-tab import test in Chrome on the update (ed7b97c) and on the
# version before it (e2d8cde), both at once: about 40 seconds with the web builds
# present, 40 more to make them. Offline; the leaderboard address is a local one.
#   BUILD_ONLY=1 VERSIONS=new WEB=<dir>   only makes a build, in another directory
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
MODULES="$(realpath "${TRAINTRACK_MODULES:-$HERE/../.checkout/node_modules}")"
WEB="${WEB:-$HERE/../.web-builds}"; mkdir -p "$WEB"; WEB="$(cd "$WEB" && pwd)"
VERSIONS="${VERSIONS:-new old}"
declare -A REVISION=([new]=ed7b97c [old]=e2d8cde)
export STORAGE_KEY='@traintrack/progress-v2'

build() { # <new|old>
  [ -f "$WEB/web-$1/index.html" ] && return 0
  local copy; copy="$(mktemp -d)"
  git -C "$SRC" archive "${REVISION[$1]}" | tar -x -C "$copy"
  sed -i "s#https://leaderboard.miclamb.com#http://127.0.0.1:18090#" "$copy/src/leaderboard/config.ts"
  grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$copy/src/leaderboard/config.ts"
  ln -s "$MODULES" "$copy/node_modules"
  (cd "$copy" && EXPO_OFFLINE=1 CI=1 EXPO_NO_TELEMETRY=1 timeout 9m npx expo export --platform web --output-dir "$WEB/web-$1") >"$WEB/web-$1.log" 2>&1
  rm -rf "$copy"
}

all() { # <function>: runs it on every version at once
  local pids=() status=0
  for v in $VERSIONS; do "$1" "$v" & pids+=($!); done
  for pid in "${pids[@]}"; do wait "$pid" || status=1; done
  return $status
}
LOGS="$(mktemp -d)"
run() { timeout 2m node "$HERE/test_bugCR-D-52_two_tabs_import.mjs" "$WEB/web-$1" "$1" >"$LOGS/$1" 2>&1; }

all build
[ -n "${BUILD_ONLY:-}" ] && exit 0
status=0
all run || status=1
for v in $VERSIONS; do echo "== $v (${REVISION[$v]})"; cat "$LOGS/$v"; done
rm -rf "$LOGS"
echo "== exit $status (0: the bug shows on the update)"
exit $status
