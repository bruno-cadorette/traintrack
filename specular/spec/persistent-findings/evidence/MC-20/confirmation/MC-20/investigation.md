# MC-20 investigation: overlapping reminder syncs

Evidence only. Commit `cef8782`, expo-notifications 57.0.21.

## 1. Code audit

- `src/app/reminders.ts:75-113` `syncDailyReminders`: `await cancelAll` (81), `await getPermissions` (82),
  on Android `await setNotificationChannel` (86), then 7 `scheduleNotificationAsync` at once (92-109).
  The plan is captured at the call and never compared with a newer one. No lock, no sequence number.
  All errors are swallowed (110-112).
- `src/state/DailyReminderSync.tsx:34-45`: an effect starts the sync with `void` on every change of
  language, reminderEnabled, reminderHour, streak, today or todayDone. No cleanup, no wait for the previous call.
- Callers that change the plan: Settings dialog, `src/components/SettingsDialog.tsx:151-167` (switch),
  `:290` (hour buttons), `:218` (language). `ProgressProvider.setReminder` (365-383) commits at once, so
  a second tap is accepted straight away. No button is disabled while a sync runs.
- Mounted once for the whole app: `App.tsx:22`. Feature on outside Expo Go: `src/app/features.ts`.
- Native side, Android (read in node_modules): cancel-all and schedule are each a broadcast
  (`NotificationsService.doWork` -> `sendBroadcast`), handled in `onReceive` on a new thread, answered
  through a ResultReceiver. Each scheduled request gets a new random id (`uuid.v4()`), so two syncs add up
  instead of replacing each other. Alarms live in AlarmManager and SharedPreferences: they survive the app
  and are set again after a reboot.

Overlap condition: the second sync starts before the first one has sent its schedule calls, that is
within one broadcast round trip + the permission call + the channel call of the first sync's start.

Safeguards met: none in the app. A later sync (new launch, resume on another day, another plan change)
clears everything and repairs the queue. It does not run on a resume the same day, nor while the app
stays closed.

Trigger: with reminders on at 18h, tap "20 h" then switch reminders off at once; or double tap the switch
while it is off; or tap two hours in a row.

## 2. Developer knowledge

- Doc comment, reminders.ts:74: "Replaces every scheduled reminder with the plan's upcoming ones."
- DailyReminderSync.tsx:10: "Keeps the scheduled daily reminders in line with the settings and today's result".
- `tests/app/reminders.test.ts`: "replaces the queue", "only clears the queue when reminders are off".
  Single calls only; no test overlaps two syncs.
- No TODO or comment about overlap. Both files' code comes from `0f31d61` and `6009f5a`; neither message mentions it.
- "A reminder is a convenience: failing to schedule it must never break the game" (reminders.ts:111)
  is about errors, not about leftover reminders.

## 3. Known status

Read through the GitHub REST API on 2026-12-26: all 6 issues/PRs of bruno-cadorette/traintrack (all
closed, PRs #1-#6, last merged 2026-11-08). No title or body mentions reminders or notifications. The only commits on the
two files are `0f31d61` and `6009f5a`. No prior record in `specular findings lookup`. Novelty: NEW.

## 4. Counterexample against the reproduction

| Counterexample state | Reproduction, Level 1-a |
|---|---|
| 5 EffReminder, plan on, 18h | launch sync: cancel-all sent |
| 6 CancelDone | OS cancel-all done |
| 7-9 SetReminder(off), Render, EffReminder | tap on the switch, second cancel-all sent |
| 10 CancelDone | second cancel-all done, nothing to remove |
| 11 ScheduleDone (first sync) | first sync schedules 7 reminders at 18h, setting is off |

Level 0-a has the same order with the first sync started by an hour tap. Level 0-b is the variant with two hours.
