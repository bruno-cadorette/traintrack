# MC-1: A game screen left in the stack overwrites the newer draft of its mode

- **Source**: MC (`spec/output/MC_hunt_s2_shared_slot_bfs.out`, `SlotKeepsNewestGame` violated at state 17)
- **Novelty**: NEW. I searched the GitHub repo read-only: no open issues, and none of the 6 merged PRs or 7 other branches reports or fixes this. `main` is still at `e2d8cde`.
- **Severity**: Medium (my assessment; the finding says High). Unfinished games are lost, but completions, stars and tickets are not touched.
- **Location**: `src/game/useGame.ts:161` (`saveDraft`), reached through `src/screens/GameScreen.tsx:432`, `src/screens/GameScreen.tsx:606` and `src/screens/TutorialScreen.tsx:178`
- **Reproduction tests**: `repro/test_bugMC-1_old_game_screen.test.tsx` (run with `repro/test_bugMC-1_run.sh`) and `repro/test_bugMC-1_browser.mjs`

## Description
`navigate()` in the installed React Navigation (routers 7.6.4) pushes a new screen unless the target is already on top. "Back to menu", "Back to the archive", "Change settings" and the end of a replayed tutorial therefore leave the old game mounted underneath.

A game session loads its draft only once (`useGame.ts:104-107`). After every move, `saveDraft` writes its own grid into the mode's single draft slot without checking what is there (`ProgressProvider.tsx:260`, `:287`, `:318`, `:345`). When the player backs into the old screen, one move replaces the newer draft.

## Trigger scenario
**On-screen buttons only (archive):**
1. Open the archive, solve Nov 3, and tap "Back to the archive".
2. Open Nov 2 and play part of it.
3. Tap the back arrow, then the archive's "Back to menu" arrow. The solved Nov 3 board appears instead of the menu.
4. Tap Undo. The Nov 2 draft is gone.

**Counterexample path (weekly):**
1. Open the weekly board and leave it untouched.
2. Tap Help, replay the tutorial, and tap "Back to menu".
3. Open the weekly board again and play.
4. Go back three times and tap one cell.

Free play and Inferno lose the draft the same way.

## Developer intent
- `ARCHITECTURE.md:120` says the next level replaces the game in navigation "afin de ne pas empiler les ecrans de jeu" (so game screens don't stack up). The other exits miss this.
- `ARCHITECTURE.md:208` and `ProgressProvider.tsx:79` describe one draft that is replaced by the next one started. Here the older game replaces the newer one.
- `navigation.tsx:58` mentions only "home, campaign map" as screens left underneath.
- No existing test covers stacked game screens.

## Reproduction result
**Level 0.** The real `<App />` starts from empty storage and is driven by button presses, finger strokes and Android Back. `src/` is unpatched and no state is injected. The first run reproduced it, and a second run gave the same results.

Command: `repro/test_bugMC-1_run.sh`. The tests assert the correct behaviour, so a failure means the bug is present.

```
checkout cef8782, changes in src/: 0
    open the weekly board, leave it untouched          Home > Game(2026-W45)
    Help > Replay the tutorial, finish it, Back to menu  Home > Game(2026-W45) > Tutorial > Home
    weekly board again, draw 70 % of the route           Home > Game(2026-W45) > Tutorial > Home > Game(2026-W45)
      stored weekly draft: weekly-2026-W45, 14 player cells
    Back, Back, Back                                     Home > Game(2026-W45)
      the old screen shows 0 player cells
    one tap on a cell
      stored weekly draft: weekly-2026-W45, 1 player cells
    app restarted, weekly board opened: 1 player cells on screen (were 14)

    back arrow, then the archive's "Back to menu" arrow  Home > DailyArchive > Game(2026-11-03)
    Undo on the screen that came up
      stored archive draft: daily-2026-11-03, 0 player cells
      (draft day 2026-11-03; that day is already completed: true)
    app restarted, Nov 2 opened: 0 player cells on screen (were 8)

    no move; app restarted, Nov 2 opened: 8 player cells on screen (were 8)      <- control

    new trip, draw 70 %; stored free draft: free-6x6-t-qvu7vb, 12 player cells
    Undo; stored free draft: free-6x6-t-du89s0, 0 player cells
    the save still mentions free-6x6-t-qvu7vb: false

    level 2, draw 70 %; stored Inferno draft: hell-2, 35 player cells
    Undo; stored Inferno draft: hell-1, 0 player cells
Tests:       4 failed, 1 passed, 5 total
```

**Real Chrome on the exported web build** (`node repro/test_bugMC-1_browser.mjs <dist> undo|control`):

```
--- undo
back arrow, then the archive's "Retour au menu" arrow; on screen: the solved 2026-12-24 board
"Annuler" (undo); stored archive draft: daily-2026-12-24, 36 filled cells
page reloaded, 2026-12-23 opened: 12 of 25 cells differ from the board that was left
LOST: the newer draft is gone
--- control
no move; stored archive draft: daily-2026-12-23, 14 filled cells
page reloaded, 2026-12-23 opened: 0 of 25 cells differ from the board that was left
kept
```

**Match with the counterexample:** the weekly test plays the same steps (open, menu, open, move, back, move) through the same `saveDraft` code. The same property breaks: an older grid replaces a newer one. The archive test also shows the related effect, where the draft of an already completed day comes back.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was state injected or source patched?** No, so this does not apply.
3. **Which real consumer sees the wrong outcome?** `useGame`'s session initialisation (`src/game/useGame.ts:104-147`) loads the overwritten slot through `getWeeklyDraft` or `getArchiveDraft`. The player then sees the older or blank board on the game screen. For free play, `FreePlayScreen.tsx:193` offers to resume the wrong trip.
4. **Is it permanent?** Yes. The loss is in storage and survives an app restart and a page reload. Nothing restores the newer grid, and no alert is shown in the weekly and archive tests, where I checked. In free play the lost board's id is gone too, so that board cannot be reopened.

## Recommendation
Both parts are untested suggestions:
1. **Stop stacking games.** Use `popToTop()` for Home and `popTo('DailyArchive' | 'FreePlay' | 'Campaign')` in `GameScreen.tsx:417-436`. Fix the tutorial exits at `TutorialScreen.tsx:174` and `:178` too, since the first also leaves the game underneath.
2. **Protect the slot.** When a game screen regains focus, reload its session if the stored draft has changed since that session last wrote it. This also covers any future route that leaves a game mounted.

Evidence is in `confirmation/MC-1/`: `investigation.md`, `repro-jest.log`, `repro-browser.log`, `shots/` and `issue.json` (passes `specular findings validate`).

---
