# MC-14: After midnight in the foreground, reminders are planned for the wrong day

- **Source**: MC
- **Novelty**: NEW. On 2026-12-25 the upstream tracker had 0 issues and 6 merged pull requests. None of their titles, bodies or comments mention reminders or midnight. `DailyReminderSync.tsx` has had no commit since it was added in `0f31d61`.
- **Severity**: Medium
- **Location**: `src/state/DailyReminderSync.tsx:16` (also `:34`, and `src/app/reminders.ts:36`)
- **Reproduction test**: `repro/test_bugMC-14_reminder_wrong_day.test.tsx`, run with `repro/test_bugMC-14_run.sh`; log in `repro/test_bugMC-14.log`

## Description
`DailyReminderSync` keeps `today` in React state and refreshes it only when the app becomes active again. `syncDailyReminders` applies the resulting `todayDone` flag to the real current date. If the app stays open over midnight, the flag and the date belong to different days. A reminder then rings for a day already solved, or an unsolved day gets none.

## Trigger scenario
**(a) Reminder for a solved day**
1. Reminders are on, and the app stays open from 23:50 to 00:05.
2. The player opens the new day's puzzle from the menu and solves it. No value the effect watches changes, so nothing is replanned.
3. The player closes the app. At 18:00 the reminder rings for the solved puzzle.

**(b) No reminder for an unsolved day**
1. The player starts the daily puzzle at 23:50 with a 3-day streak and finishes it at 00:05.
2. `todayDone` becomes true for yesterday, and the sync removes the new day's reminder instead.
3. Nothing rings on the new day. The next reminder, a day later, announces a 4-day streak that is already broken.

## Developer intent
- The component's comment says "solving the puzzle drops today's reminder" (`DailyReminderSync.tsx:9-13`).
- The setting promises a notification only if the day's puzzle is not done yet (`src/app/locale.ts:312`).
- `ARCHITECTURE.md:204-205` says the menu re-evaluates the date at midnight, and that a game started before midnight counts for its start date.
- `HomeScreen.tsx:55` has a midnight timer and `LeaderboardSync.tsx:38` reads the date on each render. Only the reminder component misses midnight.
- No existing test covers `DailyReminderSync` or midnight.

## Reproduction result
**PASS (bug triggered), Level 0**; Levels 1 to 3 were not needed. The test replaces only native modules, the network and the clock. The notification scheduler is a stand-in that stores what the app schedules and delivers it on time; no real phone was used.

Command: `repro/test_bugMC-14_run.sh`. Excerpt, with the queues shortened to their first entry:

```
--- (a) BUG: the reminder of the solved day still rings
2026-10-14 00:05  solved the puzzle of 2026-10-14; queue: 2026-10-14 18:00, ...
2026-10-14 00:05  app goes to background; queue: 2026-10-14 18:00, ...
2026-10-14 18:00  >> NOTIFICATION "Un nouveau trajet est prêt. Garde ta série en vie !" (that day's puzzle solved: true)
expected: no notification on 2026-10-14; actual: 1
--- (b) BUG: the new, unsolved day gets no reminder, and the streak is lost
2026-10-14 00:05  still playing 2026-10-13; queue: 2026-10-14 18:00, ...
2026-10-14 00:05  solved the puzzle of 2026-10-13; queue: 2026-10-15 18:00, ...
expected: a notification on 2026-10-14 at 18:00 (4-day streak at stake); actual: none
2026-10-15 18:00  >> NOTIFICATION "Série de 4 jours en jeu : relie les rails avant minuit !" (that day's puzzle solved: false)
the first reminder comes on 2026-10-15, promises a 4-day streak; the streak is 0

✓ BUG: the reminder of the solved day still rings
✓ CONTROL: same steps, but the app was resumed after midnight: it does not ring
✓ BUG: the new, unsolved day gets no reminder, and the streak is lost
✓ CONTROL: same puzzle finished before midnight: the next day rings
✓ MASK CHECK: only reopening the app before the hour repairs the queue
Tests:       5 passed, 5 total
```

- **Match with the counterexamples:** (a) follows states 7–14 of `MC_hunt_s5_reminder_bfs.out`, and (b) follows states 7–17 of `MC_hunt_s5_reminder_missing_bfs.out`.
- **Root cause check:** on a scratch copy where only `today` is read at each render, both BUG tests and the mask check fail, because the wrong outcome no longer happens. Both controls still pass (`fix-control.log`).

**Checklist**
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** None. The test starts from an ordinary stored save (tutorial done, plus a 3-day streak in case b), and reminders are turned on in the settings dialog.
3. **Who observes the wrong outcome?** The player, through the phone's notifications scheduled at `src/app/reminders.ts:94`. They get a false reminder in (a) and miss a real one in (b).
4. **Permanent or masked?**
   - Reopening the app before the reminder hour repairs the queue; the mask check shows this.
   - Nothing repairs it while the app stays open or stays closed. The reminder exists for players who have not reopened the app, so they are not protected.
   - A notification that rang or was missed cannot be undone.

## Recommendation
Read the date at each render, as `LeaderboardSync` does: `const today = getLocalDateKey(new Date())`. Keep the app-state listener only to force a render on resume. This fixed both cases in the scratch copy, and the existing `tests/app/reminders.test.ts` still passes. Add a test of `DailyReminderSync` across midnight.

---
