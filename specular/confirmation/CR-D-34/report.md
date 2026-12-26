# CR-D-34: The streak reminder promises a streak that is already lost

- **Source**: Code Review
- **Novelty**: NEW. I searched the upstream issues (none), the 6 merged pull requests with their comments, and the latest commit messages on all 9 branches. `reminders.ts` is identical on every branch, so no fix is pending. The branch `claude/youthful-dirac-8n4qj6` holds this same Specular run's own output, so I did not count it as a prior report, and I did not open its other findings.
- **Severity**: Low suggested (the finding says Medium). The message is wrong, but no progress is lost.
- **Location**: `src/app/reminders.ts:93-101`

## Description
`syncDailyReminders` puts "N-day streak is on the line" on the first planned reminder. That first reminder is tomorrow's in two cases:

- **Today is already solved:** tomorrow can still save the streak, so the text is right.
- **The reminder hour has passed and today is unsolved:** today was the last chance, so the text is wrong when it appears.

The code does not tell the two cases apart.

## Trigger scenario
1. The player has a 4-day streak and reminders switched on.
2. On day 5 they open the app after the reminder hour, for example by tapping that day's reminder, and do not solve the puzzle.
3. They do not open the app again before the day 6 reminder.
4. On day 6 the phone says the 4-day streak can be saved before midnight, but the app already counts 0.

With the 9:00 reminder, any later visit on day 5 without solving is enough.

## Developer intent
- The comment at `reminders.ts:70` says the streak is "mentioned in the first reminder while it is at stake". Here it is no longer at stake.
- The existing test for the streak text covers only a morning sync. The passed-hour case checks the dates, not the text.
- A missed day cannot be repaired: archive solves do not count towards the streak (`ProgressProvider.tsx:271-285`).

## Reproduction result
**PASS (bug triggered) at Level 0.** The test runs the real `App` for Android on the real `expo-notifications` JavaScript. Only the native modules are replaced, by a simulated phone that shows each notification at its time. The streak is earned by solving four daily puzzles on the board. I did not run it on a physical device.

Command: `repro/test_bugCR-D-34_run.sh`

Output on the original source (`cef8782`), excerpt:
```
2026-11-13 08:00  daily puzzle solved; summary screen says "SÉRIE ACTUELLE 4 jours"
2026-11-14 18:00  PHONE SHOWS  "Série de 4 jours en jeu : relie les rails avant minuit !"
2026-11-14 18:05  app opened
2026-11-15 18:00  PHONE SHOWS  "Série de 4 jours en jeu : relie les rails avant minuit !"
2026-11-15 18:01  app opened
2026-11-15 18:01  statistics screen says "Série actuelle : 0 jours"
2026-11-15 18:05  app opened
2026-11-15 18:05  daily puzzle solved; summary screen says "SÉRIE ACTUELLE 1 jour"

    -   "Un nouveau trajet est prêt. Garde ta série en vie !",
    +   "Série de 4 jours en jeu : relie les rails avant minuit !",

  ✓ runs the Android build with reminders on (78 ms)
    ✕ BUG: the 18:00 reminder announces a streak at stake that is already lost (3247 ms)
    ✕ BUG: the 9:00 reminder announces a streak at stake that is already lost (2469 ms)
    ✓ opened before the reminder hour on day 5: day 6 gets the plain text (1975 ms)
    ✓ opened again on day 6 before the hour: the wrong text is replaced in time (2627 ms)
    ✓ solved on day 5 after the hour: the day 6 streak text is true (2547 ms)
Tests:       2 failed, 4 passed, 6 total
```
The 15 November "PHONE SHOWS" line is the bug. The next lines show that the streak was already 0, and that doing what the reminder asks gives 1. The expected text for that day is the plain one.

With `repro/test_bugCR-D-34_fix.patch` applied, all 6 tests pass. The project's 5 reminder tests and the typecheck also pass with it. The patch is not applied to the source.

## Recommendation
Put the streak text on the last day that can still save the streak: tomorrow if today is solved, otherwise today. The patch does this in `syncDailyReminders`. Also add a unit test for the text when the hour has passed and today is unsolved.

## Checklist
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** None. The save comes from playing through the app.
3. **Which real consumer sees the wrong outcome?** The player, through the notification scheduled at `src/app/reminders.ts:94` from `src/state/DailyReminderSync.tsx:38`. The app's own count at `src/screens/StatsScreen.tsx:203` contradicts it.
4. **Permanent, or later masked?** Once shown, the wrong message is not corrected. Opening the app on day 6 before the reminder hour does replace the text in time, and a control test confirms this. That does not cover this scenario, because the reminder is meant for players who have not opened the app that day.

---
