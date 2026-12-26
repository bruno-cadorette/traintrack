#!/usr/bin/env bash
# CR-D-39. Usage: test_bugCR-D-39_run.sh [fixed]
#   (no argument)  the original source: the three cases FAIL on the "2nd win" line = the bug
#   fixed          a temporary copy with test_bugCR-D-39_fix.patch applied: they pass
# The cases (weekly, hell, free play) run as parallel jest processes, JOBS at a time.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
home="$(cd "$here/../.checkout" && pwd)"
main="$(dirname "$(git -C "$home" rev-parse --path-format=absolute --git-common-dir)")"
export name=bugCRD39.test.tsx
tmp="$(mktemp -d)"; export logs="$tmp/logs"; mkdir "$logs"
wt="$home"; what="original source"; linked=
if [ "${1:-}" = fixed ]; then
  wt="$tmp/src"; what="temporary copy + test_bugCR-D-39_fix.patch"
  mkdir "$wt"; git -C "$home" archive HEAD | tar -x -C "$wt"
  patch -s -p1 -d "$wt" <"$here/test_bugCR-D-39_fix.patch" || exit 2
fi
[ -e "$wt/node_modules" ] || { ln -s "$main/node_modules" "$wt/node_modules"; linked=1; }
cp "$here/test_bugCR-D-39_replay_tickets.test.tsx" "$wt/tests/$name"
cleanup() { rm -f "$wt/tests/$name"; [ -z "$linked" ] || rm -f "$wt/node_modules"; rm -rf "$tmp"; }
trap cleanup EXIT
cd "$wt"
run_case() {
  DEBUG_PRINT_LIMIT=0 timeout 4m npx jest --runInBand "tests/$name" -t "^$1:" >"$logs/$1" 2>&1
  echo "jest exit ($1): $?" >>"$logs/$1"
}
export -f run_case
printf '%s\0' weekly hell 'free play' | xargs -0 -P "${JOBS:-3}" -I{} bash -c 'run_case "$1"' _ {}
echo "source: $what (commit $(git -C "$home" rev-parse --short HEAD))"
for case in weekly hell 'free play'; do
  echo "=================== $case ==================="
  # Leaves out colours, stack frames and the Expo splash-screen warning, unrelated to this test.
  sed "s/$(printf '\033')\[[0-9;]*m//g" "$logs/$case" | grep -vE '^\s+at ' |
    sed '/console.warn/,/^ *11 |/d' | cat -s
done
