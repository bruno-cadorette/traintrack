#!/usr/bin/env bash
# Runs the CR-D-11 reproduction in a temporary copy of the checkout, so no source file changes.
#   test_bugCR-D-11_run.sh [CHECKOUT] [OTHER_BUILD] [NODE_MODULES]
# OTHER_BUILD comes from: gh api repos/bruno-cadorette/traintrack/tarball/c077a6316 (read-only)
# Part A and parts B + C are independent, so they run as two jest processes at once.
set -uo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
finding="$here/../confirmation/CR-D-11"
checkout="${1:-$finding/worktree}"
other="${2:-$finding/other-build}"   # tree of commit c077a6316, branch ccr-85c2254f-lb8htw
modules="${3:-$here/../../node_modules}"
tmp="$(mktemp -d /tmp/cr-d11.XXXXXX)"
trap 'rm -rf "$tmp"' EXIT
cp -r "$checkout"/{App.tsx,src,assets,tests,app.json,babel.config.js,jest.config.js,jest.setup.js,package.json,tsconfig.json} "$tmp"/ || exit 2
mkdir -p "$tmp/tests/cr-d11/other"
cp -r "$other"/{App.tsx,src,assets} "$tmp/tests/cr-d11/other"/ || exit 2
# That branch still names the live leaderboard. fetch is stubbed, but never keep the address.
sed -i "s#https://[^']*#http://127.0.0.1:18090#" "$tmp/tests/cr-d11/other/src/leaderboard/config.ts"
grep -rq "leaderboard.miclamb.com" "$tmp/src" "$tmp/tests/cr-d11/other/src" --include=config.ts && { echo "live leaderboard URL left"; exit 2; }
cp "$here/test_bugCR-D-11_silent_import_loss.test.tsx" "$tmp/tests/cr-d11/"
ln -s "$modules" "$tmp/node_modules"
cd "$tmp"
part() { DEBUG_PRINT_LIMIT=0 timeout 3m npx --no-install jest --maxWorkers=1 --silent --testTimeout=60000 -t "$1" tests/cr-d11/test_bugCR-D-11 >"$tmp/$2.log" 2>&1; echo "exit $?" >>"$tmp/$2.log"; }
part '^A\.' a & part '^(B|C)\.' bc & wait
cat "$tmp/a.log" "$tmp/bc.log"
! grep -q '^exit [1-9]' "$tmp/a.log" "$tmp/bc.log"
