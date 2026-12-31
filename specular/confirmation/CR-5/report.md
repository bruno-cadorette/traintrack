# CR-5: Tickets won while the save can't be read count on the wrong day

- **Status**: REPRODUCED
- **Source**: Code Review (model checking found no violation for this Scenario)
- **Novelty**: NEW. The GitHub repository has no issues, and none of its 8 pull requests (all merged) reports this. The code involved arrived with PR #8 (commit 352be9e). Earlier records MC-12 and MC-13 describe different mechanisms.
- **Severity**: Low to Medium. It affects one day's public board and needs a storage failure that lasts past midnight.
- **Location**: src/state/ProgressProvider.tsx:234-237 (`rebase`), with `applyChange` at 160-164

## Description
Changes made while the save can't be read wait in `unsavedRef`, without the date they were made on. When the save becomes readable, `rebase` applies them again through `applyChange`, which reads the date at that moment.

If midnight has passed, the day of the win is closed with 0 tickets and the new day gets them all. The completion itself keeps its correct date.

## Trigger scenario
1. On 6 November the app starts and storage reads fail, so the game runs without saving.
2. The player wins the daily puzzle at 23:40.
3. The save becomes readable on 7 November. This happens either when the app is resumed at 08:00, or through the app's own retry just after midnight.
4. The 7 November board credits the player with tickets won on 6 November.

## Developer intent
- `ProgressProvider.tsx:618` says "Every change starts the day it is made on".
- `docs/leaderboard-api.md` defines `dayTickets` as "tickets earned on `day`".
- Existing tests cover re-reading a save only within a single day.

## Reproduction result
**PASS at Level 0.** The test drives the whole real app and wins the daily with the hint button. It controls only the storage reads, the clock and app state, and a local stand-in for the leaderboard server.

Command: `repro/test_bugCR-5_run.sh` (about 20 s, 7 of 7 tests pass)

```
SEEN resume: won at: "Fri Nov 06 2026 23:40:14 GMT+0000 (Coordinated Universal Time)"
SEEN resume: save read at: "Sat Nov 07 2026 08:00:00 GMT+0000 (Coordinated Universal Time)"
SEEN resume: completedDaily: {"2026-11-06":"daily-2026-11-06"}
SEEN resume: ticketDay, ticketHistory: [{"date":"2026-11-07","startTickets":0},{"2026-11-06":0}]
SEEN resume: leaderboard writes: ["Lou day=2026-11-07 dayTickets=105"]
SEEN resume: board of 7 November on screen: ["Toi : 105","1. Lou (toi), 105","2. Zoe, 10"]
SEEN open: ticketDay, ticketHistory: [{"date":"2026-11-07","startTickets":0},{"2026-11-06":0}]
SEEN open: leaderboard writes: ["Lou day=2026-11-07 dayTickets=105"]
    ✓ BUG, resume: the save becomes readable the next morning (7082 ms)
    ✓ BUG, app left open: a retry succeeds just after midnight (6601 ms)
```

The control, where the save becomes readable the same evening, shows the correct result:
```
SEEN same evening, next morning: ticketDay, ticketHistory: [{"date":"2026-11-07","startTickets":105},{"2026-11-06":105}]
SEEN same evening: board of 7 November on screen: ["Toi : 0","1. Zoe, 10","2. Lou (toi), 0"]
```

**Old version (e2d8cde):** the same steps lose the solve entirely. PR #8 fixed that loss but introduced the wrong-day credit.

**Rest of the Scenario, with storage working:** I found no other date-change defect.
- A daily opened before midnight and won after it keeps its date and streak, and its tickets count on the new day.
- Moving the clock an hour across midnight and back loses nothing.
- The seven-day memory drops a day's count only after eight other dates have been visited.

**Checklist**
1. **Level 0 or 1 alone?** Yes. The test uses only the app's screens plus failing storage reads, a fault the app is written to handle.
2. **Injected state?** None. The starting save is an ordinary valid one.
3. **Who sees the wrong result?** `LeaderboardSync.tsx:62` sends the wrong day total, and `LeaderboardScreen.tsx:79` shows it. Other players see it too.
4. **Permanent?** Yes, for that day's board. The wrong count is saved, nothing moves tickets back, and `submitScore` keeps the higher value for the same day.

## Recommendation
Store the local date with each unsaved change, apply it under that date in `rebase`, then start the current day. `repro/test_bugCR-5_fix.patch` does this. With it, 6 November keeps its 105 tickets and 7 November shows 0. The 43 related existing tests and the typecheck also pass; I did not run the full test suite.

**Separate observation, not part of this verdict:** on the day a player installs the update, their daily count can come out too low. The new version lowers totals for replayed dailies, as intended, but keeps the day's starting count saved by the old version. In my probe, 100 tickets won showed as 80. This lasts for that day only.
