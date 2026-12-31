#!/usr/bin/env bash
# usage: test_bugCR-2_run.sh CHECKOUT [OLD_CHECKOUT [MASK_OFF_CHECKOUT]]
# OLD_CHECKOUT is e2d8cde; MASK_OFF_CHECKOUT is ed7b97c with test_bugCR-2_mask_off.patch.
# Each checkout needs node_modules (a link is enough). Runs the independent parts
# side by side, in about 20 seconds. Nothing leaves the machine.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
part() { # checkout, file, test name pattern, label
  local src; src="$(cd "$1" && pwd)"
  grep -q "'http://127.0.0.1:18090'" "$src/src/leaderboard/config.ts" || { echo "leaderboard is not local"; return 1; }
  local copy="$src/tests/_$4.test.tsx"
  cp "$HERE/test_bugCR-2_$2.test.tsx" "$copy"
  (cd "$src" && timeout 4m npx jest --runInBand "$copy" -t "$3"); local code=$?
  rm -f "$copy"
  return $code
}
pids=(); names=()
start() { part "$@" > "$OUT/$4" 2>&1 & pids+=($!); names+=("$4"); }
start "$1" navigation_stacks 'table|normal' stacks
start "$1" navigation_stacks 'double touch' stacks-double-touch
start "$1" slot_guards '.' guards
start "$1" app_games '^[ACDEGHM] ' app-games
start "$1" app_games '^[BFKL] ' app-shared-slots
status=0
for i in "${!pids[@]}"; do wait "${pids[$i]}" || { status=1; echo "FAILED: ${names[$i]}"; }; done
if [ $# -gt 1 ]; then start "$2" app_games '^[DEM] ' previous-version; old=${pids[-1]}; fi
if [ $# -gt 2 ]; then start "$3" app_games '^[KL] ' mask-off; mask=${pids[-1]}; fi
if [ $# -gt 1 ]; then wait "$old" || { status=1; echo "FAILED: previous-version"; }; fi
if [ $# -gt 2 ]; then
  if wait "$mask"; then status=1; echo "UNEXPECTED: K and L pass without the mask"; else echo "as expected, K and L fail without the mask"; fi
fi
for name in "${names[@]}"; do
  echo "=== $name"
  grep -vE '^\s*at |○|^\s*$|plashscreen|SplashScreen|splash screen|console\.warn|^\s*>?\s*[0-9]* \||^Ran all' "$OUT/$name"
done
exit $status
