#!/usr/bin/env bash
# Takes the instrumentation out again. Only what apply.sh added is touched.
set -euo pipefail
HARNESS="$(cd "$(dirname "$0")" && pwd)"
SRC="${TRAINTRACK_SRC:-$HARNESS/../.checkout}"

if git -C "$SRC" apply -R --check "$HARNESS/patches/instrumentation.patch" 2>/dev/null; then
  git -C "$SRC" apply -R "$HARNESS/patches/instrumentation.patch"
elif grep -rqs "specular/trace" "$SRC/src" --include=*.ts --include=*.tsx --exclude-dir=specular; then
  echo "the emit points in $SRC were edited after apply.sh; save them with refresh-patch.sh first" >&2
  exit 1
fi
rm -rf "$SRC/src/specular" "$SRC/tests/specular"
echo "clean $SRC"
