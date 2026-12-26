# MC-18 investigation (evidence)

## Code
- `src/leaderboard/api.ts:126-138` `submitScore`: PATCH the record; only on 404, POST it with the fixed id. Any other failure, including a refused POST, is thrown.
- `src/leaderboard/LeaderboardSync.tsx:46-60`: 2 s debounce per change. The cleanup cancels only the timer, never a request already sent, so two submissions can overlap. On failure `lastSentRef` is cleared (line 55), but the effect depends on `[key]` (line 60), so nothing runs again until the key changes or the component mounts again.
- Call chain: `App.tsx:23` -> `LeaderboardSync` -> `submitScore` -> `fetch`. Reached by every player who has a name.

## Trigger
A new player chooses a name. 2 s later PATCH A is sent. The name or totals change at least 2 s after the first change, and B is sent before A's POST reaches the server. Both PATCHes get 404, A's POST creates the record, B's POST gets 400.

## Safeguards seen
- Debounce: merges changes less than 2 s apart only.
- Next change of name, totals or date, or an app relaunch: sends again and repairs the record. Needs a new player action.
- `withOwnEntry` (`LeaderboardScreen.tsx:49`): the player's own app shows local values, so the player cannot see the stale record. It does not repair anything.
- If B's POST arrives before A's, the record ends up right.

## Server behaviour (the finding's open condition)
Checked with a stock PocketBase v0.40.6 on 127.0.0.1, collection as in docs/leaderboard-api.md:
PATCH missing record -> 404; POST new id -> 200; POST same id -> 400 `validation_not_unique`. The production server was not contacted.

## Developer knowledge
- `docs/leaderboard-api.md:5`: "one record per player, replaced whenever the player's totals or name change".
- `api.ts:110-113`: "Saves the player's record, replacing the previous values".
- `LeaderboardSync.tsx:53`: "Sent again with the next change; a failed send never retries in a loop." Accepts no retry after a failure; says nothing about a create refused because of the app's own earlier request.
- `tests/leaderboard.test.ts:81` covers one first submission only. No test has two.
- Commit 6bd742d replaced one atomic PUT with PATCH then POST; its message does not mention overlap.

## Known status
Read-only GitHub search, 2026-12-26: 0 issues, 6 PRs (all closed, latest 2026-11-08; bodies and comments read), history of `src/leaderboard` on all 9 branches. No report or fix of this mechanism. PR 1 says it was "Not tested against the real leaderboard server".
