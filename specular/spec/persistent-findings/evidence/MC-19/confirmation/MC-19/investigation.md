# MC-19 investigation (evidence)

Source: commit cef8782 (upstream main e2d8cde plus the localhost URL change).

## Code audit

- `src/components/SettingsDialog.tsx:139-141, 196-212`: the name field saves on blur and on submit through `setPlayerName(nameDraft)`. The hint under it reads "Shown on the online leaderboard. Leave empty to stay off it." (`locale.ts:589`; French, `locale.ts:159`: "Laisse vide pour ne pas y paraître.").
- `src/state/ProgressProvider.tsx:493-503`: `setPlayerName('')` commits an empty name. It keeps `playerId`.
- `src/leaderboard/LeaderboardSync.tsx:40-44`: `submission` is null when the name is empty, so `key` is null.
- `src/leaderboard/LeaderboardSync.tsx:46-49`: the effect returns on a null key. The cleanup of the previous effect also cancels a pending send.
- `src/leaderboard/api.ts`: the only network code in `src/`. Methods: PATCH (127), POST (133-137), GET (190). There is no DELETE and no blank-name update.
- `src/screens/LeaderboardScreen.tsx:128-132`: with no name, `own` is null, so `withOwnEntry` keeps the server's row, and line 140 marks it as the player's own. Lines 210-218 show "Pick a name to appear on the leaderboard." at the same time.

Reachability: normal use. Set a name, let one submission go out, empty the field.

Safeguards looked for: none found. No retry, no clean-up at start, no expiry. `parseEntries` (`api.ts:155-163`) hides rows with an empty name, but no code ever writes one.
Workaround: another name does overwrite the old one. The row and totals stay.

## Server rules

- `docs/leaderboard-api.md`: list, view, create and update are open; delete is "locked (superusers only), to tidy up". `name` is "1 to 16 characters".
- The importable definition on the unmerged branch `ccr-8692a5ff-985u77` (`docs/pocketbase-scores-collection.json`) has `deleteRule: null` and `name` with `required: true, min: 1`. So a blank name would be refused too.
- The production server was not contacted. Whether it uses exactly this definition is unknown.

## Developer intent

- Commit 2cbbbd9: "players pick their leaderboard name in the settings, and nobody without a name is sent."
- `LeaderboardSync.tsx:16`: "Players without a name are never sent."
- `docs/leaderboard-api.md`: "The game sends a record only while the player has a name".
- These cover sending. None of them says that an existing record stays after the name is removed. The text shown to the player promises the opposite result.
- `tests/leaderboard.test.ts` has no test of an emptied name.

## Known status

Searched on GitHub (read-only): all issues and PRs in every state (0 issues, PRs 1 to 6, all closed), the body and comments of PR 1 (which added the leaderboard), the commits touching `src/leaderboard`, and all unmerged branches.
Nothing reports or fixes this. The branch `claude/youthful-dirac-8n4qj6` lists the same row, MC-19 "not tested yet" and ledger row D-29. The id, title and ledger row are identical, so it was taken as this run's own published output, not as an earlier report. That branch was searched for this mechanism only.
