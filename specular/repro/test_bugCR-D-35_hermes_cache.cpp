// CR-D-35, side check: what a running Hermes sees after a time zone change.
// Compiles DateCache.cpp of hermes-v250829098.0.17 (the version
// in react-native 0.86.3's sdks/hermes-engine/version.properties). localtime_r
// is the only thing replaced, by one that re-reads TZ on every call: the case where the OS side
// notices the change at once, i.e. the most favourable one for the cache.
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include "hermes/VM/JSLib/DateCache.h"
using namespace hermes::vm;

static double utc(int d, int h) { std::tm t{}; t.tm_year = 126; t.tm_mon = 10; t.tm_mday = d; t.tm_hour = h; return 1000.0 * timegm(&t); }
static void zone(const char *z) { setenv("TZ", z, 1); }
// new Date(2026, 10, d, h).getTime()
static double local(LocalTimeOffsetCache &c, int d, int h) { double t = utc(d, h); return t - c.getLocalTimeOffset(t, TimeType::Local); }
static double off(LocalTimeOffsetCache &c, double t) { return c.getLocalTimeOffset(t, TimeType::Utc) / 3600000; }

int main() {
  zone("Europe/Paris");
  LocalTimeOffsetCache c;
  std::printf("launch in Paris, 10 Nov 07:00Z: offset %+.0f h\n", off(c, utc(10, 7)));
  for (int d = 10; d < 17; ++d) local(c, d, 18); // getReminderDates
  zone("America/New_York");
  double now = utc(10, 18);
  double stale = off(c, now);
  std::printf("reopened in New York, 10 Nov 18:00Z: offset %+.0f h (real: -5 h)\n", stale);
  std::printf("a re-sync now would queue 11 Nov 18:00 at %02.0f:00Z (18:00 in New York is 23:00Z)\n", (local(c, 11, 18) - utc(11, 0)) / 3600000);
  std::printf("the next day, 11 Nov 18:00Z: offset %+.0f h\n", off(c, utc(11, 18)));
  c.reset(); // what IHermes::resetTimezoneCache() is for
  std::printf("after reset(): offset %+.0f h, 11 Nov 18:00 queued at %02.0f:00Z\n", off(c, now), (local(c, 11, 18) - utc(11, 0)) / 3600000);
}
