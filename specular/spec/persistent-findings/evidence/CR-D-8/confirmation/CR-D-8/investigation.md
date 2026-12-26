# CR-D-8 investigation (evidence only)

Source: cef8782 (upstream main e2d8cde plus the localhost leaderboard URL).

## Code audit

- `src/components/SettingsDialog.tsx:136-140`: the name field is local state (`nameDraft`), initialised from
  `savedName`. `saveName` always calls `progress.setPlayerName(nameDraft)`; it does not check for an edit.
- `src/components/SettingsDialog.tsx:142-149`: `setNameDraft(savedName)` runs only when `visible` changes.
- `src/components/SettingsDialog.tsx:203-205`: `onBlur` and `onSubmitEditing` both call `saveName`.
- `src/components/SettingsDialog.tsx:306`: `<SaveTransfer>` is in the same dialog, so an import happens while
  `visible` stays true.
- `src/components/SaveTransfer.tsx:63-92`: a confirmed import calls `replaceProgress`, closes the import panel and
  shows a message. It does not close the settings dialog.
- `src/state/ProgressProvider.tsx` `replaceProgress`: commits the imported document, its name and its player id.
- `src/state/ProgressProvider.tsx` `setPlayerName`: skips the commit only if the normalized name equals the
  current one. The stale draft differs from the imported name, so it is committed and stored.
- Consumers: `src/leaderboard/LeaderboardSync.tsx:36-43` (name sent under the imported player id; an empty name
  sends nothing) and `src/screens/LeaderboardScreen.tsx:68,127-131,210` (own row, "pick a name" banner).

Reachability: the settings dialog opens from the home, game and leaderboard screens; all contain the import.

Trigger: open settings on a device named Bob (or unnamed), import a save named Alice, focus the name field in the
same dialog, leave it without typing. On the web, tabbing on from the end of the import also passes the field.

Safeguards seen: reopening the dialog resets the draft, so the import is safe if the field is not touched before
closing. Nothing restores the imported name once the blur has overwritten it.

## Developer knowledge

- Comment at `SettingsDialog.tsx:147`: "Only reopening the dialog resets the field, never a save while typing."
  It is about saves during typing. It was written in 2cbbbd9 (2026-11-06 16:56), before import existed.
- 6dad155 (2026-11-06 19:22) added the import to this dialog. Its message says the import "replaces the progress".
  The confirmation text says the current progress "will be replaced by the code's".
- `playerNameDescription`: "Leave empty to stay off it" - an empty name is a player's choice, not an import result.
- No existing test covers an import followed by a blur. `tests/storage/saveCode.test.ts` checks that the code
  carries the name.

## Known status

GitHub REST, read-only, 2026-12-26: 6 items in `issues?state=all`, all merged pull requests (last merged
2026-11-08), no issues, no issue or review comments. None is about the name field or the import overwriting it.
`SettingsDialog.tsx` on main is identical to this checkout; the unmerged branch that changes it
(`ccr-85c2254f-lb8htw`) keeps the same draft and reset. Result: not reported, continue to Phase 2.

The persistent-findings registry was not queried, because this worker may not read other findings.

## Phase 2 record

- Level 0 triggered it; no higher level was needed.
- `repro/test_bugCR-D-8_run.sh <checkout> <web export>` on unmodified cef8782: exit 1
  (`repro/test_bugCR-D-8.log`). Controls pass, all triggers fail.
- Same command on a copy with `repro/test_bugCR-D-8_fix.patch`: exit 0 (`repro/test_bugCR-D-8_fixed.log`).
  On that copy the type check passed and so did 61 existing tests in 6 related suites.
