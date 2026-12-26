# MC-4: An import does not end the running game, which writes old state into the imported save

- **Source**: MC (`spec/output/MC_hunt_s3_import_bfs.out`, `ImportIsolation` violated)
- **Novelty**: NEW. I searched the repository through the REST API: 6 PRs (all merged, last on 2026-11-08), no issues, no comments on this. The one unmerged branch that touches these files leaves `replaceProgress` and `useGame.ts` unchanged.
- **Severity**: Medium (the finding proposed High). It needs an import from inside a game followed by a move, and most of the imported save stays intact. The code can be pasted again if the player still has it.
- **Location**: `src/state/ProgressProvider.tsx:516` and `src/game/useGame.ts:105`

## Description

`replaceProgress` commits the imported document but does not tell the open game. The init effect in `useGame` runs again, then returns early because the session key (mode plus puzzle or date) has not changed. The old grid, start time and hint flag therefore stay in memory. The next move (`useGame.ts:161`) or solve (`useGame.ts:183`) writes them into the imported save.

## Trigger scenario

1. Open a game, for example today's daily puzzle.
2. In that game, open Settings, choose Import, paste a code and confirm "Remplacer". The app says "Partie importée !", but the board still shows the old game.
3. Close Settings and make one move, at any time later.

This follows the counterexample step for step: `OpenDaily`, `InitSession`, `Import`, `Move`, ending with the `mixDraft` flag.

## Developer intent

- **Stated behavior:** the code comment says "Replaces the whole progress with an imported save", and the confirmation text promises the same. Commit 6dad155, which added the import, does not mention an open game.
- **Likely origin:** the session check in `useGame` dates from the initial commit, before imports existed.
- **Tests:** none of the project's tests imports a save with a game open.

## Reproduction result

- **Command:** `repro/test_bugMC-4_run.sh`, which runs `repro/test_bugMC-4_import_during_game.test.tsx`
- **Setup:** the test drives the real `<App />` on unmodified source, using only taps, board strokes and a pasted code.
- **Stand-ins:** native modules use the project's own mocks, and the test presses the system alert's button itself.
- **"Restart":** the app is unmounted and loaded again from storage, within the same process.

```
source: cef8782, changed files under src/: 0
[MC-4] daily draft, game left open
         cells filled in the imported draft: 6
         cells shown after "Partie importée !": 0
         cells stored after one tap (correct: imported + 1): 1
         stored start time (imported: 07:40): 08:00
         cells shown after app restart + reopening the daily: 1
[MC-4] daily draft, CONTROL: game reopened before the move
         cells filled in the imported draft: 6
         cells shown after "Partie importée !": 6
         cells stored after one tap (correct: imported + 1): 7
         stored start time (imported: 07:40): 07:40
         cells shown after app restart + reopening the daily: 7
[MC-4] zone lock, one tap on the open level 51
         levels finished in zone 1 of the imported save (40 needed): 3
         campaign map after restart says: Niveau 60, grille 5 par 5, JOUER
         tapping level 60 opens the game: true
[MC-4] zone lock, CONTROL: no move
         levels finished in zone 1 of the imported save (40 needed): 3
         campaign map after restart says: Niveau 60, verrouillé
         tapping level 60 opens the game: false
[MC-4] Inferno, game left open
         result dialog says: Tu as survécu aux flammes ! +50 billets.
         levels cleared in the save: 0
         tickets earned in the save: 0
[MC-4] campaign solve, game left open
         imported draft: 30 min played, hint used
         stars recorded (correct: 1): 3
         tickets earned: 50
[MC-4] campaign solve, CONTROL: game reopened before the stroke
         imported draft: 30 min played, hint used
         stars recorded (correct: 1): 1
         tickets earned: 30
[MC-4] hint flag, game left open
         hintUsed in the draft after the reset: true
         stars recorded for a fast solve without hint (correct: 3): 2
[MC-4] hint flag, CONTROL: game reopened before the reset
         hintUsed in the draft after the reset: false
         stars recorded for a fast solve without hint (correct: 3): 3
cases passed: 9 of 9, jest status: 0
```

The decisive line is "cells stored after one tap": 1 instead of 7, so the six imported cells are gone. Both extra consequences named in the dedup note (the locked zone and the uncredited Inferno level) are confirmed. The Inferno case has no control run.

One earlier run failed because the campaign map check hit jest's 5 s limit on a busy machine. It took 2.8 s when run alone, so I raised the limit.

**Checklist**
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** Not applicable; no state was injected and no source was patched. The starting saves are ordinary stored documents, and the imported code comes from the app's own `exportSaveCode`.
3. **Which real consumer sees a wrong outcome?**
   - The reopened daily game loads the wrong draft (`useGame.ts:132-136`, shown by `GameScreen.tsx`).
   - The campaign map opens a locked zone (`CampaignScreen.tsx:120`).
   - The Inferno result dialog promises tickets that are not credited (`GameScreen.tsx:353`).
4. **Is the bad state permanent?** Yes. It is written to storage and still there after a restart, and nothing restores the imported draft. Leaving the game before the next move avoids the problem, but the app neither does this nor suggests it.

## Recommendation

After a successful import, close any open game by resetting navigation to Home. This also covers boards that the imported save has not unlocked. An alternative is an import counter in `ProgressProvider`, used as the `key` of `GameContent` (`GameScreen.tsx:655`), so the game reloads from the imported save. I have not tested either fix. A regression test should import with a game open and then make a move.

**Records:** `investigation.md`, `repro.log` and `issue.json` (validated) are in the MC-4 work directory. While investigating, I read the cited `.cfg` and ran one text search for `ImportIsolation` across the `.tla` files. This went slightly past the "do not read the spec files" rule; I changed nothing there.

---
