#!/usr/bin/env bash
# Runs test_bugMC-8_SharedPool.java on the real AsyncTask pool of two Android versions.
#   ANDROID_JARS   directory with api28/android-all.jar and api36/android-all.jar
#                  (org.robolectric:android-all 9-robolectric-4913185-2 and 16-robolectric-13921718)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(dirname "$HERE")"
SRC="${TRAINTRACK_WORKTREE:-$HERE/../.checkout}"
JARS="${ANDROID_JARS:-$OUT/confirmation/MC-8/android-jars}"
EXECUTOR="$SRC/node_modules/@react-native-async-storage/async-storage/android/src/main/java/com/reactnativecommunity/asyncstorage/SerialExecutor.java"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT
mkdir -p "$BUILD/src/android/util"
cp "$HERE/test_bugMC-8_SharedPool.java" "$BUILD/src/SharedPoolProbe.java"
# android.util.Log is native; the pool only uses it to say that it overflowed.
cat > "$BUILD/src/android/util/Log.java" <<'JAVA'
package android.util;
public final class Log {
  public static int w(String tag, String text) { System.out.println("  logcat W/" + tag + ": " + text); return 0; }
}
JAVA
echo "SerialExecutor.java sha256: $(sha256sum "$EXECUTOR" | cut -c1-16)"
probe() {
  local api="$1" classes="$BUILD/classes-$1"
  mkdir -p "$classes"
  javac -nowarn -cp "$JARS/$api/android-all.jar" -d "$classes" \
    "$BUILD/src/SharedPoolProbe.java" "$BUILD/src/android/util/Log.java" "$EXECUTOR" 2>&1 | grep -v "^Picked up\|^Note" || true
  timeout 2m java -DwaitSeconds="${WAIT_S:-9}" -cp "$classes:$JARS/$api/android-all.jar" SharedPoolProbe "$api" 2>&1 | grep -v "^Picked up"
}
# The two versions share nothing: one JVM each, at the same time.
probe api28 > "$BUILD/api28.log" & first=$!
probe api36 > "$BUILD/api36.log" & second=$!
status=0; wait $first || status=1; wait $second || status=1
cat "$BUILD/api28.log" "$BUILD/api36.log"
exit $status
