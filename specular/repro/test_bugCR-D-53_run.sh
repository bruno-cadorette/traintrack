#!/usr/bin/env bash
# Usage: test_bugCR-D-53_run.sh [new|old]
# Runs the CR-D-53 test on an unmodified copy of ed7b97c (new) or e2d8cde (old).
set -euo pipefail
which="${1:-new}"
here="$(cd "$(dirname "$0")" && pwd)"
repo="${TRAINTRACK_SRC:-$here/../.checkout}"
modules="${TRAINTRACK_NODE_MODULES:-$here/../.checkout/node_modules}"
case "$which" in
  new) rev=ed7b97c ;;
  old) rev=e2d8cde ;;
  *) echo "new or old?" >&2; exit 2 ;;
esac
copy="$(mktemp -d "${TMPDIR:-/tmp}/crd53-$which-XXXXXX")"
trap 'rm -rf "$copy"' EXIT
git -C "$repo" archive "$rev" -- . ':!specular' | tar -x -C "$copy"
# The checkout's only local change: the leaderboard address. Never the live server.
sed -i "s#^export const LEADERBOARD_URL = .*#export const LEADERBOARD_URL = 'http://127.0.0.1:18090';#" \
  "$copy/src/leaderboard/config.ts"
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$copy/src/leaderboard/config.ts"
ln -s "$(cd "$modules" && pwd)" "$copy/node_modules"
cp "$here/test_bugCR-D-53_old_name_on_boards.test.tsx" "$copy/tests/crd53.test.tsx"
cd "$copy"
echo "revision $rev ($which)"
# The two triggers do not depend on each other: one process each, at the same time.
status=0
pids=()
for part in a b; do
  CRD53_REVISION="$which" timeout 5m npx jest --maxWorkers=1 --testTimeout=60000 \
    tests/crd53.test.tsx -t "^\\($part\\)" >"$copy/$part.log" 2>&1 &
  pids+=($!)
done
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
cat "$copy/a.log" "$copy/b.log"
exit "$status"
