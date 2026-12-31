# MC-26: investigation (evidence)

Source: `ed7b97c`; the worktree's `src/` is identical to the frozen CI source (`diff -r`). Only `LEADERBOARD_URL` differs from upstream.

## Code
- `src/leaderboard/api.ts:231-239` `submitScore`: GET; on 404 it sends a POST with the fixed id. The POST carries no revision, and a refusal is passed on as it is.
- `api.ts:273-276` `removeScore`: GET; on 404 it returns, which counts as success.
- `api.ts:195-211` `updateRecord`: only updates carry `rev`; a refused update (404) becomes `conflict`, which is retried.
- `api.ts:54-63` `isTemporaryError`: a 400 is final.
- `api.ts:72,95` every request is given up after 10 s. Giving up aborts the fetch; it does not undo the request.
- `src/leaderboard/LeaderboardSync.tsx:87-96`: a finished removal calls `markLeaderboardRemoved()` (saved in the document) and sets `settledKeyRef`; a final refusal sets `settledKeyRef` (memory only).
- `src/state/ProgressProvider.tsx:604-614,629-636`: clearing the name sets `leaderboardRemoval`; `markLeaderboardRemoved` clears it for good.

Call chain: `App.tsx:23` `<LeaderboardSync />` -> send effect (2 s after a change) -> `deliver` -> `submitScore` / `removeScore`. Reached by typing or clearing a name in the settings.

## Safeguards met
- One send at a time (`LeaderboardSync.tsx:107-112`): waits for the client's promise, which settles at the 10 s limit while the request may still be alive. After a remount or a restart the new instance does not know about the old request.
- Revisions (`@request.body.rev > rev`): cover PATCH only. Control C1 shows that they work there.
- `LeaderboardScreen.tsx:87` leaves the player's own record out when they have no name, and `withOwnEntry` shows the local values: the player cannot see the wrong record.
- Path (a) is repaired by the next change of name, totals or day, or by reopening the app (`settledKeyRef` is lost). Path (b) is not: the removal flag is already cleared.

## Developer knowledge
- `docs/leaderboard-api.md`: "The Update rule refuses a request that reaches the server late, after a newer one". A late creation is not mentioned.
- Comments: `api.ts:195` "so an old request that arrives late cannot undo a newer one"; `LeaderboardSync.tsx:107` "One send at a time, or an older one could land last". Both state the property that is broken here.
- `docs/leaderboard-api.md`, "Leaving the boards": "A player who clears their name is taken off the boards."
- Tests: `tests/leaderboard.test.ts` "Nothing to empty: no record is created" asserts that a removal answered 404 writes nothing. No test has a creation still under way.

## Prior reports
- GitHub `bruno-cadorette/traintrack`, issues and PRs, all states (8 PRs, no issues), PR 7/8 comments (none), commits up to `ed7b97c`: nothing about a late creation.
- Persistent record MC-18 (same function, older source): two live submissions overlap and the second POST is refused. That trigger is fixed by sending one at a time. The record does not cover a request given up by the client, nor the removal, which did not exist then. Path (a) is what remains of its refused POST; path (b) is new.

## Real server (PocketBase 0.40.6, `repro/test_bugMC-26_server_probe.log`)
POST of a known id: 400 `validation_not_unique`. POST whose client hangs up at once: carried out 20 times out of 20. POST waiting for the write lock when its client hangs up at 10 s: carried out once the lock is free; GET answers 404 meanwhile.
