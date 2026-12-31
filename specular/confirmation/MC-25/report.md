# MC-25: Study time is forgotten on leaving when the slot holds another started board

- **Source**: MC (`spec/output/Update_s8_slot_bfs.out`, `NoTimeTooShort` violated at state 19)
- **Novelty**: NEW. I searched all 8 pull requests (the last merged 2026-12-27), the issues (none besides those PRs) and the 20 latest commits, and found no report. The refusing guard first appears in 352be9e (PR #8), so no earlier report can describe it. MC-22 is related: same symptom, different and older cause.
- **Status**: REPRODUCED (Level 0)
- **Severity**: Medium (as proposed in the finding)
- **Location**: `src/state/ProgressProvider.tsx:179`
- **Reproduction test**: `repro/test_bugMC-25_study_time_refused.test.tsx`, run with `repro/test_bugMC-25_run.sh`

The previous attempt ended on a rate limit, not on a rejected artifact.

## Description

Leaving a board with nothing drawn on it saves only its play time, in a draft marked `untouched`. `keepsDraft` refuses such a draft when the mode's single slot holds another started board. The refusal is silent, because `update` returns `true`, and the time is stored nowhere else.

At the next opening the clock restarts at zero, and the best time ends up too short. For the weekly challenge, the protected board can be last week's. Home only opens the current week (`src/screens/HomeScreen.tsx:249`), so the guard protects a game that can no longer be resumed.

## Trigger scenario

1. In week 45, open the weekly challenge, make one move and leave.
2. In week 46, open the new challenge, think for five minutes without drawing, and go back. Do this twice.
3. Open it again and solve it.

The same loss happens in two other modes:
- **Archive:** a day opened while another day is started.
- **Inferno:** a level opened after a started replay of the previous one.

## Developer intent

- **For the guard:** its comment says "A board that was only looked at does not take the place of another one the player has worked on". The test at `tests/state/ProgressProvider.test.tsx:89` asserts this for archive and Inferno. Neither mentions the lost time, and there is no weekly case.
- **Against losing the time:**
  - `useGame.ts:256`: "Leaving keeps the time spent since the last move."
  - `useGame.ts:251`: "Its time runs from now on, even if the player leaves before the first move."
- **Compared with e2d8cde:** from reading the old code (I did not run it), time was saved only with a move. This is therefore an incomplete repair of MC-22, not a new loss.

## Reproduction result

Level 0 was enough. The test runs the whole `<App />` on unmodified ed7b97c, apart from the private copy's leaderboard address. It uses the app's own buttons, and the app creates every draft itself. Only the date, timers, network and storage are test doubles, and the starting save only marks the tutorial and ground introductions as seen.

Command: `repro/test_bugMC-25_run.sh` (35 s). Lines from `confirmation/MC-25/repro.log`:

```
[MC-25] inferno, slot=hell-1 : hell-2 timer at 2nd open = 00:01
    ✕ BUG: the time is lost when a replay of the previous level was started (25668 ms)
[MC-25] inferno, slot=free : hell-2 timer at 2nd open = 05:02
    ✓ control: the time is kept when the slot is free (25141 ms)
[MC-25] archive, free slot     : timer at 2nd open = 05:03, best time stored = 327000 ms
[MC-25] archive, other day in  : timer at 2nd open = 00:01, best time stored = 25000 ms
    ✓ control: the time runs from the first opening when the slot is free (2319 ms)
    ✕ BUG: it starts again at each opening when another day was started (3355 ms)
[MC-25] weekly, last week's in : timer at open/leave = 00:01 05:01 00:01 05:01 00:01
[MC-25] weekly, last week's in : draft after study = 2026-W45 2000 ms untouched=undefined
[MC-25] weekly, last week's in : best time stored = 109000 ms, Home shows 01:49 (109 moves)
    ✕ BUG: the time of both visits is lost when last week’s unfinished board is in the slot (23416 ms)
    Expected: >= 600000
    Received:    109000
[MC-25] weekly, free slot      : timer at open/leave = 00:01 05:01 05:02 10:02 10:03
[MC-25] weekly, free slot      : draft after study = 2026-W46 602000 ms untouched=true
[MC-25] weekly, free slot      : best time stored = 711000 ms, Home shows 11:51 (109 moves)
    ✓ control: the time of both visits counts when the slot is free (22742 ms)
```

The `BUG` tests assert the correct behaviour, so their failure is the reproduction. With the same 109 moves and the same two visits, 11:51 is stored when the slot is free and 1:49 when last week's board is in it.

This matches the counterexample: `OpenWeekly`, `InitSession`, `Tick`, `Back`, `LeaveClosed` (draft refused), `OpenWeekly`, `InitSession` (clock at 0), `Move`. The test adds a second study visit.

### Checklist

1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was state injected or source patched?** No, neither.
3. **Which real consumer sees the wrong outcome?**
   - Weekly: the Home screen shows the wrong best time (`src/screens/HomeScreen.tsx:87` and `:97`).
   - All three modes: the game timer restarts (`src/screens/GameScreen.tsx:216`).
   - Archive: the stored time is wrong too, but I found no screen that displays it later.
4. **Is the bad state permanent?** Yes. The wrong weekly time was still there after closing and relaunching the app. `betterTime` keeps the smallest value, so a slower, honest replay cannot correct it. The first move does replace the old draft, but only with the current visit's time.

## Recommendation

- **Weekly:** let this week's draft replace an older week's, for example by refusing only when `kept.week > week`. Nothing resumable is lost.
- **Archive and Inferno:** keep protecting the started board, but store the studied board's time (or first opening) separately, keyed by day or level.
- **Tests:** add a weekly case next to `ProgressProvider.test.tsx:89`, and assert the time as well as the kept draft.

I have not implemented or tested these changes.
