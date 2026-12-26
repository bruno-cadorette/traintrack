#!/usr/bin/env bash
# MC-16: runs the four scenarios of test_bugMC-16_older_submission_wins.mjs side by side, each in a network
# namespace of its own. Needs root (iptables inside the namespace), Go, Playwright with Chromium, and the
# checkout with its node_modules. EXPECT=fixed WEB_DIR=<build with test_bugMC-16_fix.patch> tests the fix. Exit 0: the control stays correct and the other three end with an old record.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
SRC=${SRC:-$HERE/../.checkout}
export WORK_DIR=${WORK_DIR:-/tmp/mc16} NODE_TOOLS=${NODE_TOOLS:-/opt/node-tools/node_modules}
export WEB_DIR=${WEB_DIR:-$WORK_DIR/web} POCKETBASE=${POCKETBASE:-$WORK_DIR/gobin/base}
SCENARIOS=("$@"); [ $# -gt 0 ] || SCENARIOS=(control wins name late)
TAG=${EXPECT:+$EXPECT-}
mkdir -p "$WORK_DIR/tmp"
grep -q "LEADERBOARD_URL = 'http://127.0.0.1:18090'" "$SRC/src/leaderboard/config.ts" || { echo "refusing: the checkout does not point to localhost"; exit 2; }
[ -x "$POCKETBASE" ] || GOBIN=$WORK_DIR/gobin timeout 15m go install github.com/pocketbase/pocketbase/examples/base@v0.40.6 || exit 2
[ -f "$WEB_DIR/index.html" ] || (cd "$SRC" && TMPDIR=$WORK_DIR/tmp CI=1 EXPO_OFFLINE=1 timeout 9m npx expo export --platform web --output-dir "$WEB_DIR") || exit 2
unset HTTPS_PROXY HTTP_PROXY https_proxy http_proxy ALL_PROXY all_proxy
UP='import socket,fcntl,struct; fcntl.ioctl(socket.socket(socket.AF_INET,socket.SOCK_DGRAM),0x8914,struct.pack("16sH14s",b"lo",9,bytes(14)))'
export UP HERE
pids=()
for s in "${SCENARIOS[@]}"; do
  timeout 100 unshare -n bash -c 'python3 -I -c "$UP" && exec node "$HERE/test_bugMC-16_older_submission_wins.mjs" "$0"' "$s" > "$WORK_DIR/$TAG$s.log" 2>&1 &
  pids+=($!)
done
OK="control correct, older submission won in every disturbed run"
[ -z "$TAG" ] || OK="with the fix the record is current in every run"
status=0
for i in "${!pids[@]}"; do
  wait "${pids[$i]}"; code=$?
  cat "$WORK_DIR/$TAG${SCENARIOS[$i]}.log"; echo "[${SCENARIOS[$i]}] exit $code"; echo
  [ $code -eq 0 ] || status=1
done
[ $status -eq 0 ] && echo "MC-16: $OK" || echo "MC-16: not every scenario ended as expected"
exit $status
