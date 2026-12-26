# CR-D-10 investigation (evidence only)

Source: Code Review (no counterexample). Checkout: cef8782 = upstream main e2d8cde plus one
line in src/leaderboard/config.ts, unrelated to this finding.

## Code audit
- `SettingsDialog.tsx:151-167` `toggleReminder` is the only caller of `requestReminderPermission`.
  It sets `reminderEnabled` only after the permission is granted, else shows `reminderDenied`.
- `SaveTransfer.tsx:63-93` `runImport` -> `replaceProgress(result.document)`.
- `ProgressProvider.tsx:516-523` `replaceProgress` commits the imported document as is; only
  `playerId` is treated as belonging to this device. `settings.reminderEnabled` is copied.
- `saveCode.ts` exports and imports the whole document, settings included.
- `DailyReminderSync.tsx:34-45` runs `syncDailyReminders` when loading ends or when language,
  enabled, hour, streak, today or todayDone changes. The permission is not an input.
  `DailyReminderSync.tsx:25-32`: a resume only updates `today`, so a same-day resume changes nothing.
- `reminders.ts:81-84` cancels everything, then returns silently when permission is not granted.
- `SettingsDialog.tsx:286-297`: the hour buttons call `setReminder(true, hour)` without asking.

## Reachability
Settings > Export on phone A with reminders on > Settings > Import on phone B. This is the documented
use of the feature (locale.ts `saveDescription`: "Move your game to another copy of it (artifact,
website, phone) with a code"). A new phone has not granted the permission: on Android 13+
expo-notifications 57.0.21 answers granted=false, canAskAgain=true until asked
(NotificationPermissionsModule.kt, getPermissionsWithPromiseImplApi33); iOS also needs a request.
Not affected: Android 12 and older (granted by default), Expo Go (feature hidden, features.ts).

## Safeguards looked for
- Another permission request: none in src/ or App.tsx.
- A message on import: only `saveImportDone` / `saveImportNotSaved`.
- Switching off and on again asks for the permission (workaround, needs the player to suspect it).
- A permission granted outside the app is used at the next day change, restart or plan change,
  not on a same-day resume.

## Developer knowledge
- tests/HomeScreen.test.tsx: "asks for permission before turning the reminder on" and "explains when
  notifications are blocked" (setReminder not called): enabled is meant to imply permission.
- Commit 6dad155 (save codes) says the import "replaces the progress" and gives one device-bound
  exception, the player id. Reminders and permission are not mentioned.
- No TODO, comment, doc or test covers an import with reminders on.

## Known status
GitHub searched read-only on 2026-12-26: all issues and PRs, open and closed (6 merged PRs, no
issues), issue and review comments (none). Nothing about reminders, notifications or permission.
Local git history: no fix. Not known -> proceed to reproduction.
