#!/bin/bash
# CR-D-31 reproduction. Usage: test_bugCR-D-31_run.sh <worktree> [work dir]
# Needs: node_modules in the worktree, a PocketBase v0.40.6 binary
# (POCKETBASE=/path, built from the stock Go module), Chrome, and playwright on
# NODE_PATH. The three jobs do not depend on each other and run side by side.
# Each has its own PocketBase and its own network namespace with only a loopback
# device: 127.0.0.1:18090 is private to it and no request can leave the machine.
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
WT=$(cd "$1" && pwd)
WORK=${2:-/tmp/cr-d-31/run}
PB=${POCKETBASE:-/tmp/cr-d-31/bin/pocketbase}
JOB=${CRD31_JOB:-}
unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy ALL_PROXY all_proxy
export CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1

if [ -z "$JOB" ]; then
  mkdir -p "$WORK/shots" "$WORK/tmp"
  echo "source: $(git -C "$WT" rev-parse --short HEAD), changed files in src: $(git -C "$WT" status --porcelain -- src | wc -l)"
  (cd "$WT" && TMPDIR="$WORK/tmp" timeout 2m npx expo export --platform web --output-dir "$WORK/web" > "$WORK/export.log" 2>&1) \
    || { tail -20 "$WORK/export.log"; exit 2; }
  pids=()
  for job in A1 A2 B; do
    CRD31_JOB=$job timeout -k 5 100 unshare -n "$0" "$WT" "$WORK" > "$WORK/$job.log" 2>&1 &
    pids+=($!)
  done
  status=0
  for pid in "${pids[@]}"; do wait "$pid" || status=1; done
  for job in A1 A2 B; do echo; echo "=== job $job"; cat "$WORK/$job.log"; done
  echo; [ $status -eq 0 ] && echo "RESULT: CR-D-31 REPRODUCED in all jobs" || echo "RESULT: at least one job did not reproduce"
  exit $status
fi

python3 - <<'P'
import fcntl, socket, struct
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
fcntl.ioctl(s, 0x8914, struct.pack('16sH14x', b'lo', 0x41))  # SIOCSIFFLAGS: UP|RUNNING
P
DATA=$(mktemp -d "$WORK/pb_data.XXXXXX")
"$PB" superuser upsert admin@example.test local-test-only --dir "$DATA" > "$DATA.log" 2>&1
"$PB" serve --http 127.0.0.1:18090 --dir "$DATA" >> "$DATA.log" 2>&1 &
PBPID=$!
trap 'kill $PBPID 2>/dev/null; [ "$JOB" = B ] && rm -f "$WT/tests/crd31.test.tsx"' EXIT
for _ in $(seq 100); do curl -sf http://127.0.0.1:18090/api/health > /dev/null && break; sleep 0.1; done

case $JOB in
  A1) node "$HERE/test_bugCR-D-31_rank_always_51.cjs" "$WORK/web" "$WORK/shots" 30,50,60 ;;
  A2) node "$HERE/test_bugCR-D-31_rank_always_51.cjs" "$WORK/web" "$WORK/shots" 120,200 ;;
  B)  cp "$HERE/test_bugCR-D-31_climbing_the_board.test.tsx" "$WT/tests/crd31.test.tsx"
      # The test asserts the CORRECT rank, so it fails on the current code; the
      # job succeeds only on the exact pattern of the finding (see the marker).
      cd "$WT" && CRD31_SERVER="$HERE/test_bugCR-D-31_server.cjs" npx jest --runInBand tests/crd31.test.tsx 2>&1 | tee "$WORK/B.raw"
      grep -q 'CR-D-31 PART B: BUG REPRODUCED' "$WORK/B.raw" ;;
esac
