#!/usr/bin/env bash
# Runs test_bugMC-4_import_during_game.test.tsx on an unmodified checkout.
#   test_bugMC-4_run.sh [checkout]     DEPS=<dir with node_modules>
# The scenarios are independent, so two groups run at the same time (one jest
# process each); the run fails unless the groups add up to every case.
# It adds two untracked files to the checkout (a link to node_modules when there
# is none, and a copy of the test) and removes them at the end.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/../.checkout}"
DEPS="${DEPS:-$HERE/../..}"
TEST=test_bugMC-4_import_during_game.test.tsx
CASES=9
GROUPS_=("daily game open|Inferno level|level of zone 2" "campaign level finished|hint taken")
cd "$SRC" || exit 1
LOGS="$(mktemp -d)"
LINKED=
cleanup() { rm -f "tests/$TEST"; [ -z "$LINKED" ] || rm -f node_modules; rm -rf "$LOGS"; }
trap cleanup EXIT
if [ ! -e node_modules ]; then ln -s "$DEPS/node_modules" node_modules; LINKED=1; fi
cp "$HERE/$TEST" "tests/$TEST"
echo "source: $(git rev-parse --short HEAD), changed files under src/: $(git status --porcelain -- src App.tsx | wc -l)"
pids=()
for i in "${!GROUPS_[@]}"; do
  timeout 3m npx jest -i --runTestsByPath "tests/$TEST" -t "${GROUPS_[$i]}" >"$LOGS/$i" 2>&1 &
  pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
cat "$LOGS"/*
passed=$(cat "$LOGS"/* | grep -c '^ *✓')
echo "cases passed: $passed of $CASES, jest status: $status"
[ "$status" = 0 ] && [ "$passed" = "$CASES" ]
