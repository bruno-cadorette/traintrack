#!/usr/bin/env bash
# Runs the CR-D-18 reproduction in the finding's worktree and removes its files afterwards.
set -u
OUT="$(cd "$(dirname "$0")/.." && pwd)"
WT=$OUT/.checkout
SRC=specular/.checkout
T=$WT/tests/repro_CR-D-18
LINKED=0
if [ ! -e "$WT/node_modules" ]; then ln -s "$SRC/node_modules" "$WT/node_modules"; LINKED=1; fi
cleanup() { rm -rf "$T"; [ "$LINKED" = 1 ] && rm -f "$WT/node_modules"; }
trap cleanup EXIT
mkdir -p "$T/old"
cp "$OUT/repro/test_bugCR-D-18_newer_fields_silent_reset.test.tsx" "$T/"
# Builds that introduced or changed the newer fields; all use storage key progress-v2.
for sha in 0f31d61 ff53adb 2263b25 3a75e0a 7ce2e30 4069137 c87ac83 2cbbbd9; do
  mkdir -p "$T/old/$sha"
  git -C "$WT" archive "$sha" src assets | tar -x -C "$T/old/$sha"
done
cd "$WT" && timeout 9m npx jest --maxWorkers=2 --testTimeout=400000 tests/repro_CR-D-18/test_bugCR-D-18 2>&1
