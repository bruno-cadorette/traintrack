# MC-15: An archive screen drawn yesterday credits a past day to the streak

- **Source**: MC (`spec/output/MC_hunt_s5_streak_bfs.out`, invariant `StreakOnlyFromTheDay`)
- **Novelty**: NEW
  - The upstream repository has no issues. Its 6 PRs are all merged, and none of their titles, bodies or comments mention this.
  - Neither the file's two commits nor the unmerged branches change this behaviour.
  - Commit `91acbf7`, pushed today, looks like this pipeline's own export. I judged that from its file names, did not read its findings, and do not count it as a prior report.
- **Severity**: Medium
- **Location**: `src/screens/DailyArchiveScreen.tsx:182` (stale `today`), used at `:195-200`

## Description
`DailyArchiveScreen` works out today's date only when it renders. It has no midnight timer and no listener for the app coming back to the foreground. If it stays open past midnight, the finished day is still marked "Aujourd'hui" (today), and tapping it opens the puzzle in `daily` mode.

`completeDaily` (`ProgressProvider.tsx:239-258`) never compares the date with the current day. The past day is therefore saved as solved on time, which repairs or extends the streak and pays 25 tickets instead of 10.

## Trigger scenario
1. The player solves the daily puzzles of the 21st, 22nd and 23rd, but not the 24th.
2. On the evening of the 24th they open Archives and leave it on screen, or let the device sleep.
3. After midnight, or the next morning, they tap the 24th, which is still marked as today, and solve it.

This matches the counterexample: `Midnight` → `OpenDaily` (day 1 while `now = 2`) → `InitSession` → `Move` → `streakWrongDay`.

**Limits:**
- Any redraw of the screen after midnight refreshes the date and avoids the bug. Examples are the phone's automatic dark mode switching, a window width change, or using the month arrows.
- If the system kills the app overnight, it restarts on Home, so the stale screen is gone.

## Developer intent
- The commit that added the archive (`0f31d61`) says it is "sans effet sur la série" (no effect on the streak).
- The screen itself says "Puzzles replayed here do not count toward your daily streak" (`locale.ts:716`).
- `ARCHITECTURE.md:205` lets a game *started before* midnight keep its date. Here the game is opened after midnight.
- `HomeScreen.tsx:39-79` already handles this case, with both a midnight timer and a foreground listener. The archive screen has neither.

## Reproduction result
**PASS at Level 0.** Command: `bash repro/test_bugMC-15_run.sh`. The full output is in `repro/test_bugMC-15.log`.

The earlier days are really played on their own dates, so no state is injected. The bug was triggered in two environments:
- the whole `App` under jest, where the finger stroke is passed to the board's own drag callback;
- the exported web build in Chrome, using mouse input and a controlled clock.

Whole app under jest:
```
[MC-15] open over midnight, before: {"now":"2026-12-25","completedDaily":["2026-12-21","2026-12-22","2026-12-23"],"archiveBestTimes":[],"currentStreak":0,"earnedTickets":195}
[MC-15] the 24th is still labelled "Aujourd’hui" on the 25th: true
[MC-15] game opened as: "daily"
[MC-15] open over midnight, after: {"now":"2026-12-25","completedDaily":["2026-12-21","2026-12-22","2026-12-23","2026-12-24"],"archiveBestTimes":[],"currentStreak":4,"earnedTickets":220}
[MC-15] tickets paid: 25
[MC-15] statistics page after a restart: "Série actuelle : 4 jours"
[MC-15] control, after: {"now":"2026-12-25","completedDaily":["2026-12-21","2026-12-22","2026-12-23"],"archiveBestTimes":["2026-12-24"],"currentStreak":0,"earnedTickets":205}
[MC-15] control, tickets paid: 10
[MC-15] control, statistics page: "Série actuelle : 0 jours"
[MC-15] control, the home menu opens: "daily-2026-12-25"
Tests:       4 passed, 4 total
```
Web build in Chrome:
```
1. BUG: archive left open over midnight
  ok   the 24th is still marked as today on the 25th
  statistics after a reload at 09:00 on the 25th: "Série actuelle : 4 jours"
2. BUG: device asleep overnight on the archive
  ok   the 24th is still marked as today after waking up
  ok   the past day is stored as solved on its day
3. CONTROL: same night, archive closed and opened again after midnight
  statistics after a reload at 09:00 on the 25th: "Série actuelle : 0 jours"
all checks passed: MC-15 reproduced in the browser
```
The control is the same night and the same solve, but the archive is closed and reopened after midnight. It gives the correct result: streak 0 and 10 tickets.

I did not run it on a physical phone. The overnight resume was simulated with app-state events in jest and a clock jump in Chrome.

**Checklist**
1. Did Level 0 or Level 1 alone trigger it? **Yes**, Level 0.
2. Injected state: not applicable, none was used.
3. Real consumers that see a wrong outcome:
   - the statistics page shows a streak of 4 instead of 0 (`StatsScreen.tsx:70` and `:203`);
   - the earned ticket total is 15 too high (`wallet.ts:40-47`), and the shop balance is computed from it (`ShopScreen.tsx:219`).
4. Is the bad state permanent? **Yes**. It is written to storage and is still there after a restart, and nothing corrects it later. A redraw only helps if it happens before the tap.

## Recommendation
- **Smallest fix:** at `DailyArchiveScreen.tsx:195`, compare with the date at the moment of the tap: `if (day.date === getLocalDateKey(new Date()))`. I tried this temporarily: both bug scenarios then recorded an archive solve, with streak 0 and 10 tickets. The controls and the existing `ProgressScreens` tests still passed.
- **Also:** move Home's midnight and foreground refresh into a shared `useToday()` hook and use it here, so the calendar itself shows the right day. With only the smallest fix, the new day stays greyed out until the screen redraws.

---
