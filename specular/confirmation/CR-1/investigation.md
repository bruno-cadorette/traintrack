# CR-1 investigation: writes from a board that is already won

Source: ed7b97c (new), compared with e2d8cde (old). Evidence only; the verdict is in the report.

## Code audit

- `src/game/useGame.ts:407-412`: `dispatch` saves a draft only while `completionRequestedRef` is false. A win sets it (`:308`), a reset clears it (`:392`), a new session clears it (`:246`).
- `src/game/useGame.ts:258-273`: leaving saves nothing after a win, nor for an untouched free or already won board.
- `src/state/ProgressProvider.tsx:475-493`: `completeFree` skips the count when `isFreeBoardSolved` is true. Otherwise it counts, sets `freeLastSolvedId`, and appends only the new board to `freeSolvedIds`, cut to the last 50 (`FREE_SOLVED_MEMORY`, `:146`).
- `src/content/freePlay.ts:168-174`: a board is solved if it is `freeLastSolvedId` or in `freeSolvedIds`.
- `src/storage/progressStorage.ts:585-587`: a save from the old version has no `freeSolvedIds`; it is read as `[]`. `freeLastSolvedId` is kept, but nothing copies it into the list.

Gap: after the update the last board solved is known only through `freeLastSolvedId`. The next counted board overwrites that field and the older board is forgotten.

## Reachability

There is one free draft slot. A saved move on another board replaces it, so the old board can only be resumed if the boards in between never saved a draft: each must be drawn in a single stroke, with no mark before it (`useGame.ts:407-408` records the win without saving). Two free games cannot be open at once in one app: "change settings" now uses `popTo('FreePlay')` (`GameScreen.tsx:435`), and no other screen above a game leads to free play.

An old save holds the draft of a solved board after Undo then Redo on it (MC-5 of the previous run), or after a reset.

Safeguards found: the draft guard and the list itself. Neither covers this order.

## Developer knowledge

- `ProgressProvider.tsx:145`: "Free boards remembered as solved, so that finding one again does not count twice."
- `progressStorage.ts:86-88`: "Last free board solved, so solving it again after a restart counts once." / "The latest free boards solved, oldest first, for the same reason." The list is meant to be limited; the comments do not mention old saves.
- `GameScreen.tsx:181`: "a free board solved again after a restart counts once."
- Text shown to players: "Trip already completed: it only counts once."
- `tests/storage/saveCode.test.ts:65` checks that a save without the new fields is read. No test solves a board after reading one.
- The project owner requires the new version to read the old version's saves and codes.

## Known status

Upstream tracker read on 2026-12-28 without signing in: PRs #1 to #8, no issues, nothing on this gap. MC-6 of the previous run (published in PR #7) reports the old `completeFree`, which remembered one board only. This is a gap in the list that PR #8 added to fix it, so it is related but not the same report.

## Not pursued

The effect at `useGame.ts:454-463` and the reset it could race with are the same in e2d8cde, so they are outside this update.
