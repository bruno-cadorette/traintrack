# CR-D-53: Imports and older copies leave or bring back an old name on the leaderboard

- **Source**: Code Review
- **Novelty**: NEW. The GitHub repository has no issues and no security advisories. None of its 8 merged pull requests (latest #8, 2026-12-27) describes this in its title, nor do the texts of #1, #7 and #8 or the git log. I did not open the earlier Specular results (`specular/` in git history, or the findings registry), because this task excludes other findings.
- **Status**: REPRODUCED
- **Severity**: Medium, as filed. No game progress is lost; the harm is a wrong or unwanted public name.
- **Location**: `src/state/ProgressProvider.tsx:653-667`, `src/leaderboard/api.ts:241-257`
- **Reproduction test**: `repro/test_bugCR-D-53_old_name_on_boards.test.tsx`, run with `repro/test_bugCR-D-53_run.sh new|old` (Level 0)

## Description

**(a) Import with another player id.** `replaceProgress` requests removal of the device's leaderboard record only if the player id stays the same. With a different id, the former id is overwritten and nothing remembers it. The former record stays on the boards under its old name.

**(b) Older copy of a transferred save.** `submitScore` keeps the higher totals but always writes the sender's name. Opening the older copy therefore puts the old name back. If the player had left the boards, it lists them again.

## Trigger scenario

**(a)** This is the normal case for an import, because each installation creates its own player id.
1. The phone's player is on the leaderboard as "Phone name", and the website's player as "Web name".
2. The player exports the website's save and imports it on the phone.
3. "Phone name" stays listed next to "Web name". It remains even after the name is cleared on both copies.

**(b)**
1. The player transfers the phone's save to the website, then renames themself or clears the name there.
2. They open the phone again, without playing.
3. About 2 seconds later the phone sends "Old name".

## Developer intent

- `api.ts:4-8` describes one record per player, "holding the player's latest name and totals".
- `docs/leaderboard-api.md` says "A player who clears their name is taken off the boards". The settings hint says "Leave empty to stay off it."
- The docs and `api.ts:218-222` promise that an older copy "cannot lower the player's record". They mention only totals and don't address the name.
- No existing test covers an import with another id, or the name sent by an older copy.

I found nothing that presents either outcome as intended.

## Reproduction result

**PASS at Level 0.** The test runs the unmodified `App.tsx` through its settings, export, import and leaderboard screens. The server is an in-memory stub of the rules in `docs/leaderboard-api.md`, not a real PocketBase. The starting saves contain only finished campaign levels.

Command: `repro/test_bugCR-D-53_run.sh new` (5 of 5 passed; a pass means the behaviour in the title was observed)

```
[new] (a) import of a save that has another player id leaves the former record listed under its old name, next to the transferred one
    another player sees, after the import: ["1. Web name, 12","2. Phone name, 6"]
    another player sees, three days later: ["1. Web name, 12","2. Phone name, 6"]
    writes to the former record in those days: []
    another player sees, once both copies have cleared the name: ["1. Phone name, 6"]
    a copy still knows the former player id: false

[new] (a) import of a save that has another player id keeps the old name listed although the imported game has no name
    name on the phone after the import: ""
    removal still to be sent: false
    the phone itself shows: ["1. Phone name, 6"]

[new] (a) import of a save that has another player id control: the same import with the SAME player id takes the name off the boards
    another player sees: []

[new] (b) older copy of a transferred save brings the older name back when it is opened, until the new copy is opened again
    writes when the older copy is only opened: ["PATCH 5gwep8ofts8clsu name=\"Old name\" stars=6"]
    another player sees: ["1. Old name, 6"]
    another player sees, a month later: ["1. Old name, 6"]
    another player sees, once the new copy is opened again: ["1. New name, 6"]

[new] (b) older copy of a transferred save lists again, for good, a player who had left the boards
    another player sees, after the player cleared their name: []
    writes when the older copy is only opened: ["PATCH 03ruxienc98b0zp name=\"Old name\" stars=6"]
    another player sees: ["1. Old name, 6"]
    writes by the new copy, opened daily for three days: []
    another player sees, three days later: ["1. Old name, 6"]
    the new copy itself shows: []
```

**Expected instead:** (a) no "Phone name" row after the import; (b) "New name" stays, and a player who left stays off.

**Comparison with the old version (e2d8cde):** both triggers end the same way there, so the update did not introduce them; its fixes don't cover these two paths. Removal itself is new: on ed7b97c the same-id control empties the board, while on e2d8cde the name stays. The update also added one side effect: in the last case, the new copy hides the row from the player who left while others still see it.

### Checklist
1. **Level 0 or 1 alone?** Yes, Level 0.
2. **Injected state?** Not applicable. Names, ids, codes and imports all came from the app's own screens.
3. **Who sees the wrong outcome?** Other players, in the leaderboard screen: `src/screens/LeaderboardScreen.tsx:82-89`, fed by `fetchLeaderboard` (`src/leaderboard/api.ts:319`).
4. **Permanent or masked?** It depends on the case:
   - **(a) is permanent.** No copy holds the former id, and only a server administrator can delete records. The exception is a player who still has another copy or save code with that id.
   - **(b), player who left, does not heal.** The new copy sends nothing more. The player would have to clear the name on the older copy too, or set and clear it again on the new one.
   - **(b), renamed player, is temporary.** The new name returns when the new copy is next opened, and the old one returns when the older copy is. This part alone would not justify the verdict.

## Recommendation

- **(a)** When an import replaces a named player's id, remember the former id in the save and have `LeaderboardSync` empty that record. A list of ids to remove would also cover a removal still pending at import time. If another copy still uses that id, its record comes back the next time it is opened.
- **(b)** Store a "name changed at" value in the save and in the record, and keep the more recent name in `submitScore`, as is already done for totals. Clearing the name should count as a change, so an emptied record is not refilled by an older copy. This needs one new field on the server.
- Add tests for an import with another id, and for an older copy opened after a rename and after leaving the boards.
