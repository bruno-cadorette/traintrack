# CR-D-40: Resetting a won campaign level keeps the old hint flag

- **Source**: Code Review
- **Novelty**: NEW. The GitHub repository has six entries in total, all merged pull requests, and none describes this. Upstream `main` has no later fix, and nothing has changed this logic since commit 0f31d61.
- **Severity**: Low (filed as Medium). The player can still get the star by winning again and reopening the level from the map.
- **Location**: `src/game/useGame.ts:263`

## Description
Resetting a level starts a new game: it clears the completion guard, the timer and the result. It does not clear `hintUsedRef`, even when the game being reset was already won.

The next solve is therefore scored as if a hint had been used. The reset also saves `hintUsed: true` into the new draft, so the old flag survives quitting the app.

Leaving and reopening the level gives the opposite result. `completeCampaign` deletes the draft, which is the only stored copy of the flag (`src/state/ProgressProvider.tsx:194-209`).

## Trigger scenario
1. Win a campaign level using a hint. This gives 2 stars, which is correct.
2. Close the result card with Android back, or Escape on the web. The campaign card has no Replay button.
3. Open Settings, choose Reset level and confirm.
4. Solve the level again within the target time, without a hint. The card shows 2 stars and "✗ Sans indice".

From reading the code only, Settings also looks reachable while the victory train is still running, before the card appears. I did not test that route.

## Developer intent
The intent is not fully settled, and the verdict depends on how one comment is read.

- **For the current behaviour:** the comment at `useGame.ts:299` says "A hint costs the campaign's no-hint star, even if the level is restarted." Read literally, this covers any restart, but it does not mention a level already won.
- **Against it:**
  - The target guidance (question 3) expects each solve to be "recorded once with its own values".
  - `ARCHITECTURE.md:186` treats restarting and replaying alike.
  - The flag is stored per game in progress, next to its play time.
  - If the penalty were meant to outlast a win, reopening the level would not remove it.
- **Tests:** no existing test restarts a level after a hint.

I read the comment as covering unfinished levels. If you meant it to cover won levels too, the reset path is correct and the reopen path is the one that gives an extra star.

## Reproduction result
**Reproduced at Level 0.** The test renders the whole app on empty mocked storage and drives it through its buttons, board touches and dialogs. The source is unmodified and no progress is injected. Only device-side pieces are simulated: the reduce-motion setting, the screen insets, the confirmation alert and the back button.

Command: `repro/test_bugCR-D-40_run.sh`

```
    path A: win with hint -> back to campaign -> reopen -> solve without hint
      1st solve, hint used       : card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
      2nd solve, NO hint, reopened: card=3/3 [finished ✓, no hint ✓, under target ✓] | stored stars=3 tickets=50 leaderboard stars=3
    path B: win with hint -> reset in place -> solve without hint
      1st solve, hint used       : card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
      draft written by the reset: hintUsed=true
      2nd solve, NO hint, reset   : card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
    path C: win with hint -> reset in place -> quit app -> relaunch -> solve without hint
      1st solve, hint used       : card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
      draft on disk after quitting: hintUsed=true
      2nd solve, NO hint, relaunch: card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
    control 1: win without hint -> reset in place -> solve without hint
      2nd solve, NO hint, reset   : card=3/3 [finished ✓, no hint ✓, under target ✓] | stored stars=3 tickets=50 leaderboard stars=3
    control 2: hint -> reset before finishing -> solve without another hint
      1st solve, hint before reset: card=2/3 [finished ✓, no hint ✗, under target ✓] | stored stars=2 tickets=40 leaderboard stars=2
Tests:       2 failed, 3 passed, 5 total
exit code: 1
```

The "2nd solve" lines of paths B and C show the bug. Both should match path A: 3 stars, 50 tickets and 3 leaderboard stars. Control 1 shows that a reset alone does not cost a star.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** Not applicable; none was used.
3. **Which consumer sees the wrong outcome?** The result card (`src/game/components/GameDialogs.tsx:113`) shows the wrong result. The stored stars then feed the ticket balance (`src/game/wallet.ts:34`) and the leaderboard total (`src/leaderboard/stats.ts:16`).
4. **Permanent or masked?** Not masked. The solve is stored with 2 stars and nothing corrects it later. Path C shows that quitting and relaunching does not help. Only another win, followed by reopening the level, clears the flag.

## Recommendation
In the `restart` branch, clear `hintUsedRef` and `hintUsed` when `completionRequestedRef.current` is already true, before that guard is reset. A hint then still costs the star when an unfinished level is reset, as the comment says.

With this change (`repro/test_bugCR-D-40_fix.patch`), tested on a temporary copy:
- All 5 reproduction tests pass, including control 2 for unfinished levels.
- The type check passes.
- The 31 existing tests in the three related test files pass. I did not run the full test suite.

I'd also reword the comment at line 299 to state the rule for a level already won. `issue.json` is written and validates.

---
