# MC-4 investigation (evidence only)

Revision: cef8782 (upstream main e2d8cde + one local commit pointing the leaderboard at localhost).

## Step 1: code audit

- `src/screens/GameScreen.tsx:611` renders `SettingsDialog` inside a running game, for every mode.
- `src/components/SettingsDialog.tsx:306` renders `SaveTransfer` in it, with no condition on the caller.
- `src/components/SaveTransfer.tsx:84`: after the "Remplacer" confirmation, calls `progress.replaceProgress(result.document)`.
- `src/state/ProgressProvider.tsx:516-523`: `replaceProgress` commits the imported document. It signals nothing to mounted games.
- `src/game/useGame.ts:104-107`: the init effect returns when `initializedSessionRef.current === sessionKey`. The effect
  does re-run after the import (`progress` is a dependency) but the key (`mode:puzzle` or `mode:date`) is unchanged.
  So `stateRef` (grid, undo history), `startedAtRef` and `hintUsedRef` keep the values of the replaced save.
- `src/game/useGame.ts:161` (`saveDraft`) and `:183` (`recordCompletion`) write those refs into
  `progressRef.current`, which is now the imported document.

Call chain: Settings > Importer > paste > Importer ce code > Remplacer > close settings > any move.
All public UI, no timing requirement: once imported, the next move does it, whenever it comes.

Safeguards looked for:
- key/remount of GameContent on import: none (`GameScreen.tsx:655`, no `key`).
- navigation reset on import: none in SaveTransfer / SettingsDialog / navigation.tsx.
- confirmation text warns only about the device's current progress, not about the open game or the imported one.
- Leaving the game without a move and opening it again re-initializes from the imported document (new component). To be
  used as the control in Phase 2.

## Step 2: developer knowledge

- Commit 6dad155 (2026-11-06) "Export and import a game with a save code": "Import takes a pasted code, checks it and,
  after a confirmation, replaces the progress. It moves a game between the Claude artifact, the hosted web page and the app".
  Nothing about a game that is open.
- `ProgressProvider.tsx:103`: "Replaces the whole progress with an imported save."
- UI text (`locale.ts:153`): "Ta progression actuelle sur cet appareil sera remplacée par celle du code. On ne peut pas
  revenir en arrière."; afterwards "Partie importée !".
- The session guard in useGame.ts dates from the initial commit 4be3dc0 (2026-09-21), before import existed.
- Tests: `tests/storage/saveCode.test.ts` covers the code format only. `replaceProgress` appears elsewhere only as a
  `jest.fn` in context mocks. No test imports with a game open.
- PR #1 testing notes: "save transfer between two separate browsers". No mention of an open game.
- No TODO/FIXME near the sites. ARCHITECTURE.md predates import and does not mention it.

## Step 3: known status

Read through the GitHub REST API (read-only) on 2026-12-25: the repository has 6 PRs (all merged, last 2026-11-08) and no
issues, no PR comments. None reports this. Unmerged branch ccr-85c2254f-lb8htw touches ProgressProvider and GameScreen,
but its `replaceProgress` and `useGame.ts` are unchanged. `specular findings lookup` returned [].
=> not already reported. MC-sourced with a counterexample, so it proceeds to Phase 2 in any case.

## Phase 2: reproduction (Level 0)

Test: repro/test_bugMC-4_import_during_game.test.tsx, run by repro/test_bugMC-4_run.sh. Full output: repro.log here.
Real <App />, unmodified source, input only through the UI (buttons, board strokes, pasted save code).
Stand-ins: the project's own jest mocks of native modules (AsyncStorage = official in-memory mock), and the system alert.
Storage never fails or lags in these runs, and nothing depends on timing. "Restart" means unmounting App and rendering it
again so that it hydrates from storage; the JavaScript process stays the same.

| Scenario | Game left open | Control: reopened (or no move) |
|---|---|---|
| Daily, import, one tap (the counterexample) | 1 cell stored, start 08:00 | 7 cells stored, start 07:40 |
| Campaign level solved after the import | 3 stars | 1 star |
| Hint before the import, reset, solve | 2 stars | 3 stars |
| Level 51 open, one tap | level 60 playable | level 60 locked |
| Inferno level 2 solved, imported save at 0 | dialog says +50 tickets, save has 0 | (no control) |

Counterexample match: OpenDaily, InitSession, Import, Render, StartWrite, FinishWrite, Move. Violated flag there: mixDraft.
The first scenario performs the same steps in the same order with an untouched board at import.
Permanence: the wrong draft is in storage and is what the daily shows after a restart. Nothing restores the imported one.
First attempt at the map check exceeded jest's 5 s limit on a busy machine; alone it took 2.8 s, so the limit was raised.
