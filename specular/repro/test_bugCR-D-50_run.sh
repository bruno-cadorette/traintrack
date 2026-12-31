#!/usr/bin/env bash
# CR-D-50. Usage:
#   [TRAINTRACK_SRC=<checkout>] [NODE_MODULES=<dir>] [REV=<git rev>] [PATCH=<file>] \
#     [CRD50_EXPECT=open|locked] [CASES=<jest -t pattern>] [WORK_DIR=<dir>] ./test_bugCR-D-50_run.sh
# Works on a temporary copy: the checkout is never modified. Offline.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
src=$(cd "${TRAINTRACK_SRC:-$here/../.checkout}" && pwd)
modules=${NODE_MODULES:-$src/node_modules}
[ -d "$modules/jest" ] || { echo "no installed dependencies in $modules" >&2; exit 2; }
rev=${REV:-HEAD}
# WORK_DIR: an empty or not yet existing directory to keep, so that reruns find jest's cache warm.
if [ -n "${WORK_DIR:-}" ]; then
  work=$WORK_DIR
  mkdir -p "$work"
else
  work=$(mktemp -d "${TMPDIR:-/tmp}/crd50.XXXXXX")
  trap 'rm -rf "$work"' EXIT
fi
git -C "$src" archive "$rev" -- . ':!specular' | tar -x -C "$work"
ln -sfn "$modules" "$work/node_modules"
# The committed address is the live leaderboard: never leave it in the copy.
config=$work/src/leaderboard/config.ts
sed -i "s#^export const LEADERBOARD_URL = .*#export const LEADERBOARD_URL = 'http://127.0.0.1:18090';#" "$config"
if [ "$(grep -c '^export const LEADERBOARD_URL = ' "$config")" != 1 ] ||
  ! grep -qxF "export const LEADERBOARD_URL = 'http://127.0.0.1:18090';" "$config"; then
  echo "could not redirect the leaderboard address, stopping" >&2
  exit 3
fi
if [ -n "${PATCH:-}" ]; then
  patch -s -d "$work" -p1 < "$PATCH"
  echo "patch applied: $(basename "$PATCH")"
fi
name=test_bugCR-D-50_untouched_leave_opens_zone.test.tsx
cp "$here/$name" "$work/tests/$name"
echo "source: $(git -C "$src" rev-parse --short "$rev"), expected after leaving: zone 2 ${CRD50_EXPECT:-open}"
cd "$work"
status=0
export DEBUG_PRINT_LIMIT=0
timeout 4m npx --no-install jest --maxWorkers=2 "tests/$name" ${CASES:+-t "$CASES"} 2>&1 || status=$?
echo "jest status: $status"
exit "$status"
