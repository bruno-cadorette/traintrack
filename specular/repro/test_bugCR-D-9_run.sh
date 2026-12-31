#!/bin/bash
# CR-D-9: builds the unmodified web app and a stock PocketBase, then runs
# test_bugCR-D-9_older_copy.mjs (the bug, its control, the bug steps on a patched build) in a network
# namespace that has only a loopback: port 18090 is free and nothing can reach
# the live leaderboard.
#
# Usage: test_bugCR-D-9_run.sh [bug|control|fixed ...]
# Settings: REPO (checkout with node_modules), WORK (build cache), PLAYWRIGHT.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
export REPO=${REPO:-$HERE/../.checkout}
export WORK=${WORK:-/tmp/crd9}
export PLAYWRIGHT=${PLAYWRIGHT:-/opt/node22/lib/node_modules/playwright}
export DIST=${DIST:-$WORK/web} POCKETBASE=$WORK/pb/pocketbase ROUTES=$WORK/routes.json
mkdir -p "$WORK/pb"

grep -q "'http://127.0.0.1:18090'" "$REPO/src/leaderboard/config.ts" || { echo "LEADERBOARD_URL must be local"; exit 2; }
if [ ! -f "$DIST/index.html" ]; then
  (cd "$REPO" && timeout 9m npx expo export --platform web --output-dir "$DIST" >"$WORK/web-build.log" 2>&1)
fi
if [ ! -x "$POCKETBASE" ]; then
  cat >"$WORK/pb/main.go" <<'GO'
package main

import (
	"log"

	"github.com/pocketbase/pocketbase"
)

func main() {
	if err := pocketbase.New().Start(); err != nil {
		log.Fatal(err)
	}
}
GO
  printf 'module crd9pb\n\ngo 1.25\n\nrequire github.com/pocketbase/pocketbase v0.40.6\n' >"$WORK/pb/go.mod"
  (cd "$WORK/pb" && export GOFLAGS=-mod=mod && timeout 9m go mod tidy && CGO_ENABLED=0 timeout 9m go build -o pocketbase .)
fi
if [ ! -f "$ROUTES" ]; then
  cp "$HERE/test_bugCR-D-9_routes.test.ts" "$REPO/tests/"
  trap 'rm -f "$REPO/tests/test_bugCR-D-9_routes.test.ts"' EXIT
  (cd "$REPO" && CRD9_ROUTES=$ROUTES timeout 4m npx jest --maxWorkers=2 tests/test_bugCR-D-9_routes.test.ts >"$WORK/routes.log" 2>&1)
fi

echo "source: $(git -C "$REPO" rev-parse --short HEAD), changes to src: $(git -C "$REPO" status --short -- src App.tsx | wc -l)"
# Turns the namespace's loopback on (SIOCSIFFLAGS, IFF_UP); `ip` may be missing.
LOOPBACK_UP='import fcntl, socket, struct
fcntl.ioctl(socket.socket(), 0x8914, struct.pack("16sh14x", b"lo", 1))'
run_mode() {
  local dist=$DIST
  if [ "$1" = fixed ]; then
    dist=$WORK/web-fixed
    if [ ! -f "$dist/index.html" ]; then
      mkdir -p "$WORK/fixed"
      git -C "$REPO" archive HEAD | tar x -C "$WORK/fixed"
      [ -d "$WORK/fixed/node_modules" ] || cp -al "$REPO/node_modules" "$WORK/fixed/node_modules"
      (cd "$WORK/fixed" && patch -p1 <"$HERE/test_bugCR-D-9_fix.patch" && timeout 9m npx expo export --platform web --output-dir "$dist") >"$WORK/fix-build.log" 2>&1
    fi
  fi
  DIST=$dist MODE=$1 timeout 3m unshare -n bash -c 'python3 -c "$1" && exec node "$0"' \
    "$HERE/test_bugCR-D-9_older_copy.mjs" "$LOOPBACK_UP"
}

# The modes run side by side, each with its own network and database.
modes=("${@:-bug}")
pids=()
for mode in "${modes[@]}"; do
  run_mode "$mode" >"$WORK/run-$mode.log" 2>&1 &
  pids+=($!)
done
status=0
for index in "${!modes[@]}"; do
  code=0
  wait "${pids[$index]}" || code=$?
  [ "$code" = 0 ] || status=$code
  cat "$WORK/run-${modes[$index]}.log"
  echo "exit code of ${modes[$index]}: $code"
  echo
done
exit $status
