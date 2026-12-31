# CR-D-8: The settings dialog writes the pre-import name over the imported one

- **Source**: Code Review
- **Novelty**: NEW. I searched the upstream tracker on 2026-12-26: 6 merged pull requests (the last on 2026-11-08), no issues and no comments. None reports this. `SettingsDialog.tsx` on upstream `main` is identical to this checkout.
- **Severity**: Medium
- **Location**: `src/components/SettingsDialog.tsx:137-149` (draft and its reset), `src/components/SettingsDialog.tsx:203-205` (save on blur)
- **Reproduction test**: `repro/test_bugCR-D-8_run.sh`, which runs `test_bugCR-D-8_browser.mjs` and `test_bugCR-D-8_stale_name.test.tsx`
- **Persistent record**: `confirmation/CR-D-8/issue.json` (validated)

## Description

The name field in the settings dialog is a local draft that is refreshed only when the dialog opens. The save import sits in the same dialog and leaves it open, so after an import the field still holds the old name.

Leaving the field saves that draft even if nothing was typed. The old name then replaces the imported one, under the imported player id. If the old name was empty, the imported name is erased and the player drops off the leaderboard.

## Trigger scenario

1. A player named Alice exports a save code on device A.
2. On device B, whose name is Bob or empty, the player opens the settings and imports the code. "Partie importée !" appears and Alice is stored.
3. The name field still shows Bob, or is empty.
4. The player clicks the field and closes the dialog without typing. Pressing Tab five times after the import also passes through the field and has the same effect.
5. Bob, or an empty name, is stored over Alice.

## Developer intent

- The import is meant to replace everything. The commit that added it (6dad155) says it "replaces the progress", and the confirmation text says the current progress "will be replaced by the code's".
- The comment at `SettingsDialog.tsx:147`, "Only reopening the dialog resets the field, never a save while typing", is about typing. It dates from 2cbbbd9, about 2.5 hours before the import was added to this dialog.
- No existing test covers leaving the name field after an import.

## Reproduction result

**PASS: the bug triggered at Level 0** on unmodified source `cef8782`. The browser test drives the real web export through its UI on blank profiles. The only stand-in is a leaderboard stub for `127.0.0.1:18090`; every other host is blocked.

Command, run from `.specular-output`:
```
repro/test_bugCR-D-8_run.sh confirmation/CR-D-8/worktree confirmation/CR-D-8/web    # exit 1
```

Browser output (excerpt of `repro/test_bugCR-D-8.log`):
```
control 1: import, close without touching the name field
  ok   stored after closing and reloading the app: {"name":"Alice","playerId":"9606t9un0uo8o738flxcjkis"}
  leaderboard writes after the import: [{"method":"PATCH","id":"9606t9un0uo8o73","name":"Alice","status":200}]

trigger 1: import, click the name field, close (old name Bob)
  ok   stored right after the import: {"name":"Alice","playerId":"9606t9un0uo8o738flxcjkis"}
  DIFF name field after the import: "Bob" (expected "Alice")
  DIFF stored after closing and reloading the app: {"name":"Bob","playerId":"9606t9un0uo8o738flxcjkis"} (expected {"name":"Alice","playerId":"9606t9un0uo8o738flxcjkis"})
  leaderboard writes after the import: [{"method":"PATCH","id":"9606t9un0uo8o73","name":"Bob","status":200}]
  DIFF name on Alice's leaderboard record: "Bob" (expected "Alice")

trigger 2: import, click the name field, close (no old name)
  DIFF stored after closing and reloading the app: {"name":"","playerId":"9606t9un0uo8o738flxcjkis"} (expected {"name":"Alice","playerId":"9606t9un0uo8o738flxcjkis"})
  leaderboard writes after the import: []
  DIFF leaderboard screen asks for a name: true (expected false)

trigger 3: import, Tab through the dialog past the name field, close
  5 Tab presses from the end of the import to the element after the name field
  DIFF stored after closing and reloading the app: {"name":"Bob","playerId":"9606t9un0uo8o738flxcjkis"} (expected {"name":"Alice","playerId":"9606t9un0uo8o738flxcjkis"})
```

Native (iOS preset) jest output, with the real provider, storage queue, leaderboard sync and dialog:
```
  ✓ control: the imported name stays when the field is not touched (4443 ms)
  ✓ control: the imported name stays when the dialog was reopened first (89 ms)
  ✕ leaving the untouched name field after an import keeps the imported name (95 ms)
  ✕ the same without an old name keeps the player on the leaderboard (51 ms)
Tests:       2 failed, 2 passed, 4 total
```

The `DIFF` lines and the two `✕` tests show the bug. In both controls the imported name survives, which isolates the cause to leaving the stale field. This matches the finding's claim, including the empty-name case.

**Checklist**
1. **Level 0 or 1 alone?** Yes, Level 0: real UI operations only, with no timing help.
2. **Injected pre-condition?** Not applicable; no state was injected and no source was patched.
3. **Which real consumer sees the wrong outcome?**
   - `src/leaderboard/LeaderboardSync.tsx:36-43` sends "Bob" to Alice's record, or sends nothing when the name is empty.
   - `src/screens/LeaderboardScreen.tsx:210` asks an imported, named player to pick a name.
4. **Permanent or masked?** Permanent: the wrong name is in storage, survives a reload, and nothing restores it. The player has to notice and retype it. Closing the dialog before touching the field avoids the problem but does not repair it afterwards.

## Recommendation

Refresh the draft whenever the saved name changes, not only when the dialog opens:

```tsx
useEffect(() => {
  if (visible) {
    setNameDraft(savedName);
  }
}, [savedName, visible]);
```

Typing does not change the saved name, so this does not disturb a name being entered. The full change is in `repro/test_bugCR-D-8_fix.patch`.

I tested it on a separate copy: the same command exits 0 with no differences (`repro/test_bugCR-D-8_fixed.log`). The type check and 61 existing tests in 6 related suites also pass. The two failing jest cases could be added as regression tests.

---
