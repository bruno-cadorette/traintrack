# CR-2: Sessions that share a draft slot

- **Status**: MASKED
- **Source**: Code Review (the model-checking runs reported no violation)
- **Novelty**: NEW. The repository has no issues, and none of the 8 pull request titles describes this. The prior record MC-1 has the same symptom, but its cause, `navigate()` stacking menus over a game, is gone in this update.
- **Severity**: Low
- **Location**: `src/screens/GameScreen.tsx:240`, `src/screens/GameScreen.tsx:387-453`

## Description
In normal use, a solved game can stay mounted underneath another game of the same draft slot. `GameScreen` calls `navigation.replace` and `popTo` without a `target`, so the router acts on the top screen, not on the game making the call. If another screen covers a solved game, that screen gets replaced and the game stays.

No draft is lost through moves or undo, because `useGame` does not save a board that is already won (`src/game/useGame.ts:409`). I found no guard that wrongly refuses a draft, apart from the known D-44.

## Trigger scenario
1. Win the daily puzzle, then open Help and the tutorial while the train is still running.
2. The train arrives under the tutorial, giving the stack `Home > Game (won) > DailySummary`.
3. Press "Rejouer" (Replay). The stack is now `Home > Game (won) > Game`, with both games in the daily slot.
4. Play, then go back. The old solved board appears instead of the menu.

Free play gets there through "Encore un" (One more) in the result dialog.

## Developer intent
The leftover game is not intended. The comment in `GameScreen.tsx` says going back closes the game, because otherwise "it would come back later with an old board and save it over a newer one". The mask is deliberate: "Moves on a board already won, such as an undo, are not a game under way" (`useGame.ts:410`).

## Reproduction result
Reached at Level 1: the real app and its own buttons, with only the timing chosen. The mask-off run is a control, not the trigger.

Command: `CR2_RUNS=100 repro/test_bugCR-2_run.sh <checkout> <e2d8cde copy> <mask-off copy>` (28 s, exit 0)

```
NORMAL USE: 11901 states up to 7 screens, 10745 hold several games, 26 kinds of shared slot, 0 over a game not won
K stack once the train arrived ["Home","Game(daily 2026-11-06)","DailySummary"]
K on ["Home"] | won board shown true | replay kept 2
L stack ["Home","FreePlay","Game(free …mdy4lj)","Game(free …seltmz)"]
L on ["Home","FreePlay"] | won board shown true | trip kept true 2

=== mask-off (useGame.ts:409 check removed)
K on ["Home"] | won board shown true | replay kept 1
L on ["Home","FreePlay"] | won board shown true | trip kept false 1
```

- **The mask is what protects the draft:** without it, one undo on the old board overwrites the newer game.
- **Guards:** 100 random players per mode gave 0 mismatches in archive, weekly, Inferno and free play. With the untouched-board guard removed, the same test reported lost drafts.
- **Double touch:** two quick taps can also stack two sessions of a daily, or two archive days. In the cases I ran, the newest board was kept.
- **Limits:** this ran in Jest with the navigator's current-architecture flag set, not on a phone. That the result dialog shows over the tutorial on a device is inferred from the library code.

### Separate observation, not counted in the verdict
In free play, "reset level" on a blank new board, or on the leftover solved board, replaces the trip under way with a blank board. That trip cannot be recovered.

`saveFreeDraft` (`src/state/ProgressProvider.tsx:469`) lacks the guard that archive, weekly and Inferno have. The previous version, e2d8cde, does exactly the same and the player confirms the reset, so I did not treat it as a defect of this update.

## Recommendation
- **Leftover game:** pass `source: route.key` and `target: navigation.getState().key` with `replace` and `popTo`. `repro/test_bugCR-2_fix.patch` does this, and the solved game then closed in both cases. Three existing `GameScreen` tests fail with it because their mocked navigation has no `getState`, so those mocks need extending.
- **Free play:** consider giving `saveFreeDraft` the same untouched-board guard.

## Checklist
1. **Level 0 or 1 alone?** Yes for the shared slot. No draft loss was triggered with the shipped code, except through the confirmed free-play reset above.
2. **Injected state?** None.
3. **Who sees a wrong outcome?** With the mask in place, the player only lands on the old solved board after going back. The overwritten draft appears only in the mask-off control.
4. **Permanent or masked?** Masked by `useGame.ts:409`, shown with the check on and off.

The evidence is in `investigation.md`, and `issue.json` passes validation.
