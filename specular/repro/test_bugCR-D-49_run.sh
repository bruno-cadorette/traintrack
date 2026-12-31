#!/usr/bin/env bash
# Runs the CR-D-49 test on the updated source (message lost) and on the previous
# version e2d8cde (message shown), both at once: about 30 seconds.
# Offline: fetch is mocked. The previous version comes from specular/prepare.sh e2d8cde .checkout-old.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
NEW="${TRAINTRACK_SRC:-$HERE/../.checkout}"
MODULES="${TRAINTRACK_MODULES:-$HERE/../.checkout/node_modules}"
OLD="$HERE/../.checkout-old"
NAME=test_bugCR-D-49_import_message_lost.test.tsx

if [ ! -d "$OLD" ]; then
  echo "run specular/prepare.sh e2d8cde .checkout-old first" >&2; exit 2
fi

run() { # <checkout> <in-game message expected: yes|no>
  grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$1/src/leaderboard/config.ts" || return 1
  [ -e "$1/node_modules" ] || ln -s "$(realpath "$MODULES")" "$1/node_modules"
  cp "$HERE/$NAME" "$1/tests/$NAME"
  local code=0
  (cd "$1" && EXPECT_IN_GAME_MESSAGE="$2" timeout 5m npx jest --runInBand "tests/$NAME") || code=$?
  rm -f "$1/tests/$NAME"
  return $code
}

LOGS="$(mktemp -d)"
run "$NEW" no >"$LOGS/new" 2>&1 & new=$!
run "$OLD" yes >"$LOGS/old" 2>&1 & old=$!
status=0
wait $new || status=1
wait $old || status=1
echo "== ed7b97c (update): in-game message expected to be LOST"
cat "$LOGS/new"
echo "== e2d8cde (before): in-game message expected to be SHOWN"
cat "$LOGS/old"
rm -rf "$LOGS"
echo "== exit $status (0: the bug shows on the update and not before it)"
exit $status
