#!/usr/bin/env bash
# Runs test_bugMC-28_remount_hides_failed_write.test.tsx on copies of the app:
#   new    ed7b97c, unchanged                          -> the bug is asserted
#   fixed  ed7b97c + the candidate fix below           -> the player must be told (control)
#   old    e2d8cde, the version before the update      -> the app shows what is stored (control)
# Usage: test_bugMC-28_run.sh [new|fixed|old ...]  (default: new; several run side by side)      TRAINTRACK_SRC = a checkout with node_modules
# Offline: fetch is replaced in the test, and every copy points to 127.0.0.1:18090.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "${TRAINTRACK_SRC:-$HERE/../.checkout}" && pwd)"
TEST=test_bugMC-28_remount_hides_failed_write.test.tsx
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
run() {
  local variant=$1 copy="$TMP/$1" revision=ed7b97c expect=silent
  mkdir "$copy"
  case "$variant" in
    new) ;;
    fixed) expect=told ;;
    old) revision=e2d8cde expect=old ;;
    *) echo "unknown variant $variant" >&2; return 2 ;;
  esac
  git -C "$SRC" archive "$revision" -- . ':!specular' | tar -x -C "$copy"
  sed -i "s|^export const LEADERBOARD_URL = .*|export const LEADERBOARD_URL = 'http://127.0.0.1:18090';|" "$copy/src/leaderboard/config.ts"
  if [ "$variant" = fixed ]; then
    # The new provider writes the queued save again, so that it hears the outcome.
    sed -i "s|return { document: newestWrite.document, found: true, canPersist: true };|return { document: newestWrite.document, found: true, canPersist: true, unwritten: true };|; s|^export type ProgressLoadResult = {\$|&\n  unwritten?: boolean;|" "$copy/src/storage/progressStorage.ts"
    sed -i "s|if (unsavedRef.current.length > 0) {|if (unsavedRef.current.length > 0 \|\| result.unwritten) {|" "$copy/src/state/ProgressProvider.tsx"
    for file in src/storage/progressStorage.ts src/state/ProgressProvider.tsx; do
      diff -u <(git -C "$SRC" show "ed7b97c:$file") "$copy/$file" || true
    done
  fi
  ln -s "$SRC/node_modules" "$copy/node_modules"
  cp "$HERE/$TEST" "$copy/tests/$TEST"
  echo "===== $variant ($revision), expecting: $expect"
  (cd "$copy" && RNTL_SKIP_AUTO_CLEANUP=true MC28_EXPECT=$expect timeout 8m npx jest --runInBand --runTestsByPath "tests/$TEST" 2>&1)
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
