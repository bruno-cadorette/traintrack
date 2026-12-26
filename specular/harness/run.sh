#!/usr/bin/env bash
# One command: instrument, build (typecheck), run the scenarios, collect and
# replay the traces, recount the coverage, take the instrumentation out again.
#
#   bash harness/run.sh            everything (about 5 minutes)
#   bash harness/run.sh reminder   only scenarios whose name contains "reminder"; no recount
#
#   KEEP=1            leave the checkout instrumented
#   TRAINTRACK_SRC    the checkout (default: specular/.checkout)
set -euo pipefail
HARNESS="$(cd "$(dirname "$0")" && pwd)"
OUT="$(dirname "$HARNESS")"
export TRAINTRACK_SRC="${TRAINTRACK_SRC:-$HARNESS/../.checkout}"
FILTER="${1:-}"

[ -d "$TRAINTRACK_SRC/node_modules" ] || { echo "run npm ci in $TRAINTRACK_SRC first" >&2; exit 1; }
[ -n "${KEEP:-}" ] || trap '"$HARNESS/clean.sh"' EXIT
"$HARNESS/apply.sh"

echo "== typecheck"
(cd "$TRAINTRACK_SRC" && npx tsc --noEmit)

echo "== scenarios"
mkdir -p "$OUT/traces"
node "$HARNESS/src/run-scenarios.mjs" "$TRAINTRACK_SRC" "$OUT/traces" "$FILTER"
echo "== replay"
if [ -n "$FILTER" ]; then
  python3 "$HARNESS/validate.py" $(ls "$OUT"/traces/*"$FILTER"*.ndjson)
else
  python3 "$HARNESS/coverage.py"
fi
