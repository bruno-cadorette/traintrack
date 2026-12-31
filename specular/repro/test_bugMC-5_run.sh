#!/usr/bin/env bash
# Runs the MC-5 reproduction against an unmodified checkout of the app.
#   usage: test_bugMC-5_run.sh [checkout] [jest arguments...]
# NODE_MODULES: installed dependencies, linked into the checkout for the run only.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
app="${1:-$here/../.checkout}"
[ $# -gt 0 ] && shift
modules="${NODE_MODULES:-$here/../../node_modules}"
name=test_bugMC-5_undo_redo_won_board.test.tsx
cd "$app"
linked=0
cleanup() {
  rm -f "tests/$name"
  [ "$linked" = 1 ] && rm -f node_modules
  return 0
}
trap cleanup EXIT
if [ ! -e node_modules ]; then ln -s "$modules" node_modules; linked=1; fi
cp "$here/$name" "tests/$name"
echo "app: $(git rev-parse --short HEAD), changes under src/: $(git status --porcelain -- src App.tsx | wc -l)"
timeout 10m npx jest --maxWorkers=2 --verbose "tests/$name" "$@" 2>&1
