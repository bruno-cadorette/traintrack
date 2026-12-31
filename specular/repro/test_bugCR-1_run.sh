#!/usr/bin/env bash
# CR-1. Runs the tests on an unmodified checkout of ed7b97c.
#   TRAINTRACK_SRC  that checkout, with node_modules (default: specular/.checkout)
#   CR1_OLD_SRC     a checkout of e2d8cde, with node_modules: it writes the old saves
#                   (default: specular/.checkout-old, made by specular/prepare.sh e2d8cde .checkout-old)
#   CR1_RUNS        random games per mode in the order test (default 300)
#   arguments       names of the parts to run (default: all)
# Independent parts run side by side, one jest worker each, CR1_JOBS (4) at most.
# "BUG" and "LIMIT" tests state the promised behaviour: they FAIL while the defect is there.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export SRC="${TRAINTRACK_SRC:-$HERE/../.checkout}"
OLD="${CR1_OLD_SRC:-$HERE/../.checkout-old}"
export CR1_RUNS="${CR1_RUNS:-300}" LOGS="$(mktemp -d)" CR1_OUT="$(mktemp -d)"
export APP="cr1_app_$$.test.tsx" ORDERS="cr1_orders_$$.test.tsx"
trap 'rm -rf "$LOGS" "$CR1_OUT" "$SRC/tests/$APP" "$SRC/tests/$ORDERS" "$OLD/tests/$APP"' EXIT
cp "$HERE/test_bugCR-1_free_board_counted_again.test.tsx" "$SRC/tests/$APP"
cp "$HERE/test_bugCR-1_free_board_counted_again.test.tsx" "$OLD/tests/$APP"
cp "$HERE/test_bugCR-1_orders.test.tsx" "$SRC/tests/$ORDERS"
echo "source: $SRC"
( cd "$OLD" && CR1_PART=old timeout 2m npx jest --runInBand "tests/$APP" ) > "$LOGS/0-old-version" 2>&1 \
  || { cat "$LOGS/0-old-version"; exit 2; }
part() {
  cd "$SRC"
  case "$1" in
    old-save) set -- "$1" "$APP" 'OLD SAVE' ;;
    one-between) set -- "$1" "$APP" 'CONTROL 1 board' ;;
    limit-49) set -- "$1" "$APP" 'CONTROL 49' ;;
    limit-50) set -- "$1" "$APP" 'LIMIT 50' ;;
    orders) set -- "$1" "$ORDERS" . ;;
  esac
  timeout 5m npx jest --runInBand "tests/$2" -t "$3" > "$LOGS/$1" 2>&1
  local status=$?
  echo "exit $status" >> "$LOGS/$1"
  return $status
}
export -f part
[ $# -gt 0 ] || set -- limit-50 limit-49 old-save orders one-between
printf '%s\0' "$@" | xargs -0 -P "${CR1_JOBS:-4}" -I{} bash -c 'part "$1"' _ {}
status=$?
for log in "$LOGS"/*; do
  echo "=== $(basename "$log")"
  grep -E '^    \[|^ +[✓✕]|^Tests:|^exit|Expected|Received|^ +[-+] |seed ' "$log"
done
exit $((status != 0))
