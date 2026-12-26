# MC-16 investigation (evidence)

Source revision: cef8782 (e2d8cde plus the localhost leaderboard address).

## Code audit
- `src/leaderboard/LeaderboardSync.tsx:46-60`: every change of `key` (name, day, stars, levels, tickets, dayTickets)
  arms a 2 s timer. When it fires, `lastSentRef.current = key` is set **before** the request (`:51`) and
  `submitScore` is started without waiting for, or cancelling, an earlier one (`:52`). The effect's cleanup clears
  only the timer. The `catch` (`:52-57`) resets `lastSentRef` only if it still holds the failed key, so the outcome
  of an overtaken request is ignored. Success is not looked at either.
- `src/leaderboard/api.ts:114-139`: unconditional `PATCH` of the whole record; on 404, `POST`. The body has no
  sequence number or time, so the server cannot tell which of two submissions is newer: the last one handled wins.
- `src/leaderboard/api.ts:52-72`: 10 s client timeout by `AbortController`. Aborting does not take back a request
  that is already on its way.
- Call chain: `App.tsx:23` mounts `LeaderboardSync` for the whole session -> `submitScore` -> `fetch`. The key
  changes through `completeCampaign`, `completeDaily`, ... (`ProgressProvider.tsx`) and `setPlayerName`
  (`SettingsDialog.tsx:139`). Reached in normal play by any player who has chosen a name.
- Server: the update rule is empty in `docs/leaderboard-api.md`; PocketBase 0.40.6 finishes the update of a request
  whose client is gone (observed in scenario `late`).

## Safeguards looked for
- The 2 s debounce only merges changes less than 2 s apart; it does not order requests.
- No retry timer, no `AppState` listener, no read-back of the record.
- A new launch starts with `lastSentRef = null` and sends the current key; any later ranked change also sends the
  full record. Both repair the record, both need the player to act.
- `LeaderboardScreen.withOwnEntry` (`:49-55`) replaces the player's own row by local values, so the player sees
  the right name and totals while everyone else sees the old ones. It hides the problem from the one person who
  could repair it; it does not protect the other players.

## Trigger scenario
1. A player with a name wins level 1. Two seconds later submission A leaves; the connection drops for ~4 s.
2. The player wins level 2; the connection is back; submission B leaves on another connection and is stored.
3. A's packets are retransmitted (TCP back-off) and A is stored over B.
4. `lastSentRef` holds B's key: nothing is sent again.

## Developer knowledge
- `LeaderboardSync.tsx:11-14`: "Keeps the player's leaderboard record up to date".
- `LeaderboardSync.tsx:53`: "Sent again with the next change; a failed send never retries in a loop." This accepts
  that a *failed* send waits for the next change. Here the newest send succeeded.
- `api.ts:110-113`: "Saves the player's record, replacing the previous values".
- `docs/leaderboard-api.md`: "replaced whenever the player's totals or name change"; "at most once every couple of
  seconds". Lack of authentication is documented as accepted; request order is not mentioned.
- `git blame`: all from 2cbbbd9 (2026-11-06); no message mentions overlapping or late requests. No TODO/FIXME.
- `tests/leaderboard.test.ts` tests single calls of `submitScore`; nothing tests `LeaderboardSync`.

## Known status
- Upstream (bruno-cadorette/traintrack, REST API, read-only): no issue at all; 6 pull requests, all merged, none
  about this; no comments. No commit on main or on the unmerged branches changes `src/leaderboard`.
- Branch `claude/youthful-dirac-8n4qj6` (91acbf7, 2026-12-26) holds a copy of this same Specular run's ledger
  (identical file). It is this run's own candidate list, not an earlier report, and has no MC-16 confirmation.
- `specular findings lookup`: no earlier record.

## Reproduction
`repro/test_bugMC-16_run.sh`, log in `repro/test_bugMC-16.log`. Level 0 (`control`): no violation. Level 1 (`wins`,
`name`, `late`): violated in each. Limits: plain HTTP/1.1 to a local server. Over HTTP/2 two requests usually share
one TCP connection, which keeps their order through an outage; then a slow hop or server (`late`) or a change of
connection is needed. The production server was not contacted, so its protocol is unknown.
