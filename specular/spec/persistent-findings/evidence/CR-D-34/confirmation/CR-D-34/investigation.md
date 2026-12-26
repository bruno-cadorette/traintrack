# CR-D-34 investigation (evidence only)

## Code audit
- `src/app/reminders.ts:28-43` `getReminderDates` skips today when today's puzzle is solved **or** the reminder hour has passed. Index 0 is then tomorrow in both cases.
- `src/app/reminders.ts:93-101` puts the streak text on index 0 whenever `plan.streak > 0`. It does not look at which of the two reasons removed today.
- `src/game/dailyProgress.ts:83-88` the streak counts back from today when today is solved, otherwise from yesterday. So with today unsolved, the streak is alive only until midnight.
- `src/state/ProgressProvider.tsx:271-285` solving a past day from the archive writes `archiveBestTimes`, never `completedDaily`, so a missed day cannot be repaired later.
- `src/app/locale.ts:318` / `:748` the text: "Série de {streak} jours en jeu : relie les rails avant minuit !" / "Your {streak}-day streak is on the line: connect the rails before midnight!"

## Call chain and reachability
`App.tsx:22` -> `DailyReminderSync` (`src/state/DailyReminderSync.tsx:34-45`) -> `syncDailyReminders` -> `scheduleNotificationAsync`. It runs at every start once the save is loaded, and when a listed value changes. Reachable in Android/iOS development and store builds with the reminder switched on (off by default); not in Expo Go or on the web (`src/app/features.ts`, `reminders.ts:11-13`).

| Why today is skipped | Day of index 0 | Can that day still save the streak? |
|---|---|---|
| today solved | tomorrow | yes, the text is right |
| hour passed, today unsolved | tomorrow | no, today was the last chance |

## Trigger scenario
Streak of N, today unsolved, app opened after the reminder hour, puzzle not solved, app not opened again before the next day's reminder.

## Safeguards seen
- Opening the app the next day before the reminder hour re-syncs with streak 0 and replaces the text.
- Solving today's puzzle later the same day re-syncs and makes the text true.
- A daily game screen left open past midnight still credits its own date (`useGame.ts`, mode `daily`). Finishing it would keep the streak, but only while that screen stays in memory; it also re-syncs.

## Developer knowledge
- `reminders.ts:70`: "Current daily streak, mentioned in the first reminder **while it is at stake**."
- `tests/app/reminders.test.ts:68` "mentions the streak in the next reminder" covers only a morning sync with today unsolved. The passed-hour case (`:31-34`) checks dates only, not the text. No test asserts the behaviour of this finding.
- History of the file: 0f31d61 (added), 6009f5a (lazy import). Neither message discusses the streak text.

## Known status
Searched read-only on 2026-12-26: all issues and pull requests of the upstream repository (6 merged PRs, no issues), their descriptions and comments, the latest commit messages (up to 100) of each of the 9 branches, and the blob of `reminders.ts` on each branch (identical everywhere, so no fix is pending). Nothing reports this mechanism. The branch `claude/youthful-dirac-8n4qj6` holds this same Specular run's own output, which is not a prior report; its other findings were not opened. `specular findings lookup` returned nothing.
