# MC-16: An older score submission can win while the client believes the newest was sent

- **Source**: MC
- **Novelty**: NEW
- **Severity**: High as filed. I would argue for Medium, because the player's next ranked change or app launch repairs the record.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:51` (also `src/leaderboard/api.ts:114`, `src/leaderboard/api.ts:60`)
- **Reproduction test**: `repro/test_bugMC-16_run.sh`, which runs `repro/test_bugMC-16_older_submission_wins.mjs`. The highest level needed was Level 1.
- **Persistent record**: `confirmation/MC-16/issue.json` (validated)

**Novelty search:** the upstream repository has no issues and no comments. None of its 6 merged pull requests covers this, and no commit on `main` or an unmerged branch touches `src/leaderboard` for it. One unmerged branch holds a copy of this same run's candidate ledger; I did not count that as an earlier report.

## Description

`LeaderboardSync` marks a submission as sent (`lastSentRef.current = key`, line 51) before the request leaves. It then starts the request without waiting for an earlier one. The request says nothing about its age, so the server keeps whichever one it handles last.

If an older request arrives after a newer one, the old name and totals replace the new ones. The app still holds the newer key, so it sends nothing more. Other players see the old values. The player does not, because the leaderboard screen replaces their own row with local values (`src/screens/LeaderboardScreen.tsx:49`).

## Trigger scenario

1. A named player wins level 1. Two seconds later the app sends submission A, just as the connection drops for about 4 seconds.
2. The player wins level 2. The connection returns, and submission B goes out on another connection and is stored.
3. A's packets are retransmitted, and A is stored over B. Both requests get a 200.
4. Nothing is sent again until the next ranked change or app launch.

The same happens if A is held up for longer than the app's 10 s timeout: the app gives up on A, but the server still applies it when it arrives.

## Developer intent

- **Stated goal:** the component "Keeps the player's leaderboard record up to date" (`LeaderboardSync.tsx:12`).
- **Accepted limit:** the comment at line 53 accepts that a *failed* send waits for the next change. Here the newest send succeeded, so that does not cover this case.
- **Not mentioned:** `docs/leaderboard-api.md` accepts the lack of authentication but says nothing about request order. No existing test covers `LeaderboardSync`.

## Reproduction result

PASS (bug triggered). The test drives the unmodified web build in Chromium through its real buttons and board, against a real PocketBase 0.40.6 server. Everything runs in a private network namespace, so the live leaderboard was never contacted.

| Level | Scenario | Final server record |
|---|---|---|
| 0 | `control`: two wins, healthy network | Newest (correct) |
| 1 | `wins`: about 4 s of dropped packets | **Older totals** |
| 1 | `name`: same outage, two name changes (the counterexample's steps) | **Older name** |
| 1 | `late`: first request held 12 s, past the app's timeout | **Older totals** |

Command: `repro/test_bugMC-16_run.sh` (exit 0). Output of `wins`, from the first win on:

```
[wins]   5.46s  player: level 1 solved
[wins]   6.97s  -- connection lost (packets to and from the server are dropped)
[wins]   7.36s  app  -> #3 PATCH name=Ann stars=3 levels=1 tickets=50 dayTickets=50
[wins]   9.42s  player: level 2 solved
[wins]  10.96s  -- connection back
[wins]  11.40s  app  -> #4 PATCH name=Ann stars=6 levels=2 tickets=80 dayTickets=80
[wins]  11.40s  app  <- #4 200
[wins]  11.41s  server record: name=Ann stars=6 levels=2 tickets=80 dayTickets=80
[wins]  13.84s  app  <- #3 200
[wins]  13.84s  everything is answered; waiting 15 s more in the running app
[wins]  13.84s  server record: name=Ann stars=3 levels=1 tickets=50 dayTickets=50
[wins]  28.84s  submissions sent during the wait: 0
[wins]  28.84s  newest state the app sent : name=Ann stars=6 levels=2 tickets=80 dayTickets=80 (answer: 200)
[wins]  28.84s  server record             : name=Ann stars=3 levels=1 tickets=50 dayTickets=50
[wins]  30.53s  another player's screen   : {"stars":"1. Ann, 3","levels":"1. Ann, 1","tickets":"1. Ann, 50","dayTickets":"1. Ann, 50"}
[wins]  32.70s  app  -> #5 PATCH name=Ann stars=6 levels=2 tickets=80 dayTickets=80
[wins]  32.70s  app  <- #5 200
[wins]  32.70s  server record: name=Ann stars=6 levels=2 tickets=80 dayTickets=80
[wins]  33.42s  after closing and reopening the app the record is the newest again
[wins]  33.42s  RESULT OLDER SUBMISSION WON
```

From `name`, the two screens at the same moment:

```
[name]  29.68s  another player's screen   : {"stars":"1. Anna, 0","levels":"1. Anna, 0","tickets":"1. Anna, 0","dayTickets":"1. Anna, 0"}
[name]  30.93s  the player's own screen   : {"stars":"1. Bob (toi), 0","levels":"1. Bob (toi), 0","tickets":"1. Bob (toi), 0","dayTickets":"1. Bob (toi), 0"}
```

This matches the counterexample: the timer fires for the older key and then the newer one, the server handles them in reverse, and `BelievedCurrentIsCurrent` fails. The full log is `repro/test_bugMC-16.log`.

**Limits**
- **Outage timing:** the outage has to end between two retransmissions of the older request. In my first `name` run it ended slightly too early and the order was kept, so I lengthened the outage.
- **HTTP version:** the test uses plain HTTP/1.1. Over HTTP/2, both requests usually share one connection, which keeps their order through an outage. A slow hop, a slow server or a change of connection would then be needed. I don't know which protocol production uses.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, at Level 1. Only network timing was changed; the app, browser and server were not.
2. **Injected state?** Not applicable; no state injection or source patch was used.
3. **Which real consumer sees the wrong outcome?** `src/screens/LeaderboardScreen.tsx:89` on another player's device, shown on all four boards.
4. **Is the bad state permanent?**
   - No automatic mechanism repairs it: nothing was sent in 15 s of waiting, longer than the 2 s send delay plus the 10 s timeout.
   - It lasts until the player's next ranked change or launch, both of which depend on the player.
   - If the player does not come back that day, the "Today" board stays wrong for the rest of that day.
   - The local row on the player's own screen hides the problem from them but does not correct the record.

## Recommendation

Let the server refuse older submissions:
- **App:** send an increasing `rev` with each record. The trial patch, `repro/test_bugMC-16_fix.patch`, uses `Date.now()`.
- **Server:** add a `rev` number field to the collection and the update rule `@request.body.rev > rev`.

With both in place, all four scenarios ended with the newest record. The type check passes, but two tests in `tests/leaderboard.test.ts` fail because they compare the exact request body, so they need updating.

Before adopting it:
- Installed versions that don't send `rev` would be refused under this rule, so it needs an exception or a staged rollout.
- `Date.now()` can go backwards if the player changes the clock; a counter saved with the progress avoids that.
- Sending one request at a time in the app is not enough alone: it does not cover `late`, where the app has already given up on the older request.

---
