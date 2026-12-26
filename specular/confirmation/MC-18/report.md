# MC-18: Two overlapping first submissions leave the older values on the server

- **Source**: MC (`spec/output/MC_hunt_s6_first_live_bfs.out`, `RecordConverges` violated)
- **Novelty**: NEW. A read-only GitHub search found no issues, and nothing on this mechanism in the 6 closed PRs or the `src/leaderboard` history on all 9 branches.
- **Severity**: Medium, at the low end: it needs a slow link, and usually repairs itself at the next change or app launch.
- **Location**: `src/leaderboard/api.ts:126`, `src/leaderboard/LeaderboardSync.tsx:50`

## Description
For a new player, `submitScore` sends PATCH, gets 404, then sends POST. If the name or totals change while that is still under way, a second submission does the same. The older POST creates the record and the newer one is refused with 400.

Nothing falls back to PATCH. `LeaderboardSync` clears `lastSentRef`, but its effect only runs again when the submission key changes. The server therefore keeps the older values although no request was lost.

**The finding's open condition is settled.** A stock PocketBase v0.40.6 on 127.0.0.1 answered 404 to PATCH on a missing record, and 400 `validation_not_unique` to a second POST with the same id. The production server was not contacted.

## Trigger scenario
1. A new player chooses a name. After the 2 s debounce, PATCH A is sent.
2. About 3 s after choosing the name, the player corrects it or solves a level, so submission B is sent 2 s later.
3. On a slow link, both PATCHes get 404 before A's POST arrives.
4. A's POST creates the record, and B's POST gets 400.

This matches counterexample states 12 to 25.

**How slow the link must be:** with changes 3 s apart, the bug appeared at a 1200 ms round trip but not at 800 ms. It also appeared after a 5 s dead link. There the result depends on which POST arrives first: the level case converged in one run and went stale in the next.

## Developer intent
- `docs/leaderboard-api.md:4-5` promises "one record per player, replaced whenever the player's totals or name change".
- `LeaderboardSync.tsx:53` says "Sent again with the next change; a failed send never retries in a loop". That accepts no retry after a failure, but does not mention a create refused because of the app's own earlier request.
- `tests/leaderboard.test.ts:81` covers a single first submission only.

## Reproduction result
**PASS at Level 1.** The unmodified web build ran in Chromium, driven only through its UI, against the local PocketBase. A TCP relay added delay without dropping or rewriting anything.

- **Level 0** (no delay): converged for both the name and the level case.
- **Command:** `bash repro/test_bugMC-18_run.sh` (exit 0, full output in `repro/test_bugMC-18.log`)

```
#1 MAIN name fixed 3 s later, round trip 1500 ms, app left open: STALE RECORD
     2.25s server got PATCH name=Ana1 tickets=0 today=0 -> 404
     3.81s server got PATCH name=Anna1 tickets=0 today=0 -> 404
     5.26s server got POST  name=Ana1 tickets=0 today=0 -> 200
     5.31s server got POST  name=Anna1 tickets=0 today=0 -> 400
    stored: name=Ana1 tickets=0 today=0 | the app's latest: name=Anna1 tickets=0 today=0
    app left open and online 30s: stored +10s Ana1/0, +20s Ana1/0, +30s Ana1/0; app timers ran (60 beats), new saves sent: 0
    the player's own app shows : ["13. Anna1 (toi), 0"]
    another player's app shows : ["7. Ana1, 0"]
    after closing and reopening the app: stored name=Anna1 tickets=0

#2 MAIN level solved 3 s after choosing a name, round trip 1500 ms: STALE RECORD
     2.25s server got PATCH name=Lou2 tickets=0 today=0 -> 404
     3.80s server got PATCH name=Lou2 tickets=40 today=40 -> 404
     5.25s server got POST  name=Lou2 tickets=0 today=0 -> 200
     5.31s server got POST  name=Lou2 tickets=40 today=40 -> 400
    stored: name=Lou2 tickets=0 today=0 | the app's latest: name=Lou2 tickets=40 today=40
    app left open and online 30s: stored +10s Lou2/0, +20s Lou2/0, +30s Lou2/0; app timers ran (60 beats), new saves sent: 0
    another player's app, "today" board: ["8. Lou2, 0"]
    opened again the next morning: stored day=2026-12-27 tickets=40 today=0
    every value the server ever accepted for 2026-12-26: [0]; earned that day: 40

#12 CONTROL BUILD submissions wait for each other, same as #1: converged
#13 CONTROL BUILD submissions wait for each other, same as #2: converged
RESULT: BUG REPRODUCED (both MAIN runs stale, every control converged)
```

- **Expected:** the stored record equals the app's latest submission.
- **Test corrections:** my first version misjudged which submission was the latest, and a later one read a board before it had loaded. I fixed both and reran everything; the output above is from the final run.
- **Simulated date:** the "next morning" step uses a browser clock set to the next day.

### Checklist
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 1: real UI, real server, link delay only.
2. **Injected state or source patch?** None in the failing runs. Only the control build is patched.
3. **Who observes the wrong outcome?** Another player's leaderboard, `src/screens/LeaderboardScreen.tsx:89`, showed `Ana1` instead of `Anna1`, and 0 tickets today instead of 40.
4. **Is it permanent or masked?**
   - **No automatic repair:** the record stayed wrong for 30 s (15 times the debounce, 3 times the request timeout) with timers running and no new save sent.
   - **What repairs it:** only a new change or an app relaunch, both of which need the player to act.
   - **What can be lost for good:** if the player returns only the next day, that day's tickets never reach that day's board.
   - **Not a mask:** the player's own app shows its local values (`withOwnEntry`), which hides the problem from the player but repairs nothing.

## Recommendation
Allow only one submission at a time in `LeaderboardSync`: wait for the previous one to settle, then send the newest values. The control build did the waiting part and converged in both cases.

Don't simply turn a refused POST into a PATCH with the same body. If the newer POST arrives first, the older submission would then overwrite it.

A limited retry after a failed send would also cover real network failures.

---
