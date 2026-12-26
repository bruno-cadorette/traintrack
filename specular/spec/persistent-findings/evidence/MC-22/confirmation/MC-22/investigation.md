# MC-22 investigation (evidence only, written before reproduction)

Source revision: cef8782 (upstream e2d8cde + leaderboard URL pointed at localhost). Worktree source unmodified.

## Code audit
- `src/game/useGame.ts:109-138` session init. campaign / weekly / free / hell: start = now - (draft?.elapsedMs ?? 0).
  daily / archive: start = draft?.startedAtMs ?? now. No draft -> clock starts at the moment of opening.
- `src/game/useGame.ts:161-181` saveDraft is the only writer of elapsedMs / startedAtMs. Called from
  dispatch when the grid changes and the board is not solved (:284) and from markHintUsed (:311, campaign only).
- `src/screens/GameScreen.tsx:473` Back button is a bare `navigation.goBack()`. grep for beforeRemove / AppState /
  blur in useGame, GameScreen: none. Nothing saves the time on leaving, unmount or backgrounding.
- So lost time = (time from last grid change to leaving), or from opening if there was no change.
  - weekly, campaign, free, hell: lost before the first move AND after the last move.
  - daily, archive: startedAtMs is a wall-clock start, so once a first move is saved nothing is lost (time away
    counts too). Lost only when the board is left before the first move.
- Consumers of the recorded duration:
  - completeWeekly / completeDaily / completeArchive keep the MINIMUM (ProgressProvider.tsx:311, dailyProgress.ts:29),
    so a too-short time is never corrected by a later honest one.
  - HomeScreen.tsx:129-144 shows the weekly best time; DailySummaryScreen shows / shares the daily time.
  - stars.ts:26 third star if elapsed <= target; wallet.ts: 10 tickets per star.
  - achievements.ts:63 + 'express' achievement: daily under 60 s -> 60 tickets, counted in the leaderboard total.

## Reachability
Normal UI only: Home -> board -> Back -> Home -> board -> solve. No fault, no race, no concurrency.

## Safeguards looked for
None found that restores the time (no save on leave, no max(), no plausibility check). To be proven by reproduction.

## Developer knowledge
- useGame.ts:119 "Left for days, a weekly board counts only the time actually spent on it." (commit 7ce2e30)
- progressStorage.ts: weeklyDraft "The weekly challenge under way, with its play time so far."
- progressStorage.ts SavedDraft "play time so far and whether a hint was shown, for the stars." (0f31d61)
- useGame.ts:84 "For the campaign this is a virtual start: now minus the play time already saved."
  -> stated intent is play time actually spent. No comment, doc or commit accepts losing study time.
- tests/game/useGame.test.tsx:348,416 assert that play time of an earlier session is added to the next one
  (resume from a draft). No test covers leaving after thinking without a move.
- ARCHITECTURE.md: nothing on timing.

## Known status
- Upstream bruno-cadorette/traintrack via REST, read-only: 0 issues; 6 PRs (#1-#6, all merged), titles are CI, UI,
  Inferno/leaderboard, hints; none on the clock. Default branch HEAD e2d8cde. `git log` search on
  time/temps/chrono/timer/elapsed: only the commits introducing the timer. No prior report -> NEW.
- Branch claude/youthful-dirac-8n4qj6 (91acbf7, 2026-12-26) carries this same Specular run's own output. Not a prior
  report; its finding files were not opened.

## Counterexample notes
- Cited CE MC_hunt_s8_time_short_bfs.out (daily): OpenDaily, InitSession, **Back, then Tick**, OpenDaily, InitSession,
  solving Move -> best 0. The tick happens AFTER leaving: no on-screen time is lost in that exact order. It is a harm
  only under the daily wall-clock rule (time away counts once a move was made).
- Variant MC_var_s8_short_weekly_bfs.out: OpenWeekly, InitSession, **Tick, then Back**, OpenWeekly, InitSession,
  solving Move -> best 0. Here time on the board is lost. Same code site. This is the finding's stated main case.
- Reproduction must therefore cover both orders and not present the first as proof of the second.

## Reproduction (Phase 2, added after the run)
- Level 0. Real unmodified web build, Chrome 159, mouse and clicks only, real elapsed time. Log: repro/test_bugMC-22.log
- `repro/test_bugMC-22_run.sh <worktree>` -> exit 1 (5 scenarios too short, 3 controls ok, 0 test errors).
- No mask: after an app restart the home ticket still shows 00:02, and an honest replay does not replace it (minimum kept).
- Cited daily CE in its exact order (Back before Tick): only 0.8 s of on-screen time was lost (2.4 s on screen, 1.6 s
  stored). It does not show the harm by itself. The harm was shown with the order of the weekly variant (Tick before
  Back), also for daily; traces/clock_forgets_study_time.ndjson has that order for both modes.
- Existing tests useGame + weeklyProgress: 13/13 pass on the same source; none covers leaving without a new move.
- Not run: archive (same code path as daily), Android/iOS, free and Inferno (their time is shown but not stored on completion).
