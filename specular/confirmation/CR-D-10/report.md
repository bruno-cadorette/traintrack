# CR-D-10: Importing a save with reminders on schedules nothing without permission

- **Source**: Code Review
- **Novelty**: NEW. I searched GitHub read-only: 6 merged PRs, no issues and no comments. None mentions reminders, notifications or permission, and local git history has no fix.
- **Severity**: Low (reported as Medium). No progress is lost, and switching the reminder off and on again fixes it.
- **Location**: `src/state/ProgressProvider.tsx:516-523`; also `src/app/reminders.ts:82-84`, `src/components/SaveTransfer.tsx:83-89` and `src/state/DailyReminderSync.tsx:34-45`

## Description
Importing a save copies its "reminders on" setting to the new phone. The app asks for notification permission only when the player turns the switch on by hand (`SettingsDialog.tsx:151-167`).

After an import, Settings therefore shows the daily reminder as on, but the phone was never asked and `syncDailyReminders` returns silently. No reminder is scheduled, and the player gets no message.

If the player later grants the permission in the system settings, the app still ignores it until the next day, a restart or a settings change.

## Trigger scenario
1. On phone A, the player turns the daily reminder on, accepts the permission request and exports the save.
2. On phone B, a new Android 13+ or iOS phone, they paste the code in Settings and confirm the import.
3. The switch shows on, but no permission request appears and nothing is scheduled.
4. Picking another reminder hour, reopening the app on later days or restarting it changes nothing.

Android 12 and older are not affected, because notifications are allowed there by default. Expo Go is not affected either, because the feature is hidden there.

## Developer intent
- **Permission comes first:** existing tests in `tests/HomeScreen.test.tsx` are named "asks for permission before turning the reminder on" and "explains when notifications are blocked". "On" is meant to imply the permission was granted.
- **Import is meant for changing phones:** the UI text says "Move your game to another copy of it (artifact, website, phone) with a code."
- **The gap is not documented:** commit `6dad155` keeps only the player id specific to the device. No comment, doc or test covers importing with reminders on.

## Reproduction result
**Result:** reproduced on both the Android and iOS presets. The two BUG tests assert the correct behaviour, so they fail; the three other tests pass.

**Command:** `repro/test_bugCR-D-10_run.sh` (about 20 s, exit 0). It runs `repro/test_bugCR-D-10_import_reminder.test.tsx`; the full output is in `repro/test_bugCR-D-10.log`.

**How it works:** the test drives the real `<App />` through its own buttons, with no source change. These parts are simulated:
- **Phone notifications:** `expo-notifications` is replaced by a fake that returns what the library reports before the app has asked.
- **Build type:** jest looks like Expo Go, so the test sets the reminders flag to its store-build value, as the project's own tests do.
- **System dialogs and events:** the confirmation dialog, share sheet, app resume and clock.

I did not run it on a physical phone.

```
[android] CONTROL permission already granted
  device B, after import                                     switch=ON  prompts=0 syncs=2 scheduled=7 warning=false
[android] BUG permission never asked
  device A, switch turned on by hand                         switch=ON  prompts=1 syncs=2 scheduled=7 warning=false
  device B, before import                                    switch=OFF prompts=0 syncs=1 scheduled=0 warning=false
  device B, after import                                     switch=ON  prompts=0 syncs=2 scheduled=0 warning=false
  player picks another reminder hour                         switch=ON  prompts=0 syncs=3 scheduled=0 warning=false
  app resumed on 2026-12-11                                  switch=ON  prompts=0 syncs=4 scheduled=0 warning=false
  app resumed on 2026-12-12                                  switch=ON  prompts=0 syncs=5 scheduled=0 warning=false
  app resumed on 2026-12-13                                  switch=ON  prompts=0 syncs=6 scheduled=0 warning=false
  app killed and started again on 2026-12-14                 switch=ON  prompts=0 syncs=7 scheduled=0 warning=false
  observed after 5 days: {"switchOn":true,"prompts":0,"scheduled":0,"warning":false}
[android] BUG permission granted later in the system settings
  permission granted in system settings, resumed same day    switch=ON  prompts=0 syncs=2 scheduled=0 warning=false
  resumed the next day                                       switch=ON  prompts=0 syncs=3 scheduled=7 warning=false
  scheduled: same day=0, next day=7
[android] WORKAROUND off then on
  switched off and on again                                  switch=ON  prompts=1 syncs=4 scheduled=7 warning=false
== android: expected bug observations: 2/2, BUG tests failing: 2/2, other failures: 0, tests passing: 3/5
== ios: expected bug observations: 2/2, BUG tests failing: 2/2, other failures: 0, tests passing: 3/5
RESULT: BUG REPRODUCED
```

The line "observed after 5 days" shows the bug: the switch is on, with 0 permission requests, 0 reminders and no warning. Expected: reminders scheduled, a permission request, or a message that notifications are blocked.

### Checklist
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Is any injected state reachable?** No app state was injected. The save code comes from the app's own export.
3. **Which real consumer sees the wrong outcome?** The player. The switch at `SettingsDialog.tsx:281-287` shows on, while `reminders.ts:82-84` returns before scheduling anything.
4. **Is it permanent or masked?**
   - **Permission never granted:** permanent. It lasted through three daily resumes and a restart, and nothing in the app corrects it.
   - **Permission granted later in system settings:** temporary. It corrects itself at the next day change or restart.

## Recommendation
A tested patch is in `repro/test_bugCR-D-10_fix.patch`; it is not applied to the source. It has two parts:
1. **On import (`SaveTransfer.tsx`):** if the save has reminders on, ask for the permission before replacing the progress. If the player refuses, import with reminders off and show the existing "Notifications are blocked" message. This fixes the main problem.
2. **On resume (`DailyReminderSync.tsx`):** sync the reminders each time the app comes back, so a permission granted in system settings works the same day.

- **Each part alone (Android preset):** part 1 makes all five tests pass. Part 2 alone fixes only the same-day case.
- **Both together:** the refusal case works, type checking passes, and so do the 41 existing tests for the home screen, reminders and storage.

Part 2 makes syncs more frequent, and `syncDailyReminders` does not guard against two running at once. Run them one at a time if you adopt it.

---
