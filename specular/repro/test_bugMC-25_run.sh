#!/usr/bin/env bash
# Runs the MC-25 reproduction against an unmodified checkout of ed7b97c.
#   TRAINTRACK_SRC  the checkout, with node_modules (default: specular/.checkout)
#   arguments       jest -t patterns to run (default: all the tests)
# Each test has its own app, storage and clock, so the parts run side by side in
# single-worker jest processes, four at most.
# The "BUG" tests state the correct behaviour: they FAIL while the defect is there.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
export NAME="test_bugMC-25_$$.test.tsx"
LOGS="$(mktemp -d)"; export LOGS
trap 'rm -f "$SRC/tests/$NAME"; rm -rf "$LOGS"' EXIT
[ $# -gt 0 ] || set -- 'weekly.*control' 'weekly.*BUG' 'Inferno.*control' 'Inferno.*BUG' 'archive day'
cp "$HERE/test_bugMC-25_study_time_refused.test.tsx" "$SRC/tests/$NAME"
cd "$SRC"
echo "commit $(git rev-parse --short HEAD); changed under src/: $(git diff --name-only -- src | tr '\n' ' ')"
printf '%s\0' "$@" | xargs -0 -P 4 -I{} bash -c \
  'timeout 5m npx jest --runInBand "tests/$NAME" -t "$1" > "$LOGS/${1//[^A-Za-z]/_}" 2>&1' _ {}
status=$?
for log in "$LOGS"/*; do echo "=== $(basename "$log")"; cat "$log"; done
exit $status
