# CR-D-25 investigation (evidence only)

Source: cef8782, unmodified. Historical lookup (`specular findings lookup`): no record.

## Code audit
- `src/game/useGame.ts:156-159` `elapsedNow` = `max(0, Date.now() - startedAtRef)`: wall clock, not monotonic; a negative duration becomes 0.
- `src/game/useGame.ts:131-138`: daily and archive drafts resume from the absolute `startedAtMs` in the draft, so a clock correction made while the app is closed counts too. Weekly, free, Inferno and campaign resume from `elapsedMs` (lines 113-130), so only a change during the session matters.
- `src/game/useGame.ts:183-208` `recordCompletion` passes that duration to `completeDaily`, `completeArchive`, `completeWeekly`.
- `src/game/dailyProgress.ts:24-32` rejects only negative or non-finite values; `previousBest <= durationMs` then keeps 0 for ever. Used by `completeDaily` and `completeArchive` (`ProgressProvider.tsx:239-287`). `completeWeekly` has its own `Math.min` (`ProgressProvider.tsx:298-315`): same result.
- Call chain: Home button -> GameScreen -> `useGame.dispatch` -> board solved -> `recordCompletion` -> `ProgressProvider.commit` -> storage. Normal play.
- Safeguards looked for: none. The loader accepts 0 (`progressStorage.ts:423-447`, `>= 0`), nothing compares the start with the present, nothing repairs a stored 0.

## Consumers of the wrong value
- `src/game/achievements.ts:62-67` "Express" (daily under a minute), 60 tickets.
- `src/game/wallet.ts:34-53` earned tickets -> `src/leaderboard/stats.ts` -> `LeaderboardSync` sends the total.
- `src/screens/StatsScreen.tsx:212-213` best time; `src/screens/DailySummaryScreen.tsx:409-414` no later daily can be a "new record" (`durationMs < 0` is never true).

## Trigger
Open a daily, play 5 minutes, the clock goes back 10 minutes (set by hand, or automatic time correcting a fast clock), finish. The correction must be larger than the time since the start to give exactly 0; a smaller one shortens the time.
A time zone change does not trigger it (`Date.now()` is UTC).

## Developer knowledge
- `ARCHITECTURE.md:206`: "Changer l'horloge du telephone peut changer le defi disponible. C'est accepte pour une application hors ligne sans classement." It accepts that the clock changes which puzzle is offered, not wrong durations, and its reason ("no leaderboard") stopped being true with 2cbbbd9 (2026-11-06).
- `useGame.ts:119`: "a weekly board counts only the time actually spent on it": the intent is time really played.
- Clamp added in 0f31d61 (moved from an older helper), range check in 36c5cc4; neither commit message mentions the clock. No test covers a clock change or a duration of 0.

## Known status
GitHub bruno-cadorette/traintrack, read-only, 2026-12-26: 0 issues; PRs #1-#6 (all merged): titles read, bodies and comments searched for clock/time terms; unmerged branches compared with main for changes to useGame or dailyProgress; last commit on main e2d8cde (2026-11-08). Nothing reports this. Not known -> reproduction.
