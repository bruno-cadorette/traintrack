# CR-3 investigation (evidence only)

## Defect candidate
Importing a save from inside a game whose board is already won records that win in the imported save.

### Code (ed7b97c)
- `src/state/ProgressProvider.tsx:637-668` `replaceProgress`: `setImportCount(+1)`, then `update()` shows the imported document. Both land in one render.
- `src/game/useGame.ts:110`: `sessionKey` contains `importCount`, so it changes in that render.
- `src/game/useGame.ts:193-254` (session effect): sets `stateRef` and `setState(hydrated)`, the clock (0, or the draft's time), `hintUsedRef`, `initializedSessionRef = sessionKey`, `completionRequestedRef = false`. The new board is only drawn in the NEXT render.
- `src/game/useGame.ts:446-452`: `analysis` is computed from `state.grid`, still the OLD, solved grid in this render.
- `src/game/useGame.ts:454-463` (completion effect), same commit, after the session effect: `sessionKey` is one of its dependencies, so it runs. All three guards now pass (session initialized, completion not requested, old analysis solved), so it calls `recordCompletion()`.
- `src/game/useGame.ts:304-330`: `recordCompletion` uses `elapsedNow()` = the clock that was just reset, and the reset hint flag, and calls `completeCampaign / completeArchive / completeWeekly / completeFree / completeHell` on the imported document. Those also delete the imported draft of that board. It leaves `completionRequestedRef = true`, so later moves of the restarted game are not saved (`:409`).

### Call chain and reachability
GameScreen header "Configuration" (`GameScreen.tsx:523`) -> `SettingsDialog` (`:626`) -> `SaveTransfer.applyImport` (`SaveTransfer.tsx:65`) -> `replaceProgress`. All buttons are available on a won board, once the result dialog is dismissed (Android back, or Escape on the web; `ResultDialog.onClose` leaves the board open), and while the train still runs.

### Safeguards looked for
- Leaving the game before the import: no open game, no defect (controls).
- Board not won: `analysis.isSolved` is false, no defect (control).
- Daily mode: after the train arrives the screen is replaced by the summary, so only the train run is exposed. Not tested.
- Nothing later removes the false win; `submitScore` (`leaderboard/api.ts`) keeps the higher of the stored and sent totals.

## Developer knowledge
- `useGame.ts:109`: "An imported save starts the open game again, from what that save holds."
- `ProgressProvider.tsx`: "Goes up with each imported save, so open games start again from it."
- `tests/game/gameSession.test.tsx:209` "starts again from the imported save, and writes nothing old into it": imports from a board with ONE rail, never from a won one.
- `importCount` was added in 352be9e "Fix the bugs found by the Specular run" (fix for the previous run's MC-4).

## Known status
- REST: `issues?state=all` and `pulls?state=all` of bruno-cadorette/traintrack: 8 PRs, no other issues, none about this; comments of #7 and #8 checked.
- Previous published results (94f65fa:specular/): MC-4 is the opposite mechanism (the game did NOT restart). Its report recommends this import counter and says it was not tested. No report covers a won board.
- `specular findings lookup` (recordCompletion, importCount, import won board): CR-D-40 and MC-5, both other mechanisms.
- In e2d8cde the session key had no import counter: the same steps leave the imported save intact (test_bugCR-3_old_version.log).

## Other parts of the mechanism checked
- Restart from a board not won, leaving it, then an app restart: imported save intact.
- A name typed AFTER pasting the code and never blurred: `SettingsDialog` unmounts when `isReady` turns false for one render, and its cleanup (`saveName`) writes the typed name over the imported one. From Home the import wins. In Chromium the click on the next button blurs the field first, and the imported name is kept. Whether a phone can skip that blur was not shown, so this is an observation, not a result.
