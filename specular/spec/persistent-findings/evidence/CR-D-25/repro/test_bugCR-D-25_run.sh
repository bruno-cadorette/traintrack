#!/usr/bin/env bash
# Runs the CR-D-25 reproduction inside its own worktree, against unmodified app source.
# The tests share nothing across the two parts, so these run as two jest processes.
#   SRC   checkout to test    DEPS  installed node_modules of the same package-lock
#   bash test_bugCR-D-25_run.sh [name filter]     one process with only that filter
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${SRC:-$HERE/../.checkout}"
DEPS="${DEPS:-$HERE/../../node_modules}"
cd "$SRC" || exit 1
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" src/leaderboard/config.ts || exit 1
echo "source: $(git rev-parse --short HEAD), modified app files: $(git status --porcelain -- src App.tsx | wc -l)"
TEST=tests/specularCRD25.test.tsx
OUT="$(mktemp -d)"
cleanup() { rm -f "$TEST"; [ ! -L node_modules ] || rm node_modules; rm -rf "$OUT"; }
trap cleanup EXIT
[ -e node_modules ] || ln -s "$DEPS" node_modules
cp "$HERE/test_bugCR-D-25_clock_set_back.test.tsx" "$TEST"
if [ $# -gt 0 ]; then PARTS=("$1"); else PARTS=("daily game|BUG weekly" "BUG archive|CONTROL weekly"); fi
pids=()
for i in "${!PARTS[@]}"; do
  TZ=UTC timeout 60 npx jest --runInBand --bail --silent --colors=false "$TEST" -t "${PARTS[$i]}" >"$OUT/$i" 2>&1 &
  pids+=($!)
done
status=0
for i in "${!pids[@]}"; do
  wait "${pids[$i]}" || status=1
  echo "=== ${PARTS[$i]}"; cat "$OUT/$i"
done
exit $status
