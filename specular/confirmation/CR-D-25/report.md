# CR-D-25: Setting the clock back during a game records a best time of zero

- **Source**: Code Review
- **Novelty**: NEW. The GitHub repo has 0 issues. None of its 6 PRs (all merged) mentions this, and no unmerged branch changes `useGame.ts` or `dailyProgress.ts`. The branch `claude/youthful-dirac-8n4qj6` holds this Specular run's own exported findings, so I did not open it or count it as a prior report.
- **Severity**: Medium as filed. I would rate it Low to Medium: the effect is permanent, but it needs a clock change and pays the extra 60 tickets only once.
- **Location**: `src/game/useGame.ts:156-159`, `src/game/dailyProgress.ts:24-32`, and also `src/state/ProgressProvider.tsx:298-315` (weekly)

## Description
A game's duration is `Date.now()` minus its start, with negative results turned into 0. The best-time update accepts 0 and never replaces it, because no later time is lower. Weekly games use their own `Math.min` and end up the same way.

For a daily, a 0 also counts as "under a minute". That unlocks the Express achievement and its 60 tickets, which go into the leaderboard total.

## Trigger scenario
1. Open the daily, archive or weekly puzzle and play for 5 minutes.
2. The device clock goes back 10 minutes, either by hand or because automatic time corrects a fast clock.
3. Finish the puzzle.

Two variants go beyond the original finding:
- **App closed during the correction:** daily drafts store an absolute start time, so this also gives 0. Archive drafts store it the same way, but I only ran the daily case.
- **Smaller correction:** going back 4 min 30 s after 5 minutes of play records 30.6 s, which still unlocks Express.

## Developer intent
- `ARCHITECTURE.md:206` accepts that changing the clock can change *which puzzle is offered*, "for an offline app without a leaderboard". It says nothing about wrong durations, and a leaderboard has since been added.
- `useGame.ts:119` says a weekly board "counts only the time actually spent on it".
- No commit message or test covers a clock change.

## Reproduction result
**PASS (bug triggered).** The test mounts the real `App.tsx` and plays only through its buttons, on unmodified source `cef8782`. The only assistance is a simulated clock. `fetch` is mocked, so nothing was sent to a server.

Command: `bash repro/test_bugCR-D-25_run.sh` (about 21 s; full output in `repro/test_bugCR-D-25.log`)

```
source: cef8782, modified app files: 0
=== daily game|BUG weekly
    CONTROL no clock change: {"dailyBest":300600,"completed":true,"express":false,"tickets":45,"sentTickets":45}
    summary screen shows 00:00: true
    BUG clock back 10 min: {"dailyBest":0,"completed":true,"express":true,"tickets":105,"sentTickets":105}
    after restart, statistics tile: Best time : 00:00
    draft start is 420.3 s in the future at reopening
    BUG clock corrected between two sessions: {"dailyBest":0,"completed":true,"express":true,"tickets":105,"sentTickets":105}
    BUG clock back 4 min 30 s after 5 min: {"dailyBest":30600,"completed":true,"express":true,"tickets":105,"sentTickets":105}
PASS tests/specularCRD25.test.tsx (20.15 s)
Tests:       2 skipped, 7 passed, 9 total
    BUG weekly, clock back 10 min: {"first":0,"replayMoves":87,"afterFasterReplay":0}
=== BUG archive|CONTROL weekly
    CONTROL weekly: {"first":301780,"replayMoves":87,"afterFasterReplay":1740}
PASS tests/specularCRD25.test.tsx (15.311 s)
Tests:       7 skipped, 2 passed, 9 total
    BUG archive, clock back 10 min: {"first":0,"replayMoves":51,"afterFasterReplay":0}
```

The `BUG` lines show the defect. Without a clock change, the same daily records 300.6 s and 45 tickets, and a faster weekly replay replaces the old time. With the clock change, the best time is 0, the daily pays 105 tickets, and an honest weekly or archive replay is ignored. "Skipped" tests are the ones run by the other of the two parallel processes; all 9 passed.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes. The test uses real buttons and a simulated device clock, with no injected state and no source patch.
2. **Is the pre-condition reachable?** Not applicable, since Level 2 and 3 were not used. The relaunch tests load exactly the bytes the app saved.
3. **Which real consumers see the wrong outcome?**
   - The statistics screen shows "Best time : 00:00" (`StatsScreen.tsx:212-213`).
   - Express unlocks (`achievements.ts:62-67`).
   - The ticket total is wrong (`wallet.ts:34-53`), and `LeaderboardSync.tsx` submits it.
4. **Is the bad state permanent?** Yes. It survives a restart, a faster replay does not replace it, and the loader accepts 0 (`progressStorage.ts:423-447`). From reading `DailySummaryScreen.tsx:414`, no later daily can show "NEW RECORD!" either.

## Recommendation
I have not implemented or tested a fix.
- **Measure play time without the device clock:** use a monotonic timer such as `performance.now()` within a session. Check how it behaves while the phone sleeps.
- **Store elapsed time in daily and archive drafts:** use `elapsedMs`, as weekly drafts already do, instead of an absolute `startedAtMs`. This stops counting time while the app is closed, so it is a product choice.
- **Do not simply reject 0 in `updateDailyBestTime`:** on load, a completed daily with no best time is deleted (`progressStorage.ts:501-506`), so the player would lose the win. It would also miss the smaller-correction case.
- **Existing saves:** a stored 0 needs a one-time repair that keeps the completion.

The investigation notes and a validated `issue.json` are in the finding's work directory.

---
