#!/usr/bin/env bash
# Runs the MC-3 reproduction in a TrainTrack checkout; exit 0 = no bug, 1 = bug seen.
#   $1            checkout (default: specular/.checkout, see prepare.sh)
#   NODE_MODULES  installed dependencies, linked in when the checkout has none
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/../.checkout}"
NODE_MODULES="${NODE_MODULES:-$HERE/../../node_modules}"
cd "$SRC" || exit 2
LINKED=
cleanup() { rm -rf tests/repro_mc3 repro_mc3.config.js; [ -z "$LINKED" ] || rm -f node_modules; }
trap cleanup EXIT
[ -e node_modules ] || { ln -s "$NODE_MODULES" node_modules; LINKED=1; }
mkdir -p tests/repro_mc3
cp "$HERE/test_bugMC-3_old_daily_erases_today.test.tsx" tests/repro_mc3/
echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android', testTimeout: 240000 };" > repro_mc3.config.js
export TZ=America/Toronto NODE_NO_WARNINGS=1
echo "checkout: $(git rev-parse --short HEAD 2>/dev/null || echo "copy without git"), changed app files: $(git diff --name-only HEAD -- src App.tsx 2>/dev/null | tr '\n' ' ')"
timeout 9m node node_modules/jest/bin/jest.js --config repro_mc3.config.js --runInBand --runTestsByPath tests/repro_mc3/test_bugMC-3_old_daily_erases_today.test.tsx 2>&1
