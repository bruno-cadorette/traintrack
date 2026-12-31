# CR-D-49: investigation (evidence)

## Code audit (ed7b97c)
- `src/state/ProgressProvider.tsx:651`: `replaceProgress` raises `importCount`, then awaits the write.
- `src/game/useGame.ts:110`: the session key contains `importCount` (the finding said line 114).
- `src/game/useGame.ts:478`: `isReady` compares that key with `initializedSessionRef`, which only
  an effect updates. The render that follows an import is therefore not ready (the finding said 473).
- `src/screens/GameScreen.tsx:466-477`: when not ready, `GameContent` returns the loading view only.
  `SettingsDialog` (line 626), and the `SaveTransfer` inside it, are unmounted.
- `showSettings` lives in `GameContent`, so the dialog comes back open, with a new `SaveTransfer`.
- `src/components/SaveTransfer.tsx:65-81`: after the await, `setMessage` acts on the old, unmounted one.

Call chain: game screen, settings button, Importer, Importer ce code, Remplacer, `applyImport`,
`replaceProgress`. All of it is ordinary use; nothing on the way prevents it.

Not affected: the home and leaderboard screens, which do not depend on the session key.

## Safeguards looked for
- Failed write: `GameScreen.tsx:596` shows the general storage warning on the board. It is behind the
  dialog and readable once the dialog is closed. This covers that one case in part.
- Refused reminders: the switch reads "off"; nothing gives the reason.
- Successful import: nothing else reports it.

## Developer knowledge
- `useGame.ts:109`: "An imported save starts the open game again, from what that save holds." The
  reload is intended. Nothing says that losing the message is.
- `tests/SettingsDialog.test.tsx`, "turns them off, and says so, when the permission is refused":
  expects the message to be shown, but with the dialog alone, outside a game.
- `tests/game/gameSession.test.tsx`, "starts again from the imported save": no screen, no dialog.
- The key came with 352be9e ("Fix the bugs found by the Specular run"). In e2d8cde it had no import part.

## Known status
All issues and pull requests of bruno-cadorette/traintrack were listed through the REST API on
2026-12-28: 8 pull requests, all closed, no issue. Going by their titles, none reports this. PR 8
brought the defect in; it has no comments, and its description does not mention imports, messages
or settings. No commit follows ed7b97c. The earlier Specular results in the git history predate
352be9e, so they cannot describe it; they were not opened.

## Reproduction (level 0)
- `repro/test_bugCR-D-49_run.sh`: whole app in jest, both versions. Log: `repro/test_bugCR-D-49.log`.
- `repro/test_bugCR-D-49_web.mjs`: web builds of both versions in Chrome. Log:
  `repro/test_bugCR-D-49_web.log`; pictures in `confirmation/CR-D-49/shots/`.
