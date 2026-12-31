# MC-23: A message equal to the last settled one is not sent while another is under way

- **Status**: REPRODUCED
- **Source**: MC (counterexample `spec/output/Update_s6_names_bfs.out`, invariant `BelievedCurrentIsCurrent`)
- **Novelty**: NEW. I searched all 8 upstream issues/PRs (open and closed), the text and comments of PRs #7 and #8, and the file on every branch. Nothing reports this mechanism. The earlier record MC-16 has the same invariant but a different cause.
- **Severity**: High (as filed)
- **Location**: `src/leaderboard/LeaderboardSync.tsx:76`
- **Reproduction test**: `repro/test_bugMC-23_settled_message_skipped.test.tsx`, run by `repro/test_bugMC-23_run.sh`; output in `repro/test_bugMC-23.log`
- **Escalation level**: 0

## Description
The send effect of `LeaderboardSync` returns without scheduling anything when the new message equals `settledKeyRef.current` (line 76). That ref names the last message the server took. While another delivery is under way, or after one whose answer was lost, the server may already hold something else.

When the other delivery lands, the ref changes but the effect does not run again. The record keeps the wrong name, or the emptied totals, and the game has nothing left to send.

This is a regression from the update. The previous version (e2d8cde) handles the same name changes correctly.

## Trigger scenario
1. Ann's record is settled on the server.
2. She changes her name to "Lou" in the settings. The send starts 2 s later.
3. While it is under way, she changes the name back to "Ann". The effect finds "Ann" already settled and returns.
4. "Lou" lands on the server, and nothing is sent afterwards.

Three other orders go through the same early return:
- **Name cleared, then typed again:** the player disappears from the boards. This is the model's counterexample.
- **Name typed, then cleared again:** a player who left stays listed.
- **"Lou" stored but its answer lost:** going back to "Ann" sends nothing, even with no request under way.

The window lasts from the start of the send to its last answer. A send is a GET and a PATCH, each limited to 10 s.

## Developer intent
- The comment at lines 107-108 says that whatever changed while waiting "has replaced this message with the newest one", so the newest message is meant to win.
- `docs/leaderboard-api.md` says the record is replaced whenever the name or totals change, and that a player who clears their name is taken off the boards.
- The existing test covers A, B, C during a send, but never a return to A.
- No comment, document or test accepts the behaviour found here.

## Reproduction result
**PASS: bug triggered.** The test runs the whole `<App />` and only types in the name field. No code in `src/` is mocked or changed. `fetch` is replaced by an in-memory server that follows `docs/leaderboard-api.md`, with a set answer time.

Command: `repro/test_bugMC-23_run.sh new fixed old` (exit 0). Output for ed7b97c:

```
[level 0: name A, B, A at several delays, for several answer times]
  answer time 0 ms: the record always ends as "Ann"
  answer time 100 ms: record keeps "Lou" when "Ann" comes back 2000, 2100 ms after (2 of 15 delays)
  answer time 1000 ms: record keeps "Lou" when "Ann" comes back 2000, 2100, 2200, 2500, 3000 ms after (5 of 15 delays)
  answer time 3000 ms: record keeps "Lou" when "Ann" comes back 2000, 2100, 2200, 2500, 3000, 4000, 5000, 6000, 7000, 7900 ms after (10 of 15 delays)

[name A, B, A while B is being sent: the other players keep seeing B]
  Ann -> Lou, then back to Ann 2.5 s later (answer time 1 s)
    t=3.5s GET -> 404
    t=4.5s POST name="Ann" stars=3 -> 200
    t=8.5s GET -> 200
    t=9.5s PATCH name="Lou" stars=3 -> 200
  requests in the next 6 hours, 6 returns to the game: 0
  record=Lou/3  Ann's screen=["1. Ann (toi), 3"]  Bob's screen=["1. Lou, 3"]

[counterexample: name cleared, then typed again while the removal is being sent]
  Ann -> (empty), then Ann again 3.6 s later (answer time 1 s)
    t=3.5s GET -> 404
    t=4.5s POST name="Ann" stars=3 -> 200
    t=8.5s GET -> 200
    t=9.5s PATCH name="-" stars=0 -> 200
  requests in the next 6 hours, 6 returns to the game: 0
  record=-/0  Ann's screen=["1. Ann (toi), 3"]  Bob's screen=[]
  after a new launch
    t=21696.1s GET -> 200
    t=21697.1s PATCH name="Ann" stars=3 -> 200
  record=Ann/3

[name cleared, typed and cleared again: the player who left stays listed]
  Ann typed again, cleared 2.5 s later (answer time 1 s)
    t=28.5s GET -> 200
    t=29.5s PATCH name="Ann" stars=3 -> 200
  requests in the next 26 hours (one midnight), 26 returns to the game: 0
  record=Ann/3  Bob's screen=["1. Ann, 3"]

[B reached the server but its answer was lost: going back to A sends nothing]
    t=6.3s PATCH name="Lou" stars=3 -> 200
    (the answer to this PATCH is lost)
  requests in the next 6 hours, 6 returns to the game: 0
  record=Lou/3

Tests:       6 passed, 6 total
```

The lines that show the bug are the `requests in the next … : 0` lines followed by the wrong `record=`. The correct result is `Ann/3`, or `-/0` for the player who left.

| Version | Result |
|---|---|
| ed7b97c | wrong record in all four orders |
| ed7b97c + the one-line fix below | correct in all four (6 of 6 tests pass) |
| e2d8cde (before the update) | correct in the two orders it supports; the other two were skipped |

The order of events matches the counterexample: settled, cleared, removal carried out by the server, name typed again and skipped, then the removal settles.

## Checklist
1. **Did Level 0 or 1 alone trigger it?** **Yes**, Level 0. The player uses the real settings dialog and the server takes 100 ms or more to answer. The lost-answer case adds one ordinary network failure.
2. **Injected state?** None, and no source patch. The one-line change is only in the `fixed` control.
3. **Which real consumer sees the wrong outcome?** Another player's leaderboard: `src/screens/LeaderboardScreen.tsx:88` shows the rows returned by `fetchLeaderboard` (`src/leaderboard/api.ts:319`). Ann cannot notice, because her own screen shows her local row (lines 82-90).
4. **Permanent, or resolved later?** Nothing corrects it on its own while the message stays the same: no retry, no resend on returning to the game.
   - **Named player:** it lasts until the name or totals change, a new day begins with the game open, or the game is relaunched. I tested only the relaunch; the others follow from what the message contains.
   - **Player who left:** the message holds only the player id, so new days and wins do not help. It lasts until a relaunch or another name.
   - If the player does not open the game again, the wrong record stays.

## Recommendation
Forget the settled message as soon as a delivery starts, because until its answer arrives nobody knows what the server holds:

```ts
const deliver = async () => {
  // Until the answer, nobody knows what the server holds.
  settledKeyRef.current = null;
  try {
```

A message that comes back is then scheduled, waits for the send under way, and is sent. Removing only the comparison at line 76 would not cover the lost answer, because `send` makes the same comparison at line 110.

Add tests to `tests/LeaderboardSync.test.tsx` for A, B, A during a send and after a lost answer, and for a name cleared and typed again.
