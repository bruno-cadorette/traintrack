# CR-D-52: On the web, a game left open in one tab writes its old grid into a save imported in another tab

- **Source**: Code Review
- **Novelty**: NEW. I searched all 8 issues and PRs of `bruno-cadorette/traintrack` (all closed PRs, #8 merged on 2026-12-27), the last 15 commits and the persistent findings. Nothing reports this mechanism. Two earlier findings are related but different: MC-4 (import in the same tab, now fixed) and CR-D-20 (no storage listener at all).
- **Status**: REPRODUCED (Level 0)
- **Severity**: Medium
- **Location**: `src/state/ProgressProvider.tsx:318-326`, `src/state/ProgressProvider.tsx:651`, `src/game/useGame.ts:110`, `src/game/useGame.ts:217-230`
- **Condition**: two tabs or windows of the web build. This is outside the one-instance assumption, so it must be reported with that condition.

## Description

When another tab writes a save, the `storage` listener and `update` take over the new document. They do not tell open games that it was replaced.

`importCount`, which makes open games start again, goes up only in the tab that made the import. A game open in another tab therefore keeps its old grid, time and hint flag, and writes them into the imported save at the next move.

The finding's text understates one case. With two windows side by side, the game's tab is never hidden, so the return check never runs. An imported draft of the same board is then overwritten too.

## Trigger scenario

1. In tab A, open level 1 and play a few moves.
2. In tab B, open Configuration, choose Importer, paste a save code and confirm with Remplacer.
3. Go back to tab A. The old board is still shown, with no notice.
4. Make a move. The old grid is stored in the imported save. Finishing the level credits the win there.

## Developer intent

- **Stated intent:** the code says the opposite of what happens.
  - `ProgressProvider.tsx:47`: "Goes up with each imported save, so open games start again from it."
  - `useGame.ts:109`: "An imported save starts the open game again, from what that save holds."
- **Tests:** `tests/game/gameSession.test.tsx:209` is named "starts again from the imported save, and writes nothing old into it", but it covers one tab only. The two-tab test (`tests/state/ProgressProvider.test.tsx:281`) has no import and no open game.
- **Origin:** the listener, `importCount` and the return check all come from 352be9e, "Fix the bugs found by the Specular run". This is a gap left between those fixes, not a new regression: the old version also writes the old grid in these scenarios.

## Reproduction result

**PASS: the bug was triggered at Level 0.** The test runs the real web build in Chrome, using only the app's own buttons. Save codes come from the app's own export in a separate browser profile. Nothing was injected and no source logic was changed.

- **Test**: `repro/test_bugCR-D-52_two_tabs_import.mjs`
- **Command**: `repro/test_bugCR-D-52_run.sh` (34 s, exit 0)
- **Log**: `repro/test_bugCR-D-52.log`

The bug checks passed in all three runs. The second run exited 1 only because my script could not delete Chrome's temporary profile. I fixed that before the final run.

Output for the update (ed7b97c), final run:

```
OBSERVED new same-tab-import: {"before":{"completed":[],"stars":{},"draft":{"filledCells":7,"elapsedMs":2169,"hintUsed":true}},"afterMove":{"completed":[],"stars":{},"draft":{"filledCells":3,"elapsedMs":1657,"hintUsed":true}}}
OBSERVED new tabs-draft: {"tabAWhileImporting":"hidden","tabAAfter":"visible","imported":{"completed":[],"stars":{},"draft":{"filledCells":8,"elapsedMs":3490,"hintUsed":true}},"beforeMove":{"completed":[],"stars":{},"draft":{"filledCells":8,"elapsedMs":3490,"hintUsed":true}},"afterMove":{"completed":[],"stars":{},"draft":{"filledCells":9,"elapsedMs":3970,"hintUsed":true}}}
OBSERVED new windows-draft: {"tabAWhileImporting":"visible","tabAAfter":"visible","imported":{"completed":[],"stars":{},"draft":{"filledCells":8,"elapsedMs":3490,"hintUsed":true}},"beforeMove":{"completed":[],"stars":{},"draft":{"filledCells":8,"elapsedMs":3490,"hintUsed":true}},"afterMove":{"completed":[],"stars":{},"draft":{"filledCells":4,"elapsedMs":11242,"hintUsed":true}}}
OBSERVED new tabs-no-draft: {"tabAWhileImporting":"hidden","tabAAfter":"visible","imported":{"completed":[],"stars":{},"draft":null},"beforeMove":{"completed":[],"stars":{},"draft":null},"afterMove":{"completed":[],"stars":{},"draft":{"filledCells":8,"elapsedMs":3795,"hintUsed":true}},"afterSolve":{"completed":["campaign-01"],"stars":{"campaign-01":2},"draft":null},"afterReopening":{"completed":["campaign-01"],"stars":{"campaign-01":2},"draft":null},"levelLabel":"Niveau 1, grille 3 par 3, VICTOIRE"}
ok   tab A was really hidden during the import, and is visible again
ok   the import in tab B was stored: nothing played, nothing won
ok   BUG: one move in tab A puts the old grid in the imported save
ok   BUG: the solve of the old game is credited to the imported save, for good
ok   BUG: two windows side by side: the imported draft is replaced by the old grid
ok   safeguard: with a draft in the import, a tab that was hidden loads it
ok   control: the same import in the playing tab starts the board again
```

| Scenario on the update | Expected after one move in tab A | Observed |
|---|---|---|
| Two tabs, import has no draft of the board | A new board with one move | The old grid plus one move (8 filled cells), then the win credited |
| Two windows side by side, import has a draft | The imported draft (8 filled cells) plus one move | The draft is replaced by the old grid (4 filled cells) |
| Two tabs, import has a draft | The imported draft plus one move | Correct (9 filled cells): the return check works |
| Same tab (control) | A new board with one move | Correct (3 filled cells): the MC-4 fix works |

**Checklist**

1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** None, so this does not apply.
3. **Which real consumer sees the wrong outcome?** `saveCampaignDraft` and `completeCampaign`, called from `useGame.ts:172` and `useGame.ts:318`, store the wrong state. After reopening, the campaign map (`src/screens/CampaignScreen.tsx:323`) shows "Niveau 1 … VICTOIRE" in a save where that level was never won.
4. **Is the bad state permanent?** Yes. The win is still there after both tabs are closed and the game is reopened. The return check prevents the problem only if the tab was hidden and the import has a different draft of that board or has already won it.

## Recommendation

Make the import visible to other tabs by storing an import marker in the progress document, for example a random id that `replaceProgress` sets. Build the `useGame` session key from that marker instead of the local `importCount`. A game open in any tab would then start again when the listener or `update` takes over an imported document.

`update` also needs care: a move made before the `storage` event arrives must be dropped, not applied, when the marker has changed. I have not tested this fix.
