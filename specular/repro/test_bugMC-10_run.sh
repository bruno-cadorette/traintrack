#!/usr/bin/env bash
# Runs both MC-10 reproductions side by side against an unmodified checkout.
#   test_bugMC-10_run.sh [checkout with node_modules] [scratch dir]
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/../.checkout}"; WORK="${2:-$HERE/../confirmation/MC-10}"
SRC="$(cd "$SRC" && pwd)"; WORK="$(cd "$WORK" && pwd)"
NAME=test_bugMC-10_import_not_stored
[ -z "$(git -C "$SRC" status --porcelain -- src)" ] || { echo "src/ is modified in $SRC" >&2; exit 2; }
if [ ! -f "$WORK/build/web/index.html" ]; then
  (cd "$SRC" && CI=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 timeout 5m npx expo export --platform web --output-dir "$WORK/build/web")
fi
mkdir -p "$WORK/shots"
cp "$HERE/$NAME.test.tsx" "$SRC/tests/"; trap 'rm -f "$SRC/tests/$NAME.test.tsx"' EXIT
timeout 3m node "$HERE/$NAME.mjs" "$WORK/build/web" "$WORK/shots" > "$WORK/browser.log" 2>&1 & B=$!
(cd "$SRC" && timeout 3m npx jest --maxWorkers=1 --verbose "tests/$NAME.test.tsx") > "$WORK/component.log" 2>&1 & C=$!
wait $B; b=$?; wait $C; c=$?
echo "##### source $(git -C "$SRC" rev-parse --short HEAD), src/ unmodified"
echo "##### browser (exit $b)"; cat "$WORK/browser.log"
echo "##### component (exit $c)"; cat "$WORK/component.log"
[ $b -eq 0 ] && [ $c -eq 0 ]
