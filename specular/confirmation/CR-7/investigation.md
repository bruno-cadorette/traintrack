# CR-7 investigation (evidence only)

## Step 1: code audit
- `src/app/reminders.ts:83-92` `syncDailyReminders`: each call takes a number and is chained on `syncQueue`; a queued plan runs only if it is still the latest. `replaceReminders` (`:94-138`) catches every error, so the chain never rejects.
- `replaceReminders`: cancel-all, permission, Android channel, then up to 7 `scheduleNotificationAsync` calls awaited with `Promise.all`.
- `getReminderDates` (`:28-43`) skips today when it is solved or when the hour has passed.
- Caller: `src/state/DailyReminderSync.tsx:38-59` (mounted once, `App.tsx`). It syncs on mount and on every change of plan, date, UTC offset, and `resumes`. `resumes` is NEW in this update: `:28-36` adds 1 at every AppState `active`.
- Old version (e2d8cde): `active` only called `setToday(...)`; a return on the same date with the same plan did not sync.

### Hypothesis (overlap leaves duplicates or outdated reminders)
- Syncs cannot overlap: the next one starts after the previous one settled, and the last requested plan always runs.
- `Promise.all` rejects early if one schedule call fails, so the next cancel-all could be sent while others are unanswered. All 7 calls have already been sent by then, and `NotificationsService` is one manifest receiver using `goAsync()`, so the cancel is handled after them. No natural cause of a single failed schedule call was found.
- A native call that never answers would block later syncs. No evidence of such a call.

### Other candidate: a late reminder is cancelled by a return to the app
- `ExpoSchedulingDelegate.kt` `setupAlarm`: exact alarm only below API 31 or if `canScheduleExactAlarms()`, else `setAndAllowWhileIdle` (inexact).
- Neither `app.json` nor any library manifest declares SCHEDULE_EXACT_ALARM / USE_EXACT_ALARM, so on Android 12+ the alarm is inexact.
- Android docs, https://developer.android.com/develop/background-work/services/alarms : `setAndAllowWhileIdle()` is invoked within one hour of the trigger time on Android 12+ (later still under battery saver or Doze).
- Between the chosen hour and the delivery, the reminder is still pending. A return to the app now runs cancel-all, then skips today because the hour has passed. Nothing plans it again that day.

Trigger: reminder at 18:00, app opened earlier today, puzzle unsolved. Return at 18:05 before Android delivers the alarm, leave without solving.

Safeguards looked for: none. iOS and Android 11 or older are exact, so the window does not exist there. A cold start, or the first return of a new day, already cancelled it in the old version.

## Step 2: developer knowledge
- `DailyReminderSync.tsx:9-13`: "solving the puzzle drops today's reminder, and coming back on a new day queues the next week again." Only solving is said to drop today's reminder.
- `DailyReminderSync.tsx:19`: "Counts returns to the app: the permission may have changed in the phone's settings." This is the purpose of the new resync.
- `locale.ts:744`: "A notification when today's puzzle is still waiting."
- `reminders.ts:24-27`: today is skipped when "the hour has passed" (planning rule, assumes the reminder already rang).
- Tests: `tests/state/DailyReminderSync.test.tsx` "plans again when the player comes back, in case the permission changed". No test or comment covers a late alarm.

## Step 3: known status
- Upstream (REST, read-only): 0 issues, 8 merged PRs. #8 is this update. None describes a reminder cancelled on return.
- Git history (previous Specular run): MC-20 (overlapping syncs, fixed here), MC-14, CR-D-10, CR-D-34, CR-D-35. None describes this mechanism.
- Not a known duplicate: continue to Phase 2.
