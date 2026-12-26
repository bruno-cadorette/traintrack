#!/usr/bin/env bash
# CR-D-17. Usage: test_bugCR-D-17_run.sh   (offline; measured 6 minutes, most of it compiling 19 versions)
#   CR17_SEED / CR17_SESSIONS change the generated play; CR17_REPO the git checkout.
# Works on copies in a temporary folder; the repository is only read.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=${CR17_REPO:-$HERE/../..}
HEAD_VERSION=cef8782
# Every commit that changed what the '@traintrack/progress-v2' document holds or who writes it.
VERSIONS="b3cd26e f237ab9 c0ce59b 0f31d61 6009f5a a0b76bd ff53adb 2263b25 3a75e0a 3e85d01
7ce2e30 4069137 a88333f e373e21 c87ac83 2cbbbd9 6dad155 8ae7b00 $HEAD_VERSION"

if [ "${1:-}" = "--generate" ]; then            # internal: one version
  cd "$CR17_WORK/$2" || exit 1
  CR17_OUT="$CR17_WORK/saves/$2.jsonl" timeout 4m npx jest --runInBand tests/cr17gen.test.tsx \
    > "$CR17_WORK/$2.log" 2>&1
  echo "  $2 exit=$? $(grep -h '^GEN' "$CR17_WORK/$2.log")"
  exit 0
fi

export CR17_WORK=$(mktemp -d /tmp/cr17-XXXXXX) CR17_SEED=${CR17_SEED:-2026} CR17_SESSIONS=${CR17_SESSIONS:-12}
mkdir "$CR17_WORK/saves"
for version in $VERSIONS; do
  mkdir "$CR17_WORK/$version"
  git -C "$REPO" archive "$version" | tar -x -C "$CR17_WORK/$version"
  ln -s "$REPO/node_modules" "$CR17_WORK/$version/node_modules"
  cp "$HERE/test_bugCR-D-17_writers.gen.tsx" "$CR17_WORK/$version/tests/cr17gen.test.tsx"
done
HEAD_DIR=$CR17_WORK/$HEAD_VERSION
cp "$HERE/test_bugCR-D-17_warning_lost.test.tsx" "$HEAD_DIR/tests/cr17warning.test.tsx"
cp "$HERE/test_bugCR-D-17_reachability.test.ts" "$HEAD_DIR/tests/cr17reach.test.ts"

(cd "$HEAD_DIR" && timeout 4m npx jest --runInBand tests/cr17warning.test.tsx \
  > "$CR17_WORK/warning.log" 2>&1) &
warning=$!
echo "== 1. saves written by each app version, playing through its own code (seed $CR17_SEED, $CR17_SESSIONS games each)"
echo $VERSIONS | tr ' ' '\n' | xargs -P3 -I{} "$HERE/test_bugCR-D-17_run.sh" --generate {}
echo "== 2. the current loader reads them"
(cd "$HEAD_DIR" && CR17_SAVES="$CR17_WORK/saves" timeout 4m npx jest --runInBand tests/cr17reach.test.ts 2>&1)
reach=$?
echo "== 3. symptom, with a HAND-DAMAGED save (state injection)"
wait $warning; symptom=$?
grep -E '^  [A-D]|✓|✕|^Tests:' "$CR17_WORK/warning.log"
echo "== exit codes: reachability=$reach symptom=$symptom   (work folder: $CR17_WORK)"
[ $reach -eq 0 ] && [ $symptom -eq 0 ]
