# CR-D-35: Reminders ring at the wrong local hour after a time zone change

- **Source**: Code Review
- **Novelty**: NEW. The upstream tracker holds only PRs #1–#6 (all closed, latest 2026-11-08) and no issues. No title mentions reminders or time zones, and only the two original commits touch these files.
- **Severity**: Low. The finding said Medium, but this needs travel, only affects reminders, and never changes saved progress.
- **Location**: `src/state/DailyReminderSync.tsx:45` (effect dependencies), with `src/app/reminders.ts:91-107`
- **Reproduction test**: `repro/test_bugCR-D-35_reminder_hour_after_timezone.test.tsx`, Level 0

## Description
The player picks a local hour, but the app queues up to seven reminders at fixed instants computed in the time zone of that moment. When the app returns to the foreground, `DailyReminderSync` only checks whether the local date changed. If the zone changed but the date did not, the old queue stays and rings at the old zone's hour.

expo-notifications does not correct this: its date triggers keep the exact timestamp on Android and iOS, and its Android receiver does not listen for zone changes.

## Trigger scenario
1. The player turns on the daily reminder and picks an hour.
2. The phone changes time zone while the app process stays alive.
3. The player reopens the app on the same local date, with the same settings and daily puzzle status.
4. Nothing is re-queued, so the next reminders ring at the wrong hour.

## Developer intent
- `progressStorage.ts:96` documents the setting as "Local hour of the daily reminder".
- `reminders.ts:25` says "one per day at `hour`".
- The streak reminder says to play "before midnight".
- No comment, document or test accepts a shifted hour after a zone change.

## Reproduction result
Command: `repro/test_bugCR-D-35_run.sh <worktree>`. The test renders the real `App`, sets the reminder in the real settings dialog and uses the real expo-notifications JavaScript. Only the native alarm queue, the permission and channel calls, safe-area insets, network, clock and time zone are simulated.

Unchanged source, all 4 tests pass (they assert the wrong hours). Excerpt from `repro/test_bugCR-D-35.log`:
```
[west] Paris -> New York, reminder 18 h
    app active at 2026-11-10 13:00 (America/New_York), syncs so far: 2
    re-synced on return: false; next alarm: 2026-11-11 12:00
    rang at local hours [12,12,12], chosen hour 18
[east] New York -> London, reminder 20 h, one-day streak at stake
    RING   2026-11-11 01:00  "Série de 1 jours en jeu : relie les rails avant minuit !"
    rang at ["2026-11-11 01:00","2026-11-12 01:00"], chosen hour 20
```
- **Expected hours:** 18:00 and 20:00. The control without a zone change rings at 18:00 every day.
- **East case:** the "before midnight" streak warning arrives at 01:00, after the day has ended.
- **With the test patch:** the same runs ring at `[18,18,18,18]` and at 20:00.

**Checklist**
1. **Level 0 or 1 alone?** Yes, Level 0.
2. **Injected state?** None in the app. The starting save (tutorial seen, yesterday's puzzle solved) is written with the app's own `saveProgress`.
3. **Who observes it?** The player, through the phone's notification. The alarms are queued at `reminders.ts:94` and fired by expo-notifications (`ExpoSchedulingDelegate.kt`, `setupAlarm`).
4. **Permanent or masked?** Not masked. Reopening the app on a later date repairs the queue, but in the test a wrong reminder had already rung. If the app is not reopened, every queued reminder rings at the wrong hour.

## Recommendation
1. **Re-queue when the UTC offset changes.** `repro/test_bugCR-D-35_fix.patch` stores the offset on each return to the foreground and adds it to the effect's dependencies.
2. **Also reset Hermes' time zone cache, or the patch may do nothing on a phone.**
   - Hermes, the app's JavaScript engine, caches the offset and expects React Native to reset it. I found no call to that reset in the installed packages.
   - I ran [Hermes' cache code](https://raw.githubusercontent.com/facebook/hermes/hermes-v250829098.0.17/lib/VM/JSLib/DateCache.cpp) for the shipped version. It still used the Paris offset in New York, even the next day.
   - The next-day repair may therefore also fail on a phone until the app restarts. I did not test this on a device.
   - [`@callstack/timezone-hermes-fix`](https://www.pkgstats.com/pkg:@callstack/timezone-hermes-fix) is described as resetting this cache. I have not tried it.
3. **Known limit:** if the player never reopens the app after travelling, the queued reminders stay wrong.

The evidence is in `investigation.md`, and `issue.json` passes `specular findings validate`.

---
