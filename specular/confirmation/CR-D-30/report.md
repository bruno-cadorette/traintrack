# CR-D-30: A failed load creates an extra public leaderboard record

- **Source**: Code Review
- **Novelty**: NEW. I searched upstream: PRs 1–6 (all closed, no comments, no separate issues), recent `main` commits, and five unmerged branches by commit titles and changed files. None reports or fixes this. One of those branches, `claude/youthful-dirac-8n4qj6`, is this Specular run's own published output. I did not read its content or count it as a prior report.
- **Severity**: Low (filed as Medium). The extra rows show 0 points, and the player's own record and save are unharmed.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:23-44`; the empty document comes from `src/storage/progressStorage.ts:566-576`

## Description
When the saved progress cannot be read, `loadProgress` returns an empty document marked `canPersist: false`. `LeaderboardSync` checks only `isLoading`, so it gives that empty document a new random player id. Once the player has a name, it sends that id with zero totals.

The id is never stored, so the next launch with a failed read creates another one. Each new id becomes a new public record.

## Trigger scenario
1. A player with saved progress and a name already has a leaderboard record.
2. At a later launch the read fails. In the browser run, Chrome's "block all cookies" setting made `localStorage` throw.
3. The leaderboard shows "Choisir mon nom" because the empty document has no name, and the player types it.
4. Two seconds later the game sends a PATCH, gets a 404, and then creates a new record with 0 stars.
5. Each further launch like this adds one more record.

Nothing is sent if the player does not type a name.

## Developer intent
- `docs/leaderboard-api.md:3-5` promises "one record per player, replaced whenever the player's totals or name change".
- `ARCHITECTURE.md:226` says a failed read must be reported and must not overwrite data. It does not mention the leaderboard.
- I found no comment, commit message or test that treats the extra records as intended.

## Reproduction result
**Level 0.** I ran the unmodified web build in real Chrome, with a local stub in place of the leaderboard server. A Jest run of the real components, with rejected reads, gives the same result.

Command: `repro/test_bugCR-D-30_run.sh` (about 45 s). This is an excerpt from `repro/test_bugCR-D-30.log`:

```
== launch 1 (storage works)
  POST /api/collections/scores/records -> 200 {"id":"9pbw8rifl4rk9db","name":"Casey","day":"2026-12-26","stars":6,"levels":2,"tickets":80,"dayTickets":0}
  board rows: ["1. Casey (toi), 6"]
== launch 2 (cookies blocked)
  home shows "progress unavailable": true
  leaderboard invites to pick a name: true
  PATCH /api/collections/scores/records/7vaoblbxyzmasdb -> 404 {"name":"Casey","day":"2026-12-26","stars":0,"levels":0,"tickets":0,"dayTickets":0}
  POST /api/collections/scores/records -> 200 {"id":"7vaoblbxyzmasdb","name":"Casey","day":"2026-12-26","stars":0,"levels":0,"tickets":0,"dayTickets":0}
  localStorage: SecurityError: Failed to read the 'localStorage' property from 'Window': Access is denied for this document.
== launch 3 (cookies blocked)
  POST /api/collections/scores/records -> 200 {"id":"lor7q8pny0ml1ut","name":"Casey","day":"2026-12-26","stars":0,"levels":0,"tickets":0,"dayTickets":0}
== launch 4 (storage works again)
  board rows: ["1. Casey (toi), 6","2. Casey, 0","3. Casey, 0"]

same player id before and after: true; own record: 9pbw8rifl4rk9db
records on the server: 3
FAIL: expected 1 record for this player
```

- **Expected:** 1 record. **Actual:** 3.
- **Controls:** three launches with working storage keep 1 record, and a failed read with no name typed sends nothing.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0. The browser run mocks no app code or storage; only the server is a stub, written to follow `docs/leaderboard-api.md`.
2. **Was the injected state reachable?** Not applicable, since no failure state was injected. The browser run starts from an ordinary save written by the app's own serializer.
3. **Which real consumer sees the wrong outcome?** The public board drawn by `src/screens/LeaderboardScreen.tsx:128-138` lists the player three times, and any other player would get the same rows.
4. **Is it permanent?** Yes for the client. After storage recovered, the player's own record was updated and the two extra ones stayed. The client has no delete call, and the documented server rules let only superusers delete.

## Recommendation
Expose `canPersist` from `ProgressProvider`, and have `LeaderboardSync` create an id and send scores only when the save was loaded and can be stored.

`repro/test_bugCR-D-30_fix.patch` does this. With it, both reproductions end with 1 record (`repro/test_bugCR-D-30_fixed.log`), the typecheck passes, and so do the 87 existing tests in the 10 test files I ran. I did not run the full test suite.

The patch does not change the leaderboard screen, which still invites the player to pick a name after a failed read. It should show the storage warning there instead.

From reading the code, an unreadable or incompatible save also gives `canPersist: false` and should behave the same way. I did not run those cases.

---
