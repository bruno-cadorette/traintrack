#!/usr/bin/env bash
# Runs the MC-12 reproduction against an unmodified checkout.
#   SRC   checkout to test (default: specular/.checkout, see prepare.sh)
#   DEPS  node_modules matching the checkout's package-lock.json
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${SRC:-$HERE/../.checkout}"
DEPS="${DEPS:-$HERE/../../node_modules}"
NAME=test_bugMC-12_first_change_of_day.test.tsx

SRC="$(cd "$SRC" && pwd)"
LINKED=0
if [ ! -e "$SRC/node_modules" ]; then
  ln -s "$DEPS" "$SRC/node_modules"
  LINKED=1
fi
cleanup() {
  rm -f "$SRC/tests/$NAME"
  if [ "$LINKED" = 1 ]; then rm -f "$SRC/node_modules"; fi
}
trap cleanup EXIT
cp "$HERE/$NAME" "$SRC/tests/$NAME"

cd "$SRC"
echo "source: $(git rev-parse --short HEAD), changes under src/: $(git status --porcelain -- src App.tsx | wc -l)"
TZ=America/Toronto timeout 5m npx jest --maxWorkers=2 "tests/$NAME" "$@"
