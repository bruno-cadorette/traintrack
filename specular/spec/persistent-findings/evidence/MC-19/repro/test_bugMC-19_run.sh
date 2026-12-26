#!/usr/bin/env bash
# MC-19: runs the reproduction in the finding's worktree and removes what it adds.
# Usage: test_bugMC-19_run.sh   (NODE_MODULES=<dir> to use other installed dependencies)
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tree="${WORKTREE:-$here/../.checkout}"
modules="${NODE_MODULES:-$here/../../node_modules}"
name=test_bugMC-19_name_cleared.test.tsx
cd "$tree"
linked=
cleanup() { rm -f "tests/$name"; if [ -n "$linked" ]; then rm -f node_modules; fi; }
trap cleanup EXIT
if [ ! -e node_modules ]; then ln -s "$modules" node_modules; linked=1; fi
cp "$here/$name" "tests/$name"
echo "source: $(git rev-parse --short HEAD), changes in src/: $(git status --porcelain -- src App.tsx | wc -l)"
# Each test gets its own Jest process: a restart is a real one, and the tests that
# do not need each other run side by side, two at a time.
logs="$(mktemp -d)"
export MC19_STATE="$logs/state.json"
run() { timeout 90 npx jest --runInBand --forceExit "tests/$name" -t "$1" > "$logs/$2.log" 2>&1; }
status=0
run 'real app' 1 & first=$!
run 'providers only' 4 & fourth=$!
wait $first || status=1
wait $fourth || status=1
run 'after restart' 2 & second=$!
run 'other phone' 3 & third=$!
wait $second || status=1
wait $third || status=1
cat "$logs"/[1-4].log
rm -rf "$logs"
exit $status
