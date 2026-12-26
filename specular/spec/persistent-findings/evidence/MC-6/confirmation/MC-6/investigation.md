# MC-6 investigation

## Code audit
- Cited site: `src/state/ProgressProvider.tsx:326-343` (`completeFree`). The count is skipped only when
  `current.freeLastSolvedId === puzzleId` (line 331). The document keeps one solved id, so solving any other
  free board makes the earlier one payable again.
- Call chain: hint, tap or drag on `GameScreen` -> `useGame.dispatch` -> `recordCompletion` (`useGame.ts:183-207`)
  -> `completeFree`. `restart` clears the once-only latch `completionRequestedRef` (`useGame.ts:263-264`).
- Two boards alive: the result card's "Changer les réglages" calls `navigation.navigate('FreePlay')`. In
  React Navigation 7 (`StackRouter.tsx`, case `NAVIGATE`) this pushes a new screen unless the route is the current
  one, so the solved game stays mounted underneath. The back buttons lead to it, and settings offer "reset".
- Consumers: `getEarnedTickets` (`src/game/wallet.ts:49`) -> shop balance (`ShopScreen.tsx:219`), `buyCosmetic`
  (`ProgressProvider.tsx:409`), leaderboard totals (`src/leaderboard/stats.ts:25` -> `LeaderboardSync.tsx:52`).
- Safeguards looked for: "Encore un" uses `replace`, which drops the old board (this path is safe); a replay with no
  other board in between is not counted (control step). Nothing recounts or corrects `freeSolves` later.
- By reading only, not run: "reset" also saves board A as `freeDraft`, so A could be resumed and paid again after an
  app restart. A fix held only in memory would miss that.

## Developer knowledge
- `ProgressProvider.tsx:81`: "Counts a solved free play board once, whatever the number of replays."
- `GameScreen.tsx:174-175`: "a free board solved again after a restart counts once."
- `wallet.ts:29-33`: "replaying a level never pays twice".
- Player text, `locale.ts:270` / `:700`: "Trip already completed: it only counts once."
- `tests/freePlayProgress.test.tsx`, "counts each solved board once": tests only an immediate replay.
- Introduced in 4069137 (free play); no TODO or accepted trade-off found.

## Known status
Read-only search of bruno-cadorette/traintrack through the REST API on 2026-12-25: 6 items in the tracker, all merged
PRs (#1-#6), no issues, no comments. None mentions this. `completeFree` has the same check on the unmerged branches
ccr-85c2254f-lb8htw, ccr-8692a5ff-985u77 and claude/csv-import-error-handling-r5lk7w. Novelty: NEW.

## Reproduction
Level 0, see `jest.log` and `browser.log`. Same order as the counterexample: OpenFree(1), solving Move, OpenMenu,
OpenFree(2), solving Move, Back, Back, Restart, solving Move. The test has one more settings screen, because board
2's result card covers its back button.
