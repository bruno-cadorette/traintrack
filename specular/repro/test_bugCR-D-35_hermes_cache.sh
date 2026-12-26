#!/usr/bin/env bash
# usage: test_bugCR-D-35_hermes_cache.sh <dir holding DateCache.cpp and DateCache.h
#        from facebook/hermes, tag hermes-v250829098.0.17>
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); SRC=$(cd "$1" && pwd); B=$(mktemp -d); trap 'rm -rf "$B"' EXIT
mkdir -p "$B/hermes/VM/JSLib"; cp "$SRC/DateCache.h" "$B/hermes/VM/JSLib/"
# The few declarations DateCache needs from DateUtil.h; localTZA as in DateUtil.cpp:211-246.
cat > "$B/hermes/VM/JSLib/DateUtil.h" <<'H'
#pragma once
#include <array>
#include <cassert>
#include <cstdint>
#include <cstdlib>
#include <ctime>
#include <limits>
#include <tuple>
#define LLVM_UNLIKELY(x) (x)
inline std::tm *fresh_localtime_r(const std::time_t *t, std::tm *out) { ::tzset(); return ::localtime_r(t, out); }
#define localtime_r fresh_localtime_r
namespace hermes { namespace vm {
constexpr double SECONDS_PER_DAY = 86400, MS_PER_SECOND = 1000, MS_PER_HOUR = 3600000;
constexpr int64_t TIME_RANGE_SECS = SECONDS_PER_DAY * 100000000LL;
constexpr int64_t TIME_RANGE_MS = TIME_RANGE_SECS * MS_PER_SECOND;
inline double localTZA() {
  std::time_t now = std::time(nullptr); std::tm tm;
  std::tm *l = ::localtime_r(&now, &tm);
  return l ? l->tm_gmtoff * MS_PER_SECOND - (l->tm_isdst ? MS_PER_HOUR : 0) : 0;
}
namespace detail { inline int32_t equivalentTime(int64_t) { std::abort(); } } // years outside 1970-2037 only
}}
H
sed -i 's/::localtime_r(&now/fresh_localtime_r(\&now/' "$B/hermes/VM/JSLib/DateUtil.h"
sed 's/::localtime_r(/fresh_localtime_r(/' "$SRC/DateCache.cpp" > "$B/DateCache.cpp"
diff "$SRC/DateCache.cpp" "$B/DateCache.cpp" || true
g++ -std=c++17 -w -I"$B" "$B/DateCache.cpp" "$HERE/test_bugCR-D-35_hermes_cache.cpp" -o "$B/t"
timeout 60 "$B/t"
