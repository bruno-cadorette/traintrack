#!/bin/bash
# Builds the web version of TRAINTRACK_SRC in a temporary copy and runs test_bugCR-3_web.mjs on it.
# PATCH: optional patch to apply to that copy first. The source itself is not changed.
here=$(cd "$(dirname "$0")" && pwd)
SRC=${TRAINTRACK_SRC:-$here/../.checkout}
NODE_MODULES=$(realpath "${NODE_MODULES:-$here/../.checkout/node_modules}")
export PLAYWRIGHT=${PLAYWRIGHT:-$(npm root -g)/playwright}
copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
tar -C "$SRC" --exclude=./node_modules --exclude=./.git --exclude=./specular --exclude=./dist -cf - . | tar -C "$copy" -xf -
cd "$copy" || exit 2
if [ -n "$PATCH" ]; then patch -p1 -s < "$PATCH" || exit 2; fi
grep -q '127.0.0.1:18090' src/leaderboard/config.ts || { echo 'refused: the leaderboard is not the local one'; exit 2; }
ln -s "$NODE_MODULES" node_modules
cat > metro.config.js <<'CONFIG'
// Build helper only: the dependencies are linked from outside this folder.
const { getDefaultConfig } = require('expo/metro-config');
const modules = require('fs').realpathSync(`${__dirname}/node_modules`);
const config = getDefaultConfig(__dirname);
config.watchFolders = [modules];
config.resolver.nodeModulesPaths = [modules];
module.exports = config;
CONFIG
echo "source: ${LABEL:-$SRC} ${PATCH:++ $(basename "$PATCH")}"
EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 CI=1 timeout 120 npx expo export --platform web --output-dir dist/web --max-workers 2 > build.log 2>&1 \
  || { tail -20 build.log; exit 2; }
timeout 90 node "$here/test_bugCR-3_web.mjs" dist/web
status=$?
echo "exit $status (0: imported save kept, 1: imported save changed, 2: the check did not run)"
exit $status
