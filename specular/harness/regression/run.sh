#!/usr/bin/env bash
# Fresh attempt at the 17 code-review findings of the previous run, with a control.
#   NEW_SRC  uninstrumented new source, OLD_SRC  previous source; DEPS  node_modules for both
#   (defaults: specular/.checkout, specular/.checkout-old and the dependencies of the first)
# 1. The regression tests of the new source must pass there.
# 2. The same tests, laid over the previous source, must fail: they do take the old triggers.
#    (src/game/clock.ts is added there only so that gameSession.test.tsx can mock it.)
# 3. A full save exported by the previous code must load in the new one without a warning.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; WORK="$(mktemp -d)"; OUT="${OUT:-$HERE}"
NEW_SRC="${NEW_SRC:-$HERE/../../.checkout}"; OLD_SRC="${OLD_SRC:-$HERE/../../.checkout-old}"
DEPS="$(cd "${DEPS:-$NEW_SRC/node_modules}" && pwd)"
trap 'rm -rf "$WORK"' EXIT
for v in new old; do
  from="$([ $v = new ] && echo "$NEW_SRC" || echo "$OLD_SRC")"
  mkdir "$WORK/$v"; (cd "$from" && tar cf - --exclude=node_modules --exclude=.git --exclude=specular .) | tar xf - -C "$WORK/$v"
  ln -s "$DEPS" "$WORK/$v/node_modules"
done
rm -rf "$WORK/old/tests"; cp -r "$WORK/new/tests" "$WORK/old/tests"
cp "$WORK/new/jest.config.js" "$WORK/new/tsconfig.json" "$WORK/old/"; cp "$WORK/new/src/game/clock.ts" "$WORK/old/src/game/clock.ts"
cp "$HERE/export_old.test.ts" "$WORK/old/tests/"; cp "$HERE/import_new.test.ts" "$WORK/new/tests/"
TESTS="tests/SettingsDialog.test.tsx tests/LeaderboardScreen.test.tsx tests/LeaderboardSync.test.tsx tests/leaderboard.test.ts tests/shop.test.tsx tests/state tests/storage/saveCode.test.ts tests/app/reminders.test.ts tests/game/gameSession.test.tsx tests/game/GameScreen.test.tsx"
(cd "$WORK/old" && timeout 5m npx jest --maxWorkers=2 --testTimeout=20000 --verbose tests/export_old.test.ts $TESTS) 2>&1 | grep -E '^(PASS|FAIL|Tests:)|✓|✕' > "$OUT/old-source.log"
(cd "$WORK/new" && timeout 5m npx jest --maxWorkers=2 --testTimeout=60000 --verbose tests/import_new.test.ts $TESTS) 2>&1 | grep -E '^(PASS|FAIL|Tests:)|✓|✕' > "$OUT/new-source.log"
grep Tests: "$OUT/new-source.log" "$OUT/old-source.log"
