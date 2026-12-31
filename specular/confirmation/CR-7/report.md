# CR-7: Returning to the app cancels today's reminder if Android has not delivered it yet

- **Status**: REPRODUCED
- **Source**: Code Review (model checking found no violation)
- **Novelty**: NEW. The upstream tracker has no issues and 8 merged pull requests, including #8, which is this update. None of them, nor the previous Specular reports on reminders in git history, describes this mechanism.
- **Severity**: Low (reported as Medium). No progress is lost, and it only affects one day's reminder on Android 12 and later.
- **Location**: `src/state/DailyReminderSync.tsx:29-36`, with `src/app/reminders.ts:100` and `src/app/reminders.ts:37`

## Description
**The original hypothesis is false.** Quick changes no longer leave duplicate or outdated reminders. The new queue ended equal to the plan in all 300 random runs, while the old version got 87 of them wrong.

**I found a different defect, introduced by this update.** Every return to the app now cancels all reminders and plans again. Planning skips today once the chosen hour has passed, on the assumption that today's reminder already rang.

On Android 12 and later that may not be true yet:
- The app does not declare the exact-alarm permission, so expo-notifications uses an inexact alarm (`ExpoSchedulingDelegate.kt:106`).
- [Android's documentation](https://developer.android.com/develop/background-work/services/alarms) says such an alarm can arrive up to an hour late, or later under battery saver or Doze.

A return during that delay deletes the pending reminder, and nothing replaces it that day.

## Trigger scenario
1. Reminders are set for 18:00. The player opens the app in the morning and does not solve the daily puzzle.
2. Android has not delivered the 18:00 reminder yet when the player returns at 18:05.
3. The player leaves without solving.
4. No reminder appears that day. The old version still showed it at 18:20.

**Not affected:** iOS and Android 11 or older, where alarms are exact.

**Already present before the update:** launching the app from closed during the delay lost the reminder in the old version too. The update extends the loss to every return on the same day.

## Developer intent
- `DailyReminderSync.tsx:9-13` says only that "solving the puzzle drops today's reminder".
- `DailyReminderSync.tsx:19` gives the reason for the new sync: "the permission may have changed in the phone's settings". That does not require dropping today's reminder.
- The setting promises "A notification when today's puzzle is still waiting" (`locale.ts:744`).
- No test or comment covers a late alarm.

## Reproduction result
**PASS (bug triggered), Level 1.** The test runs the real `<App />` and the real expo-notifications JavaScript. The native modules, storage, network, clock and app-state events are simulated, including the 20-minute delay. I did not use a physical phone.

Command: `repro/test_bugCR-7_run.sh <worktree> <node_modules>` (26 s, exit 0). The full output is in `repro/test_bugCR-7.log`.

```
[source: old]
   62 of 200 runs where every native call works
   25 of 100 runs where one schedule call may fail on the way
B  opened 08:30, back at 18:05, alarm 20 min late
     shown today: 12-28 18:20 "Your 3-day streak is on the line: connect the rails before midnight!"

[source: new]
A1 20 h then OFF: 0 reminder(s) queued, plan wants 0
A1 20 h then 12 h: 7 reminder(s) queued, plan wants 7
   0 of 200 runs where every native call works
   0 of 100 runs where one schedule call may fail on the way
B  opened 08:30, back at 18:05, alarm 20 min late
     shown today: NOTHING
B  opened 08:30, not back, alarm 20 min late
     shown today: 12-28 18:20 "Your 3-day streak is on the line: connect the rails before midnight!"
B  opened 08:30, back at 18:05, alarm on time
     shown today: 12-28 18:00 "Your 3-day streak is on the line: connect the rails before midnight!"
```

The first `NOTHING` under `[source: new]` shows the bug; the expected result is the 18:20 reminder, as in the old version.

**Checklist**
1. **Level 0 or 1 alone?** Yes. The app actions are ordinary, and only the alarm's delivery time is controlled.
2. **Injected state?** None. The starting save (three solved days, reminders on) uses the app's own save format and is reachable by playing.
3. **Who observes the wrong outcome?** The player, who gets no reminder. The caller is the sync effect at `DailyReminderSync.tsx:38-59`.
4. **Permanent?** Yes, for that day. Later syncs plan only from the next day, and I found no safeguard that restores the reminder.

## Recommendation
When today is unsolved and its hour has passed, keep today's pending reminder and cancel only the others. `repro/test_bugCR-7_fix.patch` does this and also fixes the launch case. With it, all scenarios, the project's 11 reminder tests and the type check pass. The patch also adds one missing function to the notification mock in `jest.setup.js`.

**Possible weakness, not a confirmed defect:** a native call that never answered would block all later syncs until restart. I found no evidence that this happens.

The issue record `confirmation/CR-7/issue.json` is written and passes validation.
