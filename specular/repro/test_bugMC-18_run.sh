#!/usr/bin/env bash
# Runs the MC-18 reproduction: bash test_bugMC-18_run.sh [checkout]
# Needs node 22, Playwright's Chromium, Go (to build PocketBase from proxy.golang.org) and installed node_modules.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WT="${1:-$HERE/../.checkout}"; WT="$(cd "$WT" && pwd)"
TMP="${MC18_TMP:-/tmp/mc18-run}"; mkdir -p "$TMP/pb"
PORT=18190; PB="http://127.0.0.1:$PORT"

# 1. The server and both app builds do not depend on each other.
build_pb() {
  [ -x "$TMP/pb/pocketbase" ] && return
  cd "$TMP/pb"
  printf 'module mc18pb\n\ngo 1.24\n\nrequire github.com/pocketbase/pocketbase v0.40.6\n' > go.mod
  cat > main.go <<'GO'
package main

import (
	"log"

	"github.com/pocketbase/pocketbase"
)

// Stock PocketBase, no hooks and no custom routes.
func main() {
	if err := pocketbase.New().Start(); err != nil {
		log.Fatal(err)
	}
}
GO
  go mod tidy && CGO_ENABLED=0 go build -o pocketbase .
}
export_web() { (cd "$1" && CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 timeout 280 npx expo export --platform web --output-dir "$2"); }
serial_build() { # control only: a copy of the app in which a submission waits for the previous one
  local copy="$TMP/serial-src"
  if [ ! -d "$copy" ]; then
    mkdir -p "$copy"; git -C "$WT" archive HEAD | tar -x -C "$copy"
    cp -al "$WT/node_modules" "$copy/node_modules" 2>/dev/null || cp -a "$WT/node_modules" "$copy/node_modules"
    python3 -I - "$copy/src/leaderboard/LeaderboardSync.tsx" <<'PY'
import sys
p = sys.argv[1]; s = open(p).read()
a = "  const lastSentRef = useRef<string | null>(null);\n"
b = "submitScore(JSON.parse(key)).catch(() => {"
assert s.count(a) == 1 and s.count(b) == 1
s = s.replace(a, a + "  const previousRef = useRef<Promise<void>>(Promise.resolve());\n")
s = s.replace(b, "previousRef.current = previousRef.current.then(() => submitScore(JSON.parse(key))).catch(() => {")
open(p, 'w').write(s)
PY
  fi
  export_web "$copy" "$TMP/dist-serial"
}
[ -z "$(git -C "$WT" status --porcelain -- src App.tsx)" ] || { echo "checkout has local changes"; exit 2; }
build_pb > "$TMP/pb.log" 2>&1 & A=$!
export_web "$WT" "$TMP/dist" > "$TMP/dist.log" 2>&1 & B=$!
serial_build > "$TMP/serial.log" 2>&1 & C=$!
wait $A; wait $B; wait $C
echo "app: $(git -C "$WT" log -1 --format='%h %s'), src unmodified; server: PocketBase v0.40.6"

# 2. A fresh PocketBase with the collection and rules of docs/leaderboard-api.md.
DATA="$(mktemp -d "$TMP/data.XXXX")"
"$TMP/pb/pocketbase" superuser upsert admin@example.test testpass1234 --dir "$DATA" > /dev/null
"$TMP/pb/pocketbase" serve --http "127.0.0.1:$PORT" --dir "$DATA" > "$TMP/serve.log" 2>&1 & SRV=$!
trap 'kill $SRV 2>/dev/null || true' EXIT
for _ in $(seq 100); do curl -sf "$PB/api/health" > /dev/null && break; sleep 0.1; done
kill -0 $SRV
J='Content-Type: application/json'
TOK=$(curl -sf "$PB/api/collections/_superusers/auth-with-password" -H "$J" -d '{"identity":"admin@example.test","password":"testpass1234"}' | python3 -I -c 'import json,sys;print(json.load(sys.stdin)["token"])')
curl -sf -o /dev/null "$PB/api/collections" -H "Authorization: $TOK" -H "$J" -d '{"name":"scores","type":"base","listRule":"","viewRule":"","createRule":"","updateRule":"","deleteRule":null,"fields":[{"name":"name","type":"text"},{"name":"day","type":"text"},{"name":"stars","type":"number"},{"name":"levels","type":"number"},{"name":"tickets","type":"number"},{"name":"dayTickets","type":"number"}]}'

# 3. The runs.
DIST="$TMP/dist" DIST_SERIAL="$TMP/dist-serial" PB="$PB" timeout 200 node "$HERE/test_bugMC-18_first_submission_race.mjs"
