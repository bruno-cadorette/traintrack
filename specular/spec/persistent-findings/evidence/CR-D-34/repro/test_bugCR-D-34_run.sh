#!/usr/bin/env bash
# Runs the CR-D-34 reproduction in a source checkout. Usage: run.sh [checkout] [patch]
# With a patch, it is applied for the run and reverted afterwards.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="${1:-$HERE/../.checkout}"
PATCH="${2:-}"
DEPS="${DEPS:-$HERE/../../node_modules}"
cd "$SRC" || exit 2
NAME=bugCR-D-34_lost_streak_reminder.test.tsx
LINKED=0
cleanup() {
  rm -f "tests/$NAME" jest.crd34.config.js
  [ "$LINKED" = 1 ] && rm -f node_modules
  [ -n "$PATCH" ] && git apply -R "$PATCH"
}
if [ -n "$PATCH" ]; then git apply "$PATCH" || exit 2; fi
trap cleanup EXIT
if [ ! -e node_modules ]; then ln -s "$DEPS" node_modules; LINKED=1; fi
cp "$HERE/test_$NAME" "tests/$NAME"
# The project's own configuration, resolved for Android.
echo "module.exports = { ...require('./jest.config.js'), preset: 'jest-expo/android' };" > jest.crd34.config.js
export TZ=America/Toronto
timeout 8m npx --no-install jest -c jest.crd34.config.js --maxWorkers=2 --testTimeout=120000 "tests/$NAME" 2>&1
echo "jest exit code: $?"
