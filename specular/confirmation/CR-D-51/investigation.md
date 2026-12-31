# CR-D-51 investigation

## Code (ed7b97c)
- `src/storage/progressStorage.ts:599`: `leaderboardRemoval: value.leaderboardRemoval === true`. A save of e2d8cde has no such field, so it is read as false. Line added by 352be9e.
- `src/leaderboard/LeaderboardSync.tsx:58-68`: with an empty name, a message is built only if `leaderboardRemoval` is true.
- The flag becomes true only in `setPlayerName` (`src/state/ProgressProvider.tsx:604-615`), when the name changes to empty, and in `replaceProgress` (`:637-668`), when the imported save has the flag, or the current game has a name or the flag. An updated save already has an empty name, so `changeSettings` returns the same document and nothing changes.
- `removeScore` (`src/leaderboard/api.ts:267-279`) works on a record made by the old version: a missing `rev` counts as 0.
- `src/screens/LeaderboardScreen.tsx:85-88`, `listed`: the player's own row is hidden from them while they have no name. Other players still see it.

## Reachability
e2d8cde: settings, type a name, wait 2 s (record created), settings, empty the field. Nothing is sent (`LeaderboardSync` of e2d8cde builds no submission without a name). Then install or load ed7b97c. No unusual timing or failure needed.
Second path: a save code exported by e2d8cde after the name was cleared, imported in ed7b97c.

## Safeguards looked for
None found: no removal at start-up, no retry, no expiry. Typing a name and clearing it again does send the removal.

## Developer knowledge
- `docs/leaderboard-api.md`, "Leaving the boards": "A player who clears their name is taken off the boards."
- Settings text, both versions: "Laisse vide pour ne pas y paraître." / "Leave empty to stay off it."
- `progressStorage.ts`: "Fields added after version 2 shipped: older saves start them empty." General rule; does not mention this consequence.
- `tests/LeaderboardSync.test.tsx`: "A player who never had a name has nothing to remove." The test uses a flag of false; a player who cleared a name in the old version is not mentioned.
- Commit 9daa649 "Drop support for older versions of the game": server protocol and save codes. 1ac27af restores old save codes. Neither mentions old records or cleared names.
- Owner's guidance for this run: the new version must read the old version's data and save codes; compatibility of the communication with the server does not matter.

## Known status
GitHub bruno-cadorette/traintrack, read-only: no issues; PRs 1-8, all closed, and the comments of PR 8 read. main is at ed7b97c, no later commit.
Related, not the same: MC-19 of the previous run (merged with PR 7, fixed by PR 8) reports that clearing the name in e2d8cde sends nothing. It does not cover saves already in that state, and the line at fault here did not exist then. Not a duplicate.
