# CR-D-51: A name cleared in the previous version stays public after the app is updated

- **Status**: REPRODUCED
- **Source**: Code Review
- **Novelty**: NEW
- **Severity**: Medium
- **Location**: `src/storage/progressStorage.ts:599` (consumed at `src/leaderboard/LeaderboardSync.tsx:58-68`)
- **Reproduction test**: `repro/test_bugCR-D-51_cleared_name_stays_public.test.tsx`, run with `repro/test_bugCR-D-51_run.sh` (Level 0)

## Description

The new version empties a player's online record only when the save has `leaderboardRemoval: true`. Saves from the previous version don't have that field, and `parseProgress` reads it as false.

A player who cleared their name before updating therefore keeps their old name and totals on the public leaderboard. The fix for clearing a name doesn't reach players who had already done it.

The new version also hides that row from the player (`src/screens/LeaderboardScreen.tsx:85-88`), so they can no longer see that it is still public. In the old version they could.

## Trigger scenario

1. In e2d8cde, the player types a name in the settings. The app creates their record.
2. They empty the field, under the text "Leave empty to stay off it." The old version sends nothing.
3. The app is updated to ed7b97c. The save has an empty name, a player id and no `leaderboardRemoval` field, so no removal is ever sent.

**Second path:** a save code exported from the old version after step 2 and imported into the new version gives the same result.

## Developer intent

- **Promised behaviour:** `docs/leaderboard-api.md` says "A player who clears their name is taken off the boards."
- **Old data:** the project owner requires the new version to read the old version's saves and save codes. A comment in `progressStorage.ts` says fields added later start empty for older saves, but doesn't mention this consequence.
- **Existing test:** `tests/LeaderboardSync.test.tsx` says "A player who never had a name has nothing to remove." It doesn't consider a name cleared in the old version.
- **Prior reports:** the GitHub repository has no issues. I checked PRs 1 to 8, all closed, and `main` has no commit after ed7b97c.
- **Closest match:** MC-19 from the previous run, fixed by PR 8, reports that clearing the name in e2d8cde sends nothing. It doesn't cover saves already in that state, and the line at fault here was added by that fix.

## Reproduction result

**PASS: the bug triggered at Level 0.** The test drives the real `App` of both versions through its own buttons and text fields. The new version starts from the save and server record that the old version wrote.

The server is an in-memory stub that follows the documented rules. The tests ran without network access, so nothing reached the production leaderboard.

Command: `repro/test_bugCR-D-51_run.sh --with-fix` (exit 0, 75 s). From `repro/test_bugCR-D-51.log`:

```
### previous version, e2d8cde
[old 1] name set to "Ann"     name="Ann" playerId=set leaderboardRemoval=undefined  requests: PATCH /{id} name="Ann" -> 404 | POST  name="Ann" -> 200
[old 2] name cleared, 1 min   name="" playerId=set leaderboardRemoval=undefined  requests: 0
        record on the server  {"id":"7kca0f7fg31ppgu","name":"Ann","day":"2026-12-27","stars":6,"levels":2,"tickets":80,"dayTickets":0}
        own board             ["1. Ann (toi), 6"]
### new version, ed7b97c
[A1] updated app, 31 min      name="" playerId=set leaderboardRemoval=undefined  requests: []
                              record: name="Ann" stars=6 rev=0
[A2] own board                []
[A3] started again next day   name="" playerId=set leaderboardRemoval=false  requests: []
                              record: name="Ann" stars=6 rev=0
[A4] another player's board   ["1. Ann, 6"]
==> CR-D-51 TRIGGERED: the name is empty on the phone, the old record is still public
[B]  control, cleared in new  name="" playerId=set leaderboardRemoval=false  requests: ["GET /{id} -> 200","PATCH /{id} name=\"-\" -> 200"]
                              record: name="-" stars=0 rev=2  another player's board: []
[C]  typed "x", cleared again name="" playerId=set leaderboardRemoval=false  requests: ["GET /{id} -> 200","PATCH /{id} name=\"x\" -> 200","GET /{id} -> 200","PATCH /{id} name=\"-\" -> 200"]
                              record: name="-" stars=0 rev=2
[D]  old save code imported   name="" playerId=set leaderboardRemoval=false same player: true  requests: []
                              record: name="Ann" stars=6 rev=0
```

- **The bug:** lines A1 to A4. The new version should have emptied the record, so "Ann" should not appear on another player's board.
- **The control:** line B starts from the same server record, but the name is cleared in the new version. The record is emptied, so the server and the removal request both work.
- **The way out:** line C confirms that typing a name and clearing it again removes the record. Nothing tells the player to do this.

**Checklist**
1. Did Level 0 or Level 1 alone trigger it? **Yes**, Level 0.
2. Was any state injected? **No.** The old version's app wrote the save, the save code and the record. The stub only adds the newly documented `rev` field, at 0, to the existing record.
3. Which real consumer sees the wrong result? Another player's `LeaderboardScreen`, which lists what `fetchLeaderboard` returns (`src/screens/LeaderboardScreen.tsx:85-88`). It shows "1. Ann, 6".
4. Is the bad state permanent? **Yes**, unless the player sets a name again. 31 minutes, a return to the foreground and a restart the next day sent no request, and I found no other code that removes the record.

**Limits:** I did not contact the production server. If its records are wiped when the update ships, the old names disappear with them, but nothing in the repository says that is planned.

## Recommendation

When the field is missing, treat a save with an empty name and a player id as a pending removal. The patch is in `repro/test_bugCR-D-51_fix.patch`:

```ts
leaderboardRemoval:
  typeof value.leaderboardRemoval === 'boolean'
    ? value.leaderboardRemoval
    : parsedSettings.settings.playerName === '' &&
      typeof value.playerId === 'string' &&
      PLAYER_ID.test(value.playerId),
```

- **Effect:** with the patch, the record is emptied after the update (A) and after importing an old save code (D).
- **Cost:** a player who never had a name sends one `GET`, gets a 404, and no record is created.
- **Project tests:** the type check passes. In the full run on the patched copy, 342 of 346 tests passed. The other 4, all in `tests/shop.test.tsx`, failed after a 5-second timeout on a busy machine. That file then passed 11/11 on its own, both with and without the patch.
- **Still to add:** a regression test that loads an old save with an empty name and a player id.
