#!/usr/bin/env bash
# Runs the MC-29 reproduction against a TrainTrack checkout: ./test_bugMC-29_run.sh [source dir]
# The test is copied into <source>/tests for the run and removed afterwards.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(dirname "$here")"
src="$(cd "${1:-${TRAINTRACK_SRC:-$out/.checkout}}" && pwd)"
modules="${TRAINTRACK_NODE_MODULES:-$out/.checkout/node_modules}"
name=test_bugMC-29_cleared_message.test.tsx
linked=
cleanup() { rm -f "$src/tests/$name"; if [ -n "$linked" ]; then rm -f "$src/node_modules"; fi; }
trap cleanup EXIT
if [ ! -e "$src/node_modules" ]; then ln -s "$modules" "$src/node_modules"; linked=1; fi
cp "$here/$name" "$src/tests/$name"
cd "$src"
echo "source: $(git rev-parse --short HEAD 2>/dev/null || echo '?')  $src"
timeout 10m npx jest --maxWorkers=1 --silent --verbose "tests/$name" 2>&1
