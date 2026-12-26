#!/usr/bin/env bash
# Runs the CR-D-32 reproduction in a private network namespace (loopback only), so port 18090 is
# free and nothing can reach the live leaderboard. Builds the two web exports when missing.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
C=$HERE/../confirmation/CR-D-32
SRC=${SRC:-$HERE/../..} # installed checkout: only node_modules is copied from it
build() { # worktree = code under test, fixed = the same commit + test_bugCR-D-32_fix.patch
  [ -d "$C/dist-$1" ] && return
  if [ ! -d "$C/$1" ]; then
    mkdir -p "$C/$1"; git -C "$C/worktree" archive HEAD | tar -x -C "$C/$1"
    patch -s -d "$C/$1" -p1 < "$HERE/test_bugCR-D-32_fix.patch"
  fi
  [ -d "$C/$1/node_modules" ] || cp -a --reflink=auto "$SRC/node_modules" "$C/$1/node_modules"
  (cd "$C/$1" && CI=1 EXPO_OFFLINE=1 EXPO_NO_TELEMETRY=1 timeout 240 npx expo export --platform web --max-workers 2 --output-dir "$C/dist-$1" > "$C/build-$1.log" 2>&1)
}
build worktree & a=$!; build fixed & b=$!; wait $a; wait $b
[ -z "${BUILD_ONLY:-}" ] || exit 0
mkdir -p "$C/shots"
export NODE_PATH=${NODE_PATH:-/opt/node22/lib/node_modules}
LO_UP='import fcntl,os,socket,struct,sys
s=socket.socket(); fcntl.ioctl(s,0x8914,struct.pack("16sH14x",b"lo",0x49)); s.close()
os.execvp(sys.argv[1],sys.argv[1:])'
exec timeout 150 unshare -n env -u HTTPS_PROXY -u HTTP_PROXY -u https_proxy -u http_proxy \
  python3 -c "$LO_UP" node "$HERE/test_bugCR-D-32_stalled_body.cjs" "$C/dist-worktree" "$C/dist-fixed" "$C/shots"
