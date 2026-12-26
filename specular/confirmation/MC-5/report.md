# MC-5: Undo and Redo on a won board bring its draft back

- **Source**: MC (`spec/output/MC_hunt_s1_won_board_bfs.out`, invariant `NoDraftForSolvedBoard`, violated at State 16)
- **Novelty**: NEW. I searched all issues and pull requests (#1 to #6, including recently merged ones), comments, commits on `main`, commits ahead of it on other branches, and local history. None reports or fixes this.
- **Severity**: Medium
- **Location**: src/game/useGame.ts:281 (with `useGame.ts:184` and `src/screens/GameScreen.tsx:563`)

## Description

After a win, `dispatch` still saves a draft for every unsolved grid, and the toolbox stays active on the won board. Undo therefore saves the board as a draft again.

Redo solves the board, but `recordCompletion` returns early because `completionRequestedRef` is still true. Nothing removes the draft, so the finished board opens again one stroke from solved.

**Two limits on the finding text:**
- **Hell mode:** the stale draft is stored there too, but the player never sees it. The menu opens the next level instead, so the visible effect covers five of the six modes.
- **Double payment:** the next free-play board must be solved in a single stroke. Any earlier move on it overwrites the old draft.

## Trigger scenario

1. Open a board and solve it. The win is recorded and the draft is removed, as designed.
2. While the train runs, or after closing the result dialog with Android's back button, press Undo, then Redo. The board shows as solved, but the draft is back in storage.
3. Leave, or close and restart the app, then open the board again. It is almost solved.

The counterexample's own order (win, change the board, Undo) gives the same result.

## Developer intent

- `ARCHITECTURE.md:222` says to record the win and remove the matching draft in the same update, so a won board is not meant to keep a draft.
- Both code branches come from commit `0f31d61`, whose message does not mention play after a win.
- No comment, TODO or existing test covers a move, Undo or Redo after a win.

## Reproduction result

**PASS at Level 0**, 18 of 18 tests in each of three runs. The test drives the real, unmodified `<App />` through its buttons and board strokes, with only native modules mocked. No draft is ever placed in the save by hand.

- Test: `repro/test_bugMC-5_undo_redo_won_board.test.tsx`
- Command: `bash repro/test_bugMC-5_run.sh`
- Full output: `repro/test_bugMC-5.log`

Selected output lines; "control" is the same flow without Undo and Redo:

```
[control campaign] won=true stored draft: none
[control campaign] opened again: 0/5 rails laid
[control weekly] opened again: 0/19 rails laid
[control free] free play offers no trip to resume
[bug campaign] won=true, board on screen solved, stored draft: 4/5 rails laid
[bug campaign] opened again: 4/5 rails laid
[bug daily] opened again: 10/11 rails laid
[bug archive] opened again: 7/8 rails laid
[bug weekly] opened again: 18/19 rails laid
[bug free] opened again: 11/12 rails laid
[bug hell] the menu opens hell-2: the stale hell-1 draft is stored but not offered
[counterexample] board solved=true, stored draft: 18/19 rails laid
[control replay] first time 40020 ms; replay opens with 0/11 rails laid; replay time 10020 ms
[bug replay] first time 40020 ms; replay opens with 10/11 rails laid; replay time 7259050 ms
[control free] board A offered again: false; trips 2 -> 2; tickets 10 -> 10
[bug free] board A offered again: true; trips 2 -> 3; tickets 10 -> 15
Tests:       18 passed, 18 total
```

The `[bug …] opened again` lines show the bug; the expected result is the matching control line. Two consequences go beyond the leftover board:
- **Daily replay:** a replay two hours later reports about 2 h instead of 10 s, because the draft keeps the old start time.
- **Free play:** the same board is counted twice and pays 5 extra tickets.

My first version of the counterexample test failed because its simulated tap had no finger-down event. I corrected the test; the app had not blocked the action.

### Checklist

1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **State injection or source patch?** None used. The starting save is an ordinary returning player with nothing played yet.
3. **Which real consumer sees the wrong outcome?**
   - `src/game/useGame.ts:113-138` loads the stale draft into the reopened board.
   - `src/screens/FreePlayScreen.tsx:185` offers the finished trip as "Resume".
   - `src/screens/DailySummaryScreen.tsx` shows the wrong replay time.
4. **Is the bad state permanent or masked?** It is not masked: it is on disk and survives an app restart. It goes away only when the player wins that board again, or when another board of the same mode takes the slot (campaign drafts are kept per level). Best times and stars are not made worse, because the better value is kept.

## Recommendation

Do not save a draft once the board is won, until Restart or a new session:

```ts
if (analysis.isSolved) {
  recordCompletion();
} else if (!completionRequestedRef.current) {
  saveDraft(next.grid);
}
```

I tried this in a scratch copy. All ten BUG tests stopped reproducing the problem, the eight controls still passed, and so did the project's own 283 tests. Disabling the toolbox on a won board would also work, but it takes away Undo there.

Drafts already left in players' saves would remain. A clean-up at load must not simply delete every draft of a won board, because a replay in progress also has one.

`investigation.md` and `issue.json` (validated) are in the finding's work directory.

---
