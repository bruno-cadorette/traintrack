# MC-26: a first submission carried out late publishes a removed name, or blocks the newer one

- **Source**: MC (`Update_s6_first_bfs.out`, invariant `NoNameNoRecord`; `Update_s6_post_bfs.out`, invariant `BelievedCurrentIsCurrent`)
- **Novelty**: NEW
- **Status**: REPRODUCED
- **Severity**: Medium
- **Location**: src/leaderboard/api.ts:274 (also `api.ts:232-240`, `api.ts:54-63`, `src/leaderboard/LeaderboardSync.tsx:87-96`)
- **Reproduction test**: `repro/test_bugMC-26_late_first_submission.mjs`, run with `repro/test_bugMC-26_run.sh`; Level 1 (timing only)

## Description
Updates carry a revision, so the server refuses a late one. The POST that creates the record has none, and giving up on it after 10 s does not cancel it on the server.

- **Path (b), name cleared:** `removeScore` treats a 404 as "nothing to remove" and clears the saved removal flag. The late POST then publishes the name the player gave up, and the app never tries to remove it again.
- **Path (a), name or totals changed:** the late POST creates the old record just before the new POST arrives. The new one gets a 400, which `isTemporaryError` treats as final, so the old values stay.

## Trigger scenario
1. A new player types a name. The app's GET answers 404 and it sends the creating POST.
2. The POST gets no answer within 10 s, because its connection stalls or the server is too busy to write. Reopening the app while the POST is under way has the same effect, with no timeout involved.
3. The player then does one of two things:
   - **(b) Clears the name.** The removal's GET answers 404 and counts as done. The POST can land at any time after that.
   - **(a) Changes the name.** The POST has to land between the next submission's GET and its POST, which is a narrow window of a few round trips.

I did not measure how often this happens in practice. It can only affect a player's first submission.

## Developer intent
- **Stated goal:** `docs/leaderboard-api.md` says the Update rule "refuses a request that reaches the server late, after a newer one", and that a player who clears their name "is taken off the boards". Comments at `api.ts:195` and `LeaderboardSync.tsx:107` state the same goal. None of them mentions a late creation.
- **Existing test:** `tests/leaderboard.test.ts` asserts that a removal answered with 404 writes nothing, but not while a creation is still under way.
- **Prior reports:** I searched all issues and pull requests in the repository (8 PRs, no issues), the comments on PRs 7 and 8, and commits up to `ed7b97c`. None reports this.
- **Closest earlier finding:** MC-18 covers two live submissions overlapping, which the update fixed by sending one at a time. Path (a) is what remains of its refused POST. Path (b) is in removal code that did not exist then.

## Reproduction result
**PASS: the bug was triggered.** I ran the unmodified web build in Chromium through its UI, against a stock PocketBase 0.40.6. Its source is identical to the frozen CI source.

Command: `MC26_WORK=<dir> bash repro/test_bugMC-26_run.sh <worktree>`

- **Level 0 (no delay):** correct.
- **Level 1 (timing only):** a relay stalls one connection, or another process holds the database write lock while the network is left alone. All four bug runs end with the wrong record.

The final suite ran twice, with the same result for every scenario. From `repro/test_bugMC-26.log`:

```
B1 name cleared, stalled POST (path b, the counterexample): WRONG RECORD, not repaired by reopening the app
    0.0s player: name = "Ann"
    2.2s server answered GET -> 404
    2.2s link: this POST's connection stalls for 18 s; others work
    5.5s player: cleared the name
   12.2s server answered GET -> 404
   20.2s server answered POST name="Ann" -> 200  (the app had given up on it)
   20.2s stored: Ann (rev 0)
   22.7s app open 1 h more (its clock moved on, 7 timer beats): 0 requests sent; stored: Ann (rev 0)
   24.0s player: closed and reopened the app
   27.8s another player's board: ["1. Ann, 0"]; the player's own board: []
   27.8s after closing and reopening the app: Ann (rev 0)

B2 name cleared, healthy network, server too busy to write (path b): WRONG RECORD, not repaired by reopening the app
   12.0s server answered GET -> 404
   16.1s server: the long write is over
   16.2s server answered POST name="Ann" -> 200  (the app had given up on it)
   23.7s another player's board: ["1. Ann, 0"]; the player's own board: []

B3 name cleared, app reopened, no timeout involved (restart path): WRONG RECORD, not repaired by reopening the app
    6.2s server answered GET -> 404
   10.0s server answered POST name="Ann" -> 200  (the app had given up on it)
   17.6s another player's board: ["1. Ann, 0"]; the player's own board: []

A1 name changed, stalled POST lands between the next GET and POST (path a): WRONG RECORD, repaired only by reopening the app
   14.4s server answered GET -> 404
   15.0s server answered POST name="Ann" -> 200  (the app had given up on it)
   16.8s server answered POST name="Lou" -> 400
   19.3s app open 1 h more (its clock moved on, 7 timer beats): 0 requests sent; stored: Ann (rev 0)
   28.1s server answered PATCH name="Lou" -> 200
   33.0s another player's board: ["1. Ann, 0"]; the player's own board: ["1. Lou (toi), 0"]

L0 LEVEL 0 no delay: name, changed, cleared: correct
C1 CONTROL same stall as B1, but on an update (it has a revision): correct
   22.2s server answered PATCH name="Lou" -> 404  (the app had given up on it)

RESULT: BUG REPRODUCED (every bug run ends wrong, both controls end right)
```

In A1, the other player's board was read just before the app was reopened.

- **Expected:** no public record in B1–B3, and `Lou` in A1.
- **Match with the counterexample:** B1 follows states 12–25 of `Update_s6_first_bfs.out` in order (send, name cleared, timeout, removal's GET, late POST, removal counted as done). A1 follows `Update_s6_post_bfs.out`.
- **Server behaviour checked separately:** PocketBase carried out a POST whose client hung up at once 20 times out of 20 (`repro/test_bugMC-26_server_probe.log`).

**Limits:** I tested only the web build over HTTP/1.1, not Android, iOS or the production server. A1 used a changed name; totals go through the same code but were not run.

### Checklist
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 1: real UI and real server, with timing help only.
2. **Was any state injected or source patched?** No. The only source difference from upstream is the local `LEADERBOARD_URL`.
3. **Who observes the wrong outcome?** Every other player, on the leaderboard screen: `src/screens/LeaderboardScreen.tsx:107` calls `fetchLeaderboard`, and their board lists `Ann`. The affected player cannot see it, because `LeaderboardScreen.tsx:87` hides their own record.
4. **Is the bad state permanent?**
   - **Path (b): yes.** Nothing was sent during an hour of app time or after reopening. From the code, only setting a name again would start a repair.
   - **Path (a): until something changes.** Reopening the app repaired it. From the code, the next change of name, totals or day would too.

## Recommendation
Both changes are needed together. I have not tested them.
1. **Removal (`api.ts:274`):** on a 404, create the emptied record (`-`, zero totals) instead of returning. A late creation would then be refused as a duplicate. This also means updating the test that expects no write.
2. **Refused creation (`api.ts:232-240`):** when the POST fails because the id already exists (400, `validation_not_unique`), throw `conflict`. The app would then retry, read the record and update it with a revision.
