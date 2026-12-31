#!/usr/bin/env bash
# MC-30 reproduction: real <App />, real PocketBase, real clock and TCP.
# The scenarios run side by side, each with its own server and jest process (about 1 minute).
#   bash test_bugMC-30_run.sh
#   TRAINTRACK_SRC   checkout to test (default: specular/.checkout); never modified,
#                    its files are copied to a temporary directory
#   NODE_MODULES     installed dependencies (default: those of specular/.checkout)
#   POCKETBASE       PocketBase 0.40.6 binary; downloaded and checked when not set
# Exit 0: the controls end with the newest name and every BUG scenario shows the defect.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
NODE_MODULES="${NODE_MODULES:-$(cd "$HERE/../.checkout/node_modules" && pwd)}"
TEST=test_bugMC-30_old_delivery_after_remount.test.tsx
WORK="$(mktemp -d)"
# Always the same path, so that jest's cache of compiled files serves the next run; one run at a time.
APP="${TMPDIR:-/tmp}/test_bugMC-30-app"
exec 9>"$APP.lock"
flock 9
trap 'cat "$WORK"/*.pid 2>/dev/null | xargs -r kill 2>/dev/null || true; rm -rf "$WORK" "$APP"' EXIT

grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" ||
  { echo "refusing: the leaderboard of $SRC is not 127.0.0.1:18090" >&2; exit 1; }

if [ -z "${POCKETBASE:-}" ]; then
  curl -sSfL -o "$WORK/pb.zip" https://github.com/pocketbase/pocketbase/releases/download/v0.40.6/pocketbase_0.40.6_linux_amd64.zip
  echo "0e1f609158ed945f809f8a02ae012aa0427129c66ebb63c1aee76f2c0309373f  $WORK/pb.zip" | sha256sum -c --quiet
  mkdir "$WORK/pb"
  python3 -I -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extract("pocketbase", sys.argv[2])' "$WORK/pb.zip" "$WORK/pb"
  POCKETBASE="$WORK/pb/pocketbase"
  chmod +x "$POCKETBASE"
fi

rm -rf "$APP"
mkdir "$APP"
(cd "$SRC" && tar --exclude=./node_modules --exclude=./specular --exclude=./.git -cf - .) | tar -xf - -C "$APP"
ln -s "$NODE_MODULES" "$APP/node_modules"
cp "$HERE/$TEST" "$APP/tests/"

json() { python3 -I -c 'import json, sys; print(json.load(sys.stdin)[sys.argv[1]])' "$1"; }

# part NAME FILTER: a server set up as docs/leaderboard-api.md says, and the scenarios matching FILTER
part() {
  local name="$1" filter="$2" port url token
  port="$(python3 -I -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])')"
  url="http://127.0.0.1:$port"
  "$POCKETBASE" superuser upsert admin@example.com local-test-only --dir "$WORK/data-$name" >/dev/null
  "$POCKETBASE" serve --http "127.0.0.1:$port" --dir "$WORK/data-$name" >"$WORK/pb-$name.log" 2>&1 9>&- &
  echo $! >"$WORK/$name.pid"
  for _ in $(seq 100); do curl -sf --noproxy '*' "$url/api/health" >/dev/null && break; sleep 0.1; done
  token="$(curl -sSf --noproxy '*' "$url/api/collections/_superusers/auth-with-password" \
    -H 'Content-Type: application/json' -d '{"identity":"admin@example.com","password":"local-test-only"}' | json token)"
  curl -sSf --noproxy '*' "$url/api/collections" -H "Authorization: $token" -H 'Content-Type: application/json' -d '{
    "name": "scores", "type": "base",
    "listRule": "", "viewRule": "", "createRule": "", "updateRule": "@request.body.rev > rev", "deleteRule": null,
    "fields": [
      {"name": "name", "type": "text", "required": true, "min": 1, "max": 16},
      {"name": "day", "type": "text"},
      {"name": "stars", "type": "number"}, {"name": "levels", "type": "number"},
      {"name": "tickets", "type": "number"}, {"name": "dayTickets", "type": "number"},
      {"name": "rev", "type": "number"}
    ]}' >/dev/null
  cd "$APP"
  MC30_PB_URL="$url" MC30_PB_TOKEN="$token" timeout 4m npx jest --silent --runInBand "tests/$TEST" -t "$filter" 2>&1
}

echo "source: $(git -C "$SRC" rev-parse --short HEAD 2>/dev/null || basename "$SRC"); $("$POCKETBASE" --version), update rule: @request.body.rev > rev"
NAMES=(controls first returning cleared)
FILTERS=("control" "counterexample" "returning player" "name cleared")
JOBS=()
for i in "${!NAMES[@]}"; do
  part "${NAMES[$i]}" "${FILTERS[$i]}" >"$WORK/${NAMES[$i]}.log" &
  JOBS+=($!)
done
STATUS=0
for i in "${!NAMES[@]}"; do
  wait "${JOBS[$i]}" || STATUS=1
  echo; echo "===== ${NAMES[$i]}"
  grep -vE '○ skipped|^Snapshots|^Ran all|^$' "$WORK/${NAMES[$i]}.log"
done
echo; echo "exit $STATUS"
exit $STATUS
