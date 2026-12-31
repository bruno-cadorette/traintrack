#!/usr/bin/env bash
# Runs the CR-5 reproduction in a checkout of ed7b97c that has its node_modules.
# The tests do not depend on each other: three groups run at the same time.
#   TRAINTRACK_SRC   the checkout (default: specular/.checkout)
# No request leaves the machine: `fetch` is replaced for the whole test.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
OUT="$(mktemp -d)"
cp "$HERE/test_bugCR-5_tickets_on_wrong_day.test.tsx" "$SRC/tests/zz_bugCR-5.test.tsx"
trap 'rm -f "$SRC/tests/zz_bugCR-5.test.tsx"; rm -rf "$OUT"' EXIT
cd "$SRC"
status=0
pids=()
for group in 'BUG' 'CONTROL' 'the rest of the Scenario'; do
  timeout 3m npx jest --runInBand --verbose --colors=false tests/zz_bugCR-5.test.tsx -t "$group" \
    >"$OUT/$group.log" 2>&1 &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
for group in 'BUG' 'CONTROL' 'the rest of the Scenario'; do
  echo "=== $group"
  grep -E '^SEEN|✓|✕|^Tests:|^Time:|●|Expected|Received|^    >' "$OUT/$group.log"
done
echo "exit status $status"
exit $status
