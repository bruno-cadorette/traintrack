# MC-22: Time since the last move is forgotten when a game is left

- **Source**: MC
- **Novelty**: NEW. I checked upstream `bruno-cadorette/traintrack` read-only: 0 issues, and none of the 6 PRs (all merged, latest 2026-11-08) is about the clock. Commit history shows nothing on it either.
- **Severity**: Medium
- **Location**: `src/game/useGame.ts:161` (only place the time is saved), `src/game/useGame.ts:109` (clock rebuilt on opening)

## Description
Play time is saved only by `saveDraft`, which runs when the grid changes or a campaign hint is used. The Back button is a plain `navigation.goBack()` (`GameScreen.tsx:473`), and nothing saves the time on leaving or closing.

When the board is reopened, the clock restarts from the last move, or from zero if there was none.
- **Weekly and campaign:** time is lost both before the first move and after the last one.
- **Daily and archive:** time is lost only if the board is left before the first move, because they store a start date instead of a duration.

## Trigger scenario
1. Open the weekly challenge, a daily puzzle or a campaign level.
2. Think without making a move.
3. Press Back or close the app.
4. Reopen the board and solve it.

This needs no fault, race or unusual timing.

**The cited counterexample is weaker than the finding.** In `MC_hunt_s8_time_short_bfs.out` (daily), `Back` comes *before* `Tick`, so the time passes after leaving. Run in that exact order, only 0.8 s of on-screen time was lost.

The harm comes from the order in `MC_var_s8_short_weekly_bfs.out`, where `Tick` comes before `Back`. The real trace `clock_forgets_study_time.ndjson` has that order for both weekly and daily. The code site and the violated invariant are the same.

## Developer intent
The code says it means to count time actually played:
- `useGame.ts:119`: "Left for days, a weekly board counts only the time actually spent on it."
- `progressStorage.ts`: "The weekly challenge under way, with its play time so far."
- `useGame.ts:84`: "now minus the play time already saved."

I found no comment, document or commit that accepts losing thinking time. The existing timing tests pass (13/13), but none covers leaving without a new move.

## Reproduction result
**PASS (bug triggered) at Level 0.** I ran the unmodified web build in Chrome, using only clicks, mouse drags and real elapsed time.

Command: `repro/test_bugMC-22_run.sh <worktree>` (1 min 18 s, exit code 1 = bug present)

```
[TOO SHORT] weekly-back: weekly: study 20s, BACK, reopen, solve
    timer on screen before leaving : 00:22
    timer on screen after reopening: 00:00
    stored best time: 2.2s
    home ticket after an app restart: "Temps : 00:02"
    replayed honestly in 8s+: stored best time 2.2s (the minimum is kept)
    time the board was on screen: 24.4s

[TOO SHORT] campaign-back: level 1 (target 47s): study 50s, BACK, reopen, solve
    timer on screen before leaving : 00:50
    timer on screen after reopening: 00:00
    result dialog: "Temps : 1 s", stored stars: 3
    time the board was on screen: 52.1s

[TOO SHORT] daily-back: daily: study 61s, BACK, reopen, solve
    timer on screen before leaving : 01:01
    timer on screen after reopening: 00:00
    stored best time: 1.6s
    Express achievement ("daily puzzle in under a minute"): UNLOCKED; tickets earned: 105
    last totals sent to the leaderboard stub: {"name":"Test","day":"2026-12-26","stars":0,"levels":0,"tickets":105,"dayTickets":105}
    time the board was on screen: 63.2s

scenario                on screen  recorded
weekly-control          23.7s      23.9s     ok
weekly-back             24.4s      2.2s      TOO SHORT
weekly-close            24.3s      2.3s      TOO SHORT
weekly-after-move       24.6s      4.7s      TOO SHORT
daily-control           62.5s      62.6s     ok
daily-back              63.2s      1.6s      TOO SHORT
campaign-control        51.3s      2 stars   ok
campaign-back           52.1s      3 stars   TOO SHORT
daily-cited-order       2.4s       1.6s      (info only)
daily-away-after-move   2.5s       17.6s     (info only)

5 scenario(s) recorded less than the time spent on the board; 0 test error(s)
```

**Expected:** the recorded time matches the time on screen, as in the three controls, which think for the same time without leaving.

**Not run:** archive (same code path as daily), Android and iOS.

### Checklist
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** Not applicable: no state injection and no source patch.
3. **Which real consumer sees a wrong result?**
   - Weekly best time on the home screen (`HomeScreen.tsx:129`).
   - The campaign's under-target star (`stars.ts:26`, called from `useGame.ts:194`).
   - The Express achievement (`achievements.ts:64`), worth 60 tickets (105 against 45 in the control). `LeaderboardSync` then sent that inflated total to the leaderboard stub.
4. **Is it permanent?** Yes. The wrong time survived an app restart, and an honest replay did not replace it because only the minimum is kept (`ProgressProvider.tsx:311`). I found nothing that masks it.

## Recommendation
- **Save the time on leaving:** for unsolved weekly, campaign, free and Inferno boards, save the draft when the game screen is left and when the app goes to the background or the page is hidden. Saving only on unmount would probably miss a closed app.
- **Daily and archive:** store `startedAtMs` when the board is first opened.
- **Side effect to handle:** an untouched board would then have a draft, so the home screen would show it as in progress.
- **Regression test:** open, wait, leave, reopen and solve, once with no move and once after a partial move.

I have not implemented or tested this fix. `issue.json` is written and validates.

---
