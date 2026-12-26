# MC-14 investigation

## Code audit
- `src/state/DailyReminderSync.tsx:16` keeps `today` in React state. Only the AppState `active` event updates it (`:25-32`). There is no midnight timer.
- `:18-23` derive `todayDone` and `streak` from that `today`; `:34-45` runs the sync only when one of the derived values changes.
- `src/app/reminders.ts:75` takes `now = new Date()`, and `getReminderDates` (`:28-43`) applies `todayDone` to offset 0 of the real date. The flag and the date can therefore belong to different days.
- Call chain: board stroke -> `useGame.dispatch` -> `recordCompletion` -> `ProgressProvider.completeDaily(date, ...)` -> `progress.completedDaily[date]` -> `DailyReminderSync` render and effect -> `syncDailyReminders` -> expo-notifications schedule.
- Reachability: normal play with the app in the foreground across midnight, on Android or iOS, in a build outside Expo Go with reminders enabled.

## Trigger scenarios
- (a) App open over midnight, the new day's puzzle is opened from the menu and solved. `completedDaily[yesterday]` and the streak seen from yesterday do not change, so the effect does not run. The reminder of the solved day stays queued.
- (b) Yesterday's puzzle is finished after midnight. `todayDone` becomes true for yesterday, the effect runs, and `getReminderDates` skips the new day.

## Safeguards
- Resuming the app, or a new launch, before the reminder hour computes the right date and repairs the queue. Nothing repairs it while the app stays open or while it stays closed. The reminder is meant for a player who does not open the app, so the repair does not cover the case that matters.

## Developer evidence
- Component comment, `DailyReminderSync.tsx:9-13`: "solving the puzzle drops today's reminder, and coming back on a new day queues the next week again."
- Setting text, `src/app/locale.ts:312`: "Une notification si le puzzle du jour n'est pas encore fait."
- `ARCHITECTURE.md:204-205`: the date is re-evaluated at midnight if the menu stays open; a game started before midnight keeps its date and its success counts for the start date. Line 253 asks for tests of resuming after midnight.
- `src/screens/HomeScreen.tsx` has a midnight timer for the same date, and `src/leaderboard/LeaderboardSync.tsx` reads the date on each render. Only the reminder component misses midnight.
- `tests/app/reminders.test.ts` covers the plan function and `syncDailyReminders`; no test covers `DailyReminderSync` or midnight.
- Git history: the component was added in `0f31d61` and never changed. No commit mentions this behavior.

## Known status
- Upstream tracker read on 2026-12-25 (read-only): 0 issues, 6 pull requests, all merged 2026-11-06 to 2026-11-08. No title, body or comment mentions reminders or midnight. Upstream has no later commit to `DailyReminderSync.tsx` on its default branch. Result: NEW.

## Reproduction
- `repro/test_bugMC-14_run.sh`, log `repro/test_bugMC-14.log`. Level 0; Levels 1 to 3 not needed.
- `fix-control.log`: the same tests on a scratch copy where `today` is read at each render. Both BUG tests and the mask check fail there (they assert the wrong outcome); both controls pass.
- Matches the counterexamples: (a) `MC_hunt_s5_reminder_bfs.out` states 7-14 (schedule, midnight, open daily, solve, no new sync); (b) `MC_hunt_s5_reminder_missing_bfs.out` states 7-17 (schedule, open daily, midnight, solve, sync drops day 2).
