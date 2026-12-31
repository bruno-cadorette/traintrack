# CR-1: After the update, the last free board solved can be counted and paid a second time

- **Status**: REPRODUCED
- **Source**: Code Review (the model checking runs found no violation)
- **Novelty**: NEW. The upstream tracker has PRs #1 to #8 (all closed), no issues, and nothing about this. It is related to MC-6 of the previous run, which reported that the old code remembered only one solved board. This finding is a gap in the list that PR #8 added to fix that.
- **Severity**: Low
- **Location**: src/state/ProgressProvider.tsx:489

## Description

The hypothesis about undo, redo, reset and replay does not hold: no order of them brought back a won board's draft or counted a board twice. The defect is in how the new list of solved boards starts.

Saves from the old version have no `freeSolvedIds`, only `freeLastSolvedId`. The new version reads the missing list as empty (`progressStorage.ts:587`), and `completeFree` adds only the board just solved. The next free board counted therefore overwrites the only trace of the previous one, which can then be counted and paid again.

**The 50-board limit has the same effect without an old save.** After 50 other boards, a solved board is forgotten. That limit is deliberate in the code, so I treat it as a known limit rather than a second defect.

## Trigger scenario

1. In the old version, solve a 6×6 free board A. Press Undo then Redo, or reset it, so that A's draft is stored.
2. Update the game.
3. Solve another free board in a single stroke, with no mark before it. Any saved move would replace A's draft.
4. Press "Resume the current trip" and finish A.

The impact is small: one extra trip and 5 tickets, once per old save. Any new 6×6 board pays the same.

## Developer intent

- **`ProgressProvider.tsx:145`**: "Free boards remembered as solved, so that finding one again does not count twice."
- **Text shown to players**: "Trip already completed: it only counts once."
- **Old saves**: the project owner requires the new version to read them. The comments do not mention this gap, and no test solves a board after loading an old save.

## Reproduction result

**Reproduced at Level 0.** The test runs the whole unmodified app through its buttons and board strokes. The old version (e2d8cde) wrote the saves itself by playing.

Command: `repro/test_bugCR-1_run.sh` (about 45 s). The BUG and LIMIT tests assert the promised behavior, so they fail while the defect is present.

```
[old save, control] A finished again, card "Trip already completed: it only counts once.": stored freeSolves={"6x6":1} ... tickets=5
[old save, undo] 1. opened in the new version: stored freeSolves={"6x6":1} last=free-6x6-t-fvbi85 remembered=no list draft=free-6x6-t-fvbi85 tickets=5
[old save, undo] 2. one 4×4 board solved in one stroke: stored freeSolves={"6x6":1,"4x4":1} last=free-4x4-t-o8ouq7 remembered=1 draft=free-6x6-t-fvbi85 tickets=5
[old save, undo] 3. A resumed and finished, card "Trip complete! +5 tickets.": stored freeSolves={"6x6":2,"4x4":1} last=free-6x6-t-fvbi85 remembered=2 draft=none tickets=10
[old save, undo] RESULT: 2 boards solved, 3 counted; shop balance after a restart: 10
[old save, reset] RESULT: 2 boards solved, 3 counted; shop balance after a restart: 10
✓ CONTROL old save: A finished again at once is not counted
✕ BUG old save (undo): A is counted once
✕ BUG old save (reset): A is counted once
    -   "tickets": 5,        +   "tickets": 10,
    -   "trips": 2,          +   "trips": 3,
```

The defect shows at step 3. The expected result is the control line: "it only counts once", with tickets staying at 5.

The same flow using only the new version:

```
[new save] RESULT: 2 boards solved, 2 counted       (1 board in between)
[new save] RESULT: 50 boards solved, 50 counted     (49 in between)
[new save] RESULT: 51 boards solved, 52 counted     (50 in between)
```

**Undo, redo, reset, leave and reopen:**
- I ran 300 random games in each of the six modes, with 81,000 checks of the stored save. None brought back a won board's draft, counted a board twice, lost a win, or worsened a best time or stars.
- These runs use the real `useGame`, provider and write queue on a small test board, not the full screens.
- With the new guard at `useGame.ts:409` removed, the same test fails in all six modes, so it does detect the old bug.

### Checklist

1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** None made by hand. The old save comes from the old version's own buttons: solve A, then Undo and Redo, or reset.
3. **Which real consumer sees a wrong result?** The result card (`src/screens/GameScreen.tsx:343-351`) announces "+5 tickets", and the shop balance (`src/screens/ShopScreen.tsx:219`) shows 10 instead of 5. I did not run a leaderboard submission.
4. **Is it permanent?** Yes. The extra trip and tickets are stored and remain after a restart. Nothing corrects them later.

## Recommendation

When a new board is counted, first add `freeLastSolvedId` to the list if it is missing. The patch is in `repro/test_bugCR-1_fix.patch`. In a scratch copy with it:
- both old-save tests pass;
- the random-order test still passes;
- all 346 project tests and the type check pass.

The patch does not change the 50-board limit. If that matters, never drop the board whose draft is still stored.

Evidence is in `investigation.md` and `issue.json` (validated) in the finding's work directory.
