#!/bin/sh
# Runs the CR-D-40 reproduction. Usage: test_bugCR-D-40_run.sh [--with-fix] [extra jest arguments]
#   default     unmodified source, in the finding's worktree
#   --with-fix  same test on a temporary copy of the same commit with the candidate fix applied
#   DEPS        node_modules of a checkout of the same commit (offline, nothing is downloaded)
HERE=$(cd "$(dirname "$0")" && pwd)
TREE=${TREE:-$HERE/../.checkout}
DEPS=${DEPS:-$HERE/../../node_modules}
TEST=tests/test_bugCR-D-40_hint_flag_after_win.test.tsx
LINKED=
COPY=
cleanup() {
  cd /
  if [ -n "$COPY" ]; then
    rm -rf "$COPY"
  else
    rm -f "$TREE/$TEST"
    [ -n "$LINKED" ] && rm -f "$TREE/node_modules"
  fi
}
trap cleanup EXIT INT TERM
cd "$TREE" || exit 2
echo "== source: $(git rev-parse --short HEAD), modified source files: $(git status --short src | wc -l) =="
if [ "$1" = --with-fix ]; then
  shift
  COPY=$(mktemp -d /tmp/crd40-fix.XXXXXX) || exit 2
  git archive HEAD | tar -x -C "$COPY" && cd "$COPY" || exit 2
  patch -s -p1 < "$HERE/test_bugCR-D-40_fix.patch" || exit 2
  echo "== candidate fix applied to a temporary copy =="
fi
[ -e node_modules ] || { ln -s "$DEPS" node_modules && LINKED=1; }
cp "$HERE/test_bugCR-D-40_hint_flag_after_win.test.tsx" "$TEST"
timeout 3m npx jest --maxWorkers=2 --verbose "$TEST" "$@" 2>&1
