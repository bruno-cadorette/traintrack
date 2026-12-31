# CR-D-52 investigation (source ed7b97c; evidence only)

## Code audit
- `src/state/ProgressProvider.tsx:314-329`: the `storage` listener reads the document another tab wrote and
  calls `rebase(document)`. `update` does the same before each change (`:332-340`). Neither tells open games
  that the document was replaced.
- `src/state/ProgressProvider.tsx:650-651`: `replaceProgress` empties `unsavedRef` and raises `importCount`.
  Both are React state/refs of the tab that imports; nothing about the import is stored in the document.
- `src/game/useGame.ts:110`: `sessionKey` holds `importCount`. In the other tab it does not change, so the init
  effect takes the `initializedSessionRef.current === sessionKey` branch (`:216`).
- `src/game/useGame.ts:217-230`: only a return to the screen (`returnCount`) triggers a check. Without a draft
  in the new document, `playedElsewhere = alreadyWon && !wonRef.current`, false for a board the import never saw.
- `src/game/useGame.ts:349-411`: the next move is applied to the old `stateRef.current`, and `saveDraft` or
  `recordCompletion` writes it, with the old time and hint flag, onto the imported document.

## Reachability
Web build, public buttons only. Tab A: open level, play. Tab B: Configuration > Importer > Remplacer. Tab A: play on.
- Tabs of one window: A is hidden during the import (react-native-web AppState follows `visibilitychange`), so
  the return check runs. It reloads the board only if the import has a different draft of it, or has it won.
- Two windows side by side: A is never hidden, `returnCount` never moves, no check at all: an imported draft of
  the same board is overwritten too. (Wider than the finding's text.)
- Condition: two tabs, outside the guidance's one-instance assumption.

## Safeguards
- Return check (above): works for a hidden tab when the import has a draft of the board. Proved in the run.
- `importCount`: works in the importing tab only. Proved in the run (same-tab control).
- Leaving the game before playing on: reopening reads the imported save. Not automatic.
- Nothing repairs the save afterwards: the stored document is the only copy.

## Developer knowledge
- `ProgressProvider.tsx:47`: "Goes up with each imported save, so open games start again from it."
- `useGame.ts:109`: "An imported save starts the open game again, from what that save holds."
- `useGame.ts:222-223`: "This session must not write its older grid over it."
- `tests/game/gameSession.test.tsx:209`: "starts again from the imported save, and writes nothing old into it" (one tab).
- `tests/state/ProgressProvider.test.tsx:281-320`: 'two tabs of the web version' covers a change merged with the
  other tab's win; no import, no open game. `ARCHITECTURE.md` says nothing on several tabs.
- blame: listener, `importCount` and return check all come from 352be9e "Fix the bugs found by the Specular run".

## Known status
Searched 2026-12-28 (GitHub API, read only): all 8 issues/PRs of bruno-cadorette/traintrack (all closed PRs, latest
#8 merged 2026-12-27) and the last 15 commits; `specular findings lookup`. No report of this mechanism.
Related, not the same: MC-4 (import in the same tab, fixed: see the control) and CR-D-20 (no listener at all, the
whole document of the other tab lost). This is what remains between those two fixes. Novelty: NEW.
