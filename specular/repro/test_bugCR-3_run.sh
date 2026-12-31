#!/bin/bash
# Runs the CR-3 reproduction. TRAINTRACK_SRC: source to test; NODE_MODULES: installed dependencies.
# The parts are independent jest processes, run side by side.
here=$(cd "$(dirname "$0")" && pwd)
SRC=${TRAINTRACK_SRC:-$here/../.checkout}
NODE_MODULES=${NODE_MODULES:-$here/../.checkout/node_modules}
SRC=$(cd "$SRC" && pwd) || exit 2
[ -e "$SRC/node_modules" ] || ln -s "$(realpath "$NODE_MODULES")" "$SRC/node_modules"
name=test_bugCR-3_import_over_won_board.test.tsx
cp "$here/$name" "$SRC/tests/$name"
out=$(mktemp -d)
trap 'rm -rf "$out"; rm -f "$SRC/tests/$name"' EXIT
echo "source: ${LABEL:-$SRC}"
cd "$SRC" || exit 2
i=0
for part in 'Inferno level 1: from' 'Inferno level 1: CONTROL|campaign|under way' 'weekly' \
  'archive|free board|named save|typed name'; do
  i=$((i + 1))
  DEBUG_PRINT_LIMIT=0 timeout 240 npx jest --runInBand "tests/$name" -t "$part" > "$out/$i" 2>&1 &
done
wait
status=0
for f in "$out"/*; do
  grep -aE '^\[CR-3\]|✓|✕|^Tests:' "$f"
  grep -aq '^Tests:' "$f" || { echo "part did not finish:"; tail -30 "$f"; }
  grep -aqE '^Tests:.*failed' "$f" && status=1
done
echo "jest status: $status (1: an imported save was changed)"
exit $status
