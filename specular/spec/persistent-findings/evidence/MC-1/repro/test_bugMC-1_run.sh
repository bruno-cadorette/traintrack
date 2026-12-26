#!/usr/bin/env bash
# Runs test_bugMC-1_old_game_screen.test.tsx against an unmodified checkout,
# as two independent jest processes side by side.
#   TRAINTRACK_SRC  checkout to test            NODE_MODULES  installed dependencies
# The tests assert the CORRECT behaviour: on the buggy code the four overwrite tests fail
# and the control passes.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "${TRAINTRACK_SRC:-$HERE/../.checkout}" && pwd)"
DEPS="${NODE_MODULES:-$HERE/../../node_modules}"
NAME=test_bugMC-1_old_game_screen.test.tsx
CONFIG="$SRC/jest.bugMC-1.config.js"
LOGS="$(mktemp -d)"
LINKED=
[ -e "$SRC/node_modules" ] || { ln -s "$DEPS" "$SRC/node_modules"; LINKED=1; }
cp "$HERE/$NAME" "$SRC/tests/$NAME"
echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android', testTimeout: 60000 };" > "$CONFIG"
trap 'rm -f "$SRC/tests/$NAME" "$CONFIG"; [ -z "$LINKED" ] || rm "$SRC/node_modules"; rm -r "$LOGS"' EXIT
echo "checkout $(git -C "$SRC" rev-parse --short HEAD), changes in src/: $(git -C "$SRC" status --porcelain -- src App.tsx | wc -l)"
cd "$SRC"
part() { timeout 3m npx jest --config "$CONFIG" --runInBand "tests/$NAME" -t "$2" > "$LOGS/$1" 2>&1; }
part 1 'counterexample|Inferno' & one=$!
part 2 'archive|free play' & two=$!
status=0
wait $one || status=1
wait $two || status=1
cat "$LOGS/1" "$LOGS/2"
exit $status
