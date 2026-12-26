#!/usr/bin/env bash
# MC-21: runs both tests against an unmodified checkout.
#   bash test_bugMC-21_run.sh <checkout with node_modules>
# The jest assertions state the CORRECT behaviour: the two "background" cases must fail while the
# bug exists, and the two "killed" controls must pass. The browser test exits 0 when the bug shows.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$(cd "$1" && pwd)"
WORK="$(mktemp -d /tmp/mc21-run-XXXX)"
COPY="$SRC/tests/zz_bugMC-21.test.tsx"
trap 'rm -f "$COPY"; rm -rf "$WORK"' EXIT
cd "$SRC"
echo "checkout $(git rev-parse --short HEAD), modified source files: $(git status --porcelain -- src App.tsx index.ts | wc -l)"
cp "$HERE/test_bugMC-21_away_counts_as_play.test.tsx" "$COPY"
# The jest part and the web export do not depend on each other; the browser test needs both.
MC21_ROUTES="$WORK/routes.json" timeout 3m npx jest --maxWorkers=1 "$COPY" > "$WORK/jest.log" 2>&1 & JEST=$!
CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 timeout 5m npx expo export --clear --max-workers 2 --platform web --output-dir "$WORK/dist" > "$WORK/export.log" 2>&1 & EXPORT=$!
wait $JEST; JEST_CODE=$?
wait $EXPORT || { tail -30 "$WORK/export.log"; exit 2; }
echo "== native code path, 8 h (jest)"
cat "$WORK/jest.log"
echo "jest exit code: $JEST_CODE"
echo "== real browser, real clock (web export)"
timeout 4m node "$HERE/test_bugMC-21_away_counts_as_play.mjs" "$WORK/dist" "$WORK/routes.json"
echo "browser test exit code: $?"
