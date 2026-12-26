# MC-5 investigation (evidence only)

App commit `cef8782` (upstream `main` `e2d8cde` plus the localhost leaderboard change).

## Code audit

- `src/game/useGame.ts:281-285`: every action that changes the grid either calls `recordCompletion()` (solved) or `saveDraft()` (not solved). `saveDraft` does not look at `completionRequestedRef`.
- `src/game/useGame.ts:183-187`: `recordCompletion` returns at once while `completionRequestedRef` is true. Only `complete*` in `ProgressProvider.tsx` removes a draft on a win, so the second solve removes nothing.
- `completionRequestedRef` is set back to false only by a new session (`:149`) and by Restart (`:264`), not by Undo or an edit.
- `src/game/reducer.ts:375-398`: Undo and Redo work on a won board, because a win leaves `past` as it is.
- `src/screens/GameScreen.tsx:563-579`: `GameToolbox` has no "won" condition; Undo is disabled only when there is nothing to undo.

Call chain: `ActionButton` press (`GameControls.tsx:279-290`) -> `send` (`GameScreen.tsx:255`) -> `dispatch` -> `saveDraft` -> `ProgressProvider.save*Draft` -> `commit` -> `AsyncStorage.setItem`.

Reachability: ordinary taps. The toolbox is free while the train runs (1.8 to 6 s, `TrainRun.tsx`) and again once the result dialog is closed with Android's back button (`GameDialogs.tsx`, `onRequestClose`).

Readers of the draft: `useGame.ts:113-138` (every reopened board), `FreePlayScreen.tsx:147,185-203` and `HomeScreen.tsx:141,312-328` (the "Resume" ticket).

Safeguards seen, for Phase 2 to test:
- The next win on the same board removes the draft. The player must first be given the wrong board.
- `prepareDailySession` (`ProgressProvider.tsx:213-225`) removes a daily draft only when another daily is opened.
- Daily, archive, weekly, free and hell have one slot each: a later board of that mode overwrites it. Campaign drafts are kept per level.
- Home, map and archive status look at the recorded win first, so they still say "completed".
- Home opens hell at `hellCleared + 1`, so a stale draft of a cleared hell level is not offered.
- Best times and stars keep the better value, so records are not made worse.

Trigger: win a board, press Undo, press Redo, leave, open the board again. The counterexample gets there by changing the won board and pressing Undo (States 8, 12, 16).

## Developer knowledge

- `ARCHITECTURE.md:222`: "Enregistrer la reussite et retirer le brouillon correspondant dans la meme mise a jour du document local." A win is meant to remove the draft.
- `git blame`: the `recordCompletion` guard and the `saveDraft` branch come from `0f31d61` (2026-09-26). The message does not mention play after a win.
- No comment, TODO or test covers a move, Undo or Redo after a win. `tests/game/useGame.test.tsx` stops at the first completion.

## Known status

Searched on GitHub, read-only: all issues and pull requests in any state (#1 to #6, all merged pull requests), issue and review comments (none), commits on `main`, commits ahead of `main` on the other branches, and local history (`git log --all --grep`, `-S completionRequestedRef`, `-S recordCompletion`). Nothing reports or fixes this. NEW.
