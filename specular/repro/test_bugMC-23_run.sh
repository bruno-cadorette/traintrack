#!/usr/bin/env bash
# Runs test_bugMC-23_settled_message_skipped.test.tsx on three copies of the app:
#   new    ed7b97c, unchanged                        -> the bug is asserted
#   fixed  ed7b97c + one line in deliver()           -> the right result is asserted (control)
#   old    e2d8cde, the version before the update    -> the right result is asserted (control)
# Usage: test_bugMC-23_run.sh [new|fixed|old ...]  (default: new; several run side by side)      TRAINTRACK_SRC = a checkout with node_modules
# Offline: fetch is replaced in the test, and every copy points to 127.0.0.1:18090.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "${TRAINTRACK_SRC:-$HERE/../.checkout}" && pwd)"
TEST=test_bugMC-23_settled_message_skipped.test.tsx
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
run() {
  local variant=$1 copy revision expect old
  copy="$TMP/$variant"
  mkdir "$copy"
  revision=ed7b97c expect=stuck old=0
  case "$variant" in
    new) ;;
    fixed) expect=converges ;;
    old) revision=e2d8cde expect=converges old=1 ;;
    *) echo "unknown variant $variant" >&2; return 2 ;;
  esac
  git -C "$SRC" archive "$revision" -- . ':!specular' | tar -x -C "$copy"
  sed -i "s|^export const LEADERBOARD_URL = .*|export const LEADERBOARD_URL = 'http://127.0.0.1:18090';|" "$copy/src/leaderboard/config.ts"
  if [ "$variant" = fixed ]; then
    sed -i "s|^    const deliver = async () => {\$|&\n      // Until the answer, nobody knows what the server holds.\n      settledKeyRef.current = null;|" "$copy/src/leaderboard/LeaderboardSync.tsx"
    diff -u <(git -C "$SRC" show ed7b97c:src/leaderboard/LeaderboardSync.tsx) "$copy/src/leaderboard/LeaderboardSync.tsx" || true
  fi
  ln -s "$SRC/node_modules" "$copy/node_modules"
  cp "$HERE/$TEST" "$copy/tests/$TEST"
  echo "===== $variant ($revision), expecting: $expect"
  (cd "$copy" && MC23_EXPECT=$expect MC23_OLD_CLIENT=$old timeout 5m npx jest --runInBand --runTestsByPath "tests/$TEST" 2>&1)
}
[ $# -gt 0 ] || set -- new
pids=()
for variant in "$@"; do
  run "$variant" > "$TMP/$variant.log" 2>&1 &
  pids+=($!)
done
status=0
for pid in "${pids[@]}"; do wait "$pid" || status=1; done
for variant in "$@"; do cat "$TMP/$variant.log"; done
exit $status
