# MC-20: Overlapping reminder syncs leave outdated or duplicate notifications

- **Source**: MC
- **Novelty**: NEW
- **Severity**: Low (reported as Medium). No progress is lost, the timing window is short, and a later sync repairs it.
- **Location**: src/app/reminders.ts:75 (started without waiting at src/state/DailyReminderSync.tsx:38)
- **Reproduction test**: `repro/test_bugMC-20_overlapping_reminder_syncs.test.tsx`, run with `repro/test_bugMC-20_run.sh <worktree>`. It triggers at Level 0.
- **Persistent record**: `confirmation/MC-20/issue.json` (validated)

## Description

`syncDailyReminders` cancels every reminder, waits for the permission and the Android channel, then schedules the plan it was called with. `DailyReminderSync` starts it on every plan change without waiting for the previous call, and nothing drops an outdated plan.

If a second sync starts before the first has scheduled, both cancel first and the first one's reminders are added afterwards. Each request gets a new random id, so the two sets add up instead of replacing each other.

## Trigger scenario

1. Reminders are on at 18h. The player opens Settings and taps "20 h". Sync A sends its cancel-all.
2. Before A has scheduled, the player switches reminders off. Sync B sends its cancel-all and stops there.
3. A schedules seven reminders at 20h, although the saved setting is off.

There are two variants:
- **Double tap:** the player double taps the switch while it is off.
- **Two hours in a row:** the player taps two hours quickly, and each day then has two reminders.

**Condition:** the second tap must come within one Android broadcast round trip, plus the permission and channel calls, of the start of the first sync. On Android, cancel-all and schedule each go through `sendBroadcast`.

## Developer intent

- `reminders.ts:74` says the function "Replaces every scheduled reminder with the plan's upcoming ones."
- `DailyReminderSync.tsx:10` says it "Keeps the scheduled daily reminders in line with the settings and today's result".
- The existing tests cover single calls only, and no comment or commit message mentions overlapping syncs.
- None of the repository's six issues and pull requests (all closed) mentions reminders or notifications in its title or body. Only commits `0f31d61` and `6009f5a` touch these two files.

## Reproduction result

**PASS: the bug triggers.** The test runs the real `<App />` and the real expo-notifications JavaScript, and it taps the real Settings buttons. Storage, `fetch` and the native modules are replaced. The notification stub follows the package's Kotlin sources.

Command: `repro/test_bugMC-20_run.sh confirmation/MC-20/worktree` (42 s). Full output is in `repro/test_bugMC-20.log`.

Level 0, two taps with no added delay (the seven schedule calls are shortened here):
```
--- Level 0-a: 18h -> tap 20h -> tap OFF
    +  0 ms  PLAYER        taps "20 h"
    +  0 ms  JS -> native  cancelAllScheduledNotificationsAsync()
    +  0 ms  PLAYER        taps the reminder switch (off)
    +  0 ms  JS -> native  cancelAllScheduledNotificationsAsync()
    +  0 ms  OS            cancel-all removes 7 alarm(s)
    +  0 ms  OS            cancel-all removes 0 alarm(s)
    +  3 ms  JS -> native  scheduleNotificationAsync(12-26 20h)
    ... (six more, up to 01-01 20h)
    saved setting : OFF
    plan wants    : 0 reminder(s)
    OS queue holds: 7 reminder(s) 12-26 20h, 12-27 20h, 12-28 20h, 12-29 20h, 12-30 20h, 12-31 20h, 01-01 20h
    ScheduledMatchesPlan: false
```

| Case | Expected | Unchanged code | With the patch |
|---|---|---|---|
| Tap 20h, then off | 0 queued | **7** | 0 |
| Tap 20h, then 12h | 7 queued | **14** | 7 |
| Same as the first case, taps 1 s apart (control) | 0 queued | 0 | 0 |
| Level 1: counterexample order, launch sync held back | 0 queued | **7** | 0 |
| Level 1: double tap 80 ms apart, assumed 80 ms round trip | 0 queued | **7** | 0 |

What the player gets:
```
--- Consequence 1: setting OFF, app not opened again
    12-26 20h  notification shown: "A new route is ready. Keep your streak alive!"
    ... (one per day, seven in total)
--- Consequence 2: setting OFF, app reopened
    back the same day at 14h      : 7 reminder(s) still queued
    that evening                  : 1 notification(s) shown
    back the next day at 9h       : 0 reminder(s) still queued
--- Consequence 3: setting OFF, process restarted
    7 reminder(s) queued before the launch, 0 after it
```

Tap gaps (ON then OFF) that leave reminders queued, out of 50 gaps from 5 to 250 ms:
```
Level 1-c, broadcast round trip  10 ms: 3 of 50 gaps (5..250 ms) leave reminders queued: 5..15 ms
Level 1-c, broadcast round trip  40 ms: 9 of 50 gaps (5..250 ms) leave reminders queued: 5..45 ms
Level 1-c, broadcast round trip 160 ms: 33 of 50 gaps (5..250 ms) leave reminders queued: 5..165 ms
```

**Not measured:** the real broadcast latency on a phone. There was no Android device here, and a web search found no published figure. How often players hit this is therefore unknown. A fast phone needs a near-simultaneous double tap, while a slow or busy one leaves more room.

**Match with the counterexample:** Level 1-a replays its order: launch sync, cancel done, reminder off, second cancel done, late schedule. It breaks the same invariant through the same code.

### Checklist

1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Was state injected or source patched?** No. The starting save is one the app itself writes, and the player only taps buttons.
3. **Which real consumer sees a wrong outcome?** The player, through the phone's notifications. The alarms come from `src/app/reminders.ts:94`, and Android shows them through `ExpoSchedulingDelegate.triggerNotification`, with no check of the app's setting.
4. **Is the bad state permanent?** No, but the harm comes before the repair. A new launch, a resume on another day, or another plan change clears the queue. A resume on the same day does not, and nothing repairs it while the app stays closed. In the test, one to seven unwanted notifications are shown before any repair.

## Recommendation

Run the syncs one at a time and skip any plan that a newer one has replaced. `repro/test_bugMC-20_fix.patch` does this in `reminders.ts` with a counter and a promise queue.

With the patch, every case above gives the expected result and no tap gap leaves reminders queued. The 28 existing tests I ran (`tests/app` and `HomeScreen`) and the type check also pass. One limit is that a native call that never answers would block later syncs until the app restarts.

---
