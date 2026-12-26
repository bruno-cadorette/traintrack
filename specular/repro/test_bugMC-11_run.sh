#!/usr/bin/env bash
# Runs the MC-11 reproduction in a checkout of traintrack with its dependencies.
# Usage: test_bugMC-11_run.sh <checkout> <node_modules>
# Three independent shards run side by side; each has its own hard timeout.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
checkout=${1:?checkout}
modules=${2:?node_modules}
name=test_bugMC-11_change_while_loading.test.tsx
grep -q "http://127.0.0.1:18090" "$checkout/src/leaderboard/config.ts" || { echo "leaderboard is not local"; exit 2; }
linked=0
out=$(mktemp -d)
cleanup() { rm -f "$checkout/tests/$name"; if [ "$linked" = 1 ]; then rm -f "$checkout/node_modules"; fi; rm -rf "$out"; }
trap cleanup EXIT
if [ ! -e "$checkout/node_modules" ]; then ln -s "$modules" "$checkout/node_modules"; linked=1; fi
cp "$here/$name" "$checkout/tests/$name"
cd "$checkout"
echo "source: $(git rev-parse HEAD), local changes in src: $(git status --porcelain src App.tsx | wc -l)"
pids=()
for shard in "LEVEL 0" "LEVEL 1" "SWEEP"; do
  # --forceExit: animation loops of the app keep the process alive after the tests.
  timeout 90s node_modules/.bin/jest --runInBand --forceExit -t "$shard" "tests/$name" >"$out/$shard" 2>&1 &
  pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
cat "$out"/*
exit $status
