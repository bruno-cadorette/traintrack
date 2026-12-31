# CR-D-53: investigation (evidence only)

Source: ed7b97c. Old version for comparison: e2d8cde.

## Code audit
- `src/state/ProgressProvider.tsx:653-667` (`replaceProgress`): `playerId = next.playerId ?? current.playerId`.
  `leavesLeaderboard` needs `playerId === current.playerId`. With another id, the former id is
  replaced in the document and nothing remembers it.
- `src/leaderboard/api.ts:241-257` (`submitScore`): `best()` protects `stars`, `levels`, `tickets` and
  `dayTickets`; `...fields` writes the sender's `name` as it is. The stored name is never looked at, so
  an emptied record (`name: "-"`, totals 0) is filled again.
- `src/leaderboard/LeaderboardSync.tsx:59-67`: a document with a name always yields a message; one without
  a name yields a message only while `leaderboardRemoval` is true.
- `src/leaderboard/LeaderboardSync.tsx:71,76`: `settledKeyRef` lives in memory, so each start of the app sends again.
- `src/screens/LeaderboardScreen.tsx:82-89`: a copy without a name filters its own record out of the list.

Call chain (a): Settings > Import > "Replace" (`SaveTransfer.tsx:107`) > `applyImport` > `replaceProgress`.
Call chain (b): app start > `LeaderboardSync` effect > 2 s > `submitScore`.
Reachability: normal use. Each installation makes its own id at its first start (`LeaderboardSync.tsx:48-50`).

## Safeguards met
- Same player id on import: removal is requested (works, see the control test).
- Server rule `@request.body.rev > rev`: does not help, because the older copy reads the current `rev` first.
- (b), renamed player: the new copy sends its name again at its next start.
- (b), player who left: none. The new copy has nothing left to send.

## What the developers say
- `api.ts:4-8`: one record per player, "holding the player's latest name and totals".
- `api.ts:218-222` and `docs/leaderboard-api.md`: "an older copy of a transferred save cannot lower the player's record".
  Only totals are mentioned; the name is not.
- `docs/leaderboard-api.md`: "A player who clears their name is taken off the boards."
- Settings hint (`locale.ts:591`): "Shown on the online leaderboard. Leave empty to stay off it."
- `ProgressProvider.tsx:653`: "A save from before the leaderboard keeps this device's player id."
- No test covers an import with another id, or the name sent by an older copy.

## Known status
- GitHub, read-only, 2026-12-28: no issues; 8 pull requests, all closed and merged, the last on 2026-12-27 (#8);
  no security advisories. Titles of all, and texts of #1, #7 and #8, do not describe this.
- `git log` messages and the history of both sites: nothing about it.
- Not opened: the earlier results in the repository's history (`specular/`) and the findings registry,
  because this task excludes other findings.

## Reproduction (added after phase 2)
- Level 0, `repro/test_bugCR-D-53_run.sh new`: 5 of 5 tests passed, all of (a) and (b) observed. Log: `repro/test_bugCR-D-53.log`.
- Same tests on e2d8cde: the same outcomes, so the update did not introduce them. Differences: the update empties the
  record when the name is cleared, or when a nameless save with the same id is imported; and a player without a name no
  longer sees their own row. Log: `repro/test_bugCR-D-53_old_version.log`.
- Not run against a real PocketBase: the server is a stub of the rules in `docs/leaderboard-api.md`.
