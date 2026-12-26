# CR-D-35 investigation (evidence)

Source: cef8782 (upstream e2d8cde + a localhost leaderboard commit).

## Code audit
- `src/app/reminders.ts:28-43` getReminderDates turns "hour H local" into Date objects, i.e. absolute instants, using the zone of the moment of the call.
- `src/app/reminders.ts:91-107` queues up to 7 of them with `SchedulableTriggerInputTypes.DATE`.
- `src/state/DailyReminderSync.tsx:25-32` on foreground only recomputes the date key; `:34-45` re-syncs when isLoading, language, reminderEnabled, reminderHour, streak, today or todayDone change. No zone or offset.
- `App.tsx:22` mounts DailyReminderSync for the whole life of the process. `syncDailyReminders` has no other caller.
- `src/app/features.ts:11` the feature is on in every build except Expo Go; `reminders.ts:11-13` Android and iOS only (not web).
- expo-notifications 57.0.21: Android `NotificationTriggers.kt:56-74` DateTrigger keeps `timestamp`; `ExpoSchedulingDelegate.kt` setupAlarm uses `RTC_WAKEUP` with that instant. iOS `TriggerRecords.swift:96-111` uses UNTimeIntervalNotificationTrigger. The Android receiver listens to boot, reboot and package replaced only (`AndroidManifest.xml`, `NotificationsService.kt:33-39`), not to TIMEZONE_CHANGED.

Trigger: reminder on; phone changes zone; app reopened, process still alive, same local date, puzzle status unchanged.
Reachability: normal use (travel). Safeguards: a later date key on foreground, a cold start, a setting change, or solving today's puzzle re-sync the queue. None runs in the trigger.

## Developer knowledge
- `src/storage/progressStorage.ts:96` "Local hour of the daily reminder, one of REMINDER_HOURS." (0f31d61)
- `src/app/reminders.ts:25` "Local times of the upcoming reminders: one per day at `hour`".
- `src/state/DailyReminderSync.tsx:9-13` lists solving and a new day as the reasons to re-sync; zones are not mentioned.
- `src/app/locale.ts:318/748` the streak reminder says "before midnight".
- `tests/app/reminders.test.ts` has no zone case. There is no test for DailyReminderSync.
- `ARCHITECTURE.md:201` accepts that players in different zones may have different puzzles at one instant; it says nothing on reminders.

## Known status
GitHub REST, read-only: 6 items in the tracker (PRs #1-#6, all closed, latest 2026-11-08), no issues. No title concerns reminders or zones; no later commit on main touches either file (git log: 0f31d61, 6009f5a). Not reported.

## Side finding: Hermes
`react-native/ReactCommon/jsi/jsi/hermes-interfaces.h:62-74` says Hermes' offset cache "does not automatically detect changes to the system timezone" and that the integrator must call resetTimezoneCache(). In the installed react-native 0.86.3, expo and other packages that name appears only in this header. Running DateCache.cpp of the shipped Hermes tag shows the old offset still in use after the change (repro/test_bugCR-D-35.log, last section). Not run on a device.
