# CR-D-49: an import made inside a game never shows its result message

- **Source**: Code Review
- **Novelty**: NEW. I listed all issues and pull requests of `bruno-cadorette/traintrack` (8 closed pull requests, no issues) and the commits. Going by the titles, none reports this. PR #8 introduced it (commit `352be9e`), and nothing has been merged since.
- **Status**: REPRODUCED
- **Severity**: Low suggested (filed as Medium). No progress is lost; the player only misses the result.
- **Location**: `src/screens/GameScreen.tsx:466` (cause at `src/game/useGame.ts:110` and `:478`; the finding's line numbers 114 and 473 are slightly off)

## Description
Importing a save raises `importCount`, which is part of the open game's session key. For one render the game is "not ready", so `GameContent` draws only its loading view. That unmounts the settings dialog and the `SaveTransfer` inside it.

`SaveTransfer` then sets its message on a component that no longer exists (`SaveTransfer.tsx:65-81`). The dialog comes back open, scrolled to the top, with no message.

## Trigger scenario
1. Open any game, then Settings, then Import.
2. Paste a valid code, press "Import this code", and answer "Replace".
3. The import is applied and stored, but nothing says so.

## Developer intent
- **The reload is intended:** the comment at `useGame.ts:109` says "An imported save starts the open game again, from what that save holds."
- **Losing the message is not:** `tests/SettingsDialog.test.tsx` has a test named "turns them off, and says so, when the permission is refused". It only tests the dialog on its own, outside a game, so it misses this case.

## Reproduction result
Level 0: the whole app is driven through its own buttons, with no source change or injected state. In the jest test, storage, the phone's alert and permission prompt, and `fetch` are mocked.

Command: `bash repro/test_bugCR-D-49_run.sh` (about 15 seconds, both versions)

```
== ed7b97c (update): in-game message expected to be LOST
OBSERVED home, saved: {"done":true,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":true}
OBSERVED home, reminders refused: {"done":true,"notSaved":false,"denied":true,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":true}
OBSERVED game, saved: {"done":false,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":false}
OBSERVED game, write fails: {"done":false,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":false,"boardWarning":true}
OBSERVED game, reminders refused: {"done":false,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":false,"reminderEnabled":false}
Tests:       5 passed, 5 total
== e2d8cde (before): in-game message expected to be SHOWN
OBSERVED game, saved: {"done":true,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":true}
OBSERVED game, write fails: {"done":false,"notSaved":true,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":true,"boardWarning":true}
OBSERVED game, reminders refused: {"done":true,"notSaved":false,"denied":false,"dialogOpen":true,"importPanelOpen":false,"sameSaveTransfer":true,"reminderEnabled":true}
Tests:       5 passed, 5 total
== exit 0 (0: the bug shows on the update and not before it)
```

The three "game" lines for `ed7b97c` show the bug: the dialog is open, but no message ever appears. `sameSaveTransfer: false` confirms that the component was replaced. From the home screen, the same import shows its message.

I also ran the web builds of both versions in Chrome (`repro/test_bugCR-D-49_web.mjs`), watching every change to the page:

```
OBSERVED new home: {"codePrefix":"TRAINTRACK2.","done":true,"loading":false,"messageNow":true,"dialogOpen":true}
OBSERVED new game: {"codePrefix":"TRAINTRACK2.","done":false,"loading":true,"messageNow":false,"dialogOpen":true}
OBSERVED old home: {"codePrefix":"TRAINTRACK1.","done":true,"loading":false,"messageNow":true,"dialogOpen":true}
OBSERVED old game: {"codePrefix":"TRAINTRACK1.","done":true,"loading":false,"messageNow":true,"dialogOpen":true}
```

One intermediate jest run failed while the machine was busy: two tests hit jest's 5-second limit, and a third failed right after one of them. I raised the limit and shortened the polling; the next two full runs passed on both versions.

### Checklist
1. **Level 0 or 1 alone?** Yes, Level 0.
2. **Injected state?** Not applicable; none was used.
3. **Who observes the wrong outcome?** The player, through the message rendered by `SaveTransfer` inside the dialog at `GameScreen.tsx:626`.
4. **Permanent or masked?** Permanent: the message is never shown, even later.
   - **Successful import:** nothing else reports it.
   - **Refused reminders:** the switch is off, with no reason given.
   - **Failed write:** partly covered, because the board shows its general storage warning once the dialog is closed.

## Recommendation
Keep `SettingsDialog` mounted while the session reloads, by rendering it outside the `if (!isReady)` branch of `GameContent`. Another option is to report the result with `showAlert`, which does not depend on the dialog staying mounted. Add a regression test that imports from inside an open game. I have not tested either fix.

The evidence is in `investigation.md`, `issue.json` (validated) and `shots/`, in the finding's work directory.
