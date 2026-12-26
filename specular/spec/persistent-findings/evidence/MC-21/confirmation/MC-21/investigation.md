# MC-21 investigation: time away from the app counts as play time

Checkout: cef8782 (upstream main e2d8cde plus the localhost leaderboard commit).

## 1. Code audit

- `src/game/useGame.ts:109-130`: campaign, weekly, free and hell sessions get a virtual start,
  `now - draft.elapsedMs`, once per mounted session (`initializedSessionRef`, line 105).
- `src/game/useGame.ts:156-159`: `elapsedNow()` is `Date.now() - startedAtRef.current`.
- `startedAtRef` is written only at session init (142) and at restart (267). `useGame` has no
  AppState, visibility or navigation-focus handling. The only AppState listeners in `src` are
  `HomeScreen.tsx:67` and `DailyReminderSync.tsx:26`, and neither touches the game clock.
- The elapsed time goes to `saveDraft` (161-181) and `recordCompletion` (183-208).

Call chain to stored progress and to the player:
- Weekly: `recordCompletion` -> `completeWeekly` (`ProgressProvider.tsx:305-311`, keeps the minimum)
  -> `weeklyBestTimes` -> home ticket (`HomeScreen.tsx:129,139`) and result dialog.
- Campaign: `computeCampaignStars` (`stars.ts:26`, `elapsedMs <= targetMs`) -> `completeCampaign`
  (`ProgressProvider.tsx:205`, keeps the maximum) -> result dialog (`GameDialogs.tsx:115`),
  tickets (`wallet.ts:37,45`, 10 per star), leaderboard stars (`leaderboard/stats.ts:22`).
- Free and hell use the same clock but record no time. Only the displayed time is wrong there.

Reachability: ordinary use. Open a board, lay some rails, then either send the app to the
background or choose Help > "Revoir le tutoriel" (`GameScreen.tsx:606`), which pushes the tutorial
over the still-mounted game. Come back and finish.

Safeguards looked for:
- Leaving with the game's Back button unmounts the board; reopening resumes from `elapsedMs`, so
  that absence is not counted.
- If the system kills the process while it is away, the same applies.
- `freezeOnBlur` (`navigation.tsx`) stops redraws of covered screens. It does not stop the clock.
- Nothing corrects a recorded time or star later. Only solving the same board again in a shorter
  time replaces it.

## 2. Developer knowledge

- `useGame.ts:119` (commit 7ce2e30): "Left for days, a weekly board counts only the time actually
  spent on it."
- `useGame.ts:84`: "For the campaign this is a virtual start: now minus the play time already saved."
- `useGame.ts:14`: weekly games "time play like the campaign".
- Tests: "awards campaign stars from the play time and hint use", "times the weekly challenge by
  play time and records it for its week" (`tests/game/useGame.test.tsx`). Neither covers an absence
  on a mounted board.
- Daily and archive games store `startedAtMs` and count wall time on purpose. They are not part of
  this finding.
- No comment, document or test accepts time away as play time.

## 3. Known status

Read-only REST search of the upstream repository, 2026-12-26 (repeated at 07:53 UTC): no issues, six
pull requests, all merged, none about the timer; no issue or review comments; no later commit to
`useGame.ts`; no unmerged branch adds a pause. The branch `claude/youthful-dirac-8n4qj6`, committed
the same day at 03:02 UTC, contains this run's own exported output, so it is not an independent
report. Its findings were not opened. The persistent-findings registry has no match. Result: NEW.

## 4. Counterexample

`spec/output/MC_hunt_s8_time_long_bfs.out`, states 6-11: OpenWeekly, InitSession, GoAway, Tick,
Resume, Move (solves the board); `NoTimeTooLong` is violated. The tests follow the same steps, with
half of the board drawn before the absence.

## 5. Reproduction

- `repro/test_bugMC-21_away_counts_as_play.mjs`, Level 0: unmodified web export in Chrome, real
  clock, 50 s in another tab or in the tutorial. An earlier run with 60 s gave the same result.
- `repro/test_bugMC-21_away_counts_as_play.test.tsx`, Level 1: the whole `App.tsx` on the native code
  path, simulated clock and AppState events, 8 h away. The board's drag callback is called directly.
- Command: `bash repro/test_bugMC-21_run.sh <checkout>`; output: `repro/test_bugMC-21.log`. After
  that log was written, one type annotation was added to the jest file; it was run again with the
  same results.
- Not run on a physical Android or iOS device.
- `repro/test_bugMC-21_fix.patch` pauses the clock on AppState changes. In a separate copy, all four
  8 h cases passed, along with the existing useGame and GameScreen tests and the type check. It does
  not cover the tutorial opened over a board, and it was not tried in the browser.
