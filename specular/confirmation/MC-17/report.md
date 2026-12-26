# MC-17: A failed score submission is not sent again until something changes

- **Source**: MC (real counterexample, `spec/output/MC_hunt_s6_failure_live_bfs.out`, `RecordConverges` violated)
- **Novelty**: NEW. I searched GitHub on 2026-12-26: 0 issues, 6 merged PRs, no comments, and none describe this. `LeaderboardSync.tsx` has a single commit (2cbbbd9) and is identical on `main` and every branch that has it. The branch pushed today, `claude/youthful-dirac-8n4qj6`, is this run's own upload, not an earlier report.
- **Severity**: Medium
- **Location**: src/leaderboard/LeaderboardSync.tsx:52
- **Reproduction test**: `repro/test_bugMC-17_run.sh jest` and `repro/test_bugMC-17_run.sh browser`, **Level 0** (no source change, no injected state)

## Description
`LeaderboardSync` sends the player's record once, 2 seconds after a change. If that request fails, the handler (lines 52-57) only resets `lastSentRef`. That causes no render and the effect depends on `[key]` alone, so it never runs again, and nothing else retries.

- **Other players** keep seeing the old name or total.
- **The player** sees the right value on their own screen, because `withOwnEntry` fills in their row locally. Nothing tells them the send failed.

## Trigger scenario
1. Ann, who has a leaderboard name, solves the daily puzzle or renames herself.
2. The single request fails: offline, dropped connection, 503, or no answer within 10 seconds.
3. The network works again, and Ann makes no other ranked change.

This matches counterexample states 7 (`SetPlayerName`), 11 (`EffSubmit`), 12 (`TimerFires`), 13 (`NetworkFails`) and 14 (stuttering).

## Developer intent
- **Deliberate in part:** the comment at line 53 says "Sent again with the next change; a failed send never retries in a loop."
- **But the component's stated job** (lines 13-15) is that it "keeps the player's leaderboard record up to date". The target guidance also expects the record to converge once the network is stable.
- **Not documented or tested:** neither the docs nor the tests say a board may stay out of date. No test renders `LeaderboardSync`.
- The comment explains why there is no retry loop. It does not remove the effect on other players.

## Reproduction result
**PASS (bug triggered).** Both runs report `source: cef8782…, changed files under src/ and App.tsx: 0`.

**Browser:** the exported web app in Chrome with two separate players and nothing in the app mocked. The server is a local stand-in for PocketBase that never fails; the only fault is Ann being offline for about 6 seconds.
```
  18.0 s  Ann goes offline (navigator.onLine = false)
  19.4 s  Ann solves the daily puzzle; it is saved on her device
  21.3 s  Ann's browser: PATCH {"name":"Ann",...,"tickets":105,"dayTickets":105} failed, net::ERR_INTERNET_DISCONNECTED
  23.9 s  Ann is online again (navigator.onLine = true, "online" events: 1); failed so far: PATCH
 113.9 s  91 s later: 0 saves reached the server, page timers ran 90 times
 116.7 s  Ann opens the Today board and reads: 1. Ann (toi), 105 | 2. Lou, 0
 123.4 s  Lou opens the Today board and reads: 1. Ann, 0 | 2. Lou (toi), 0
 125.5 s  server: PATCH {"name":"Ann",...,"tickets":105,"dayTickets":105} -> 200
 125.9 s  control: Ann reloads the page
 132.6 s  Lou opens the Today board and reads: 1. Ann, 105 | 2. Lou (toi), 0
```
The bug shows at 113.9 s (nothing sent) and 123.4 s (Lou sees 0). Lou should have read 105 within seconds of 23.9 s.

**Jest:** the real `<App />` over real HTTP, with native modules and the clock replaced.
```
2026-11-02 20:00:07  12 h later, app open all the time: saves sent = 1, others see Lou=10,Ann=0
2026-11-02 09:01:40  sound setting changed, app away for 1 h and back: saves sent = 1, others see Lou=10,Ann=0
2026-11-02 23:59:00  others see on the Today board: Lou=10,Ann=0
2026-11-03 08:00:05  record after the next day's launch: {"name":"Ann","day":"2026-11-03",...,"tickets":105,"dayTickets":0}
  ✓ BUG (counterexample): rename, one save fails (connection dropped), the old name stays for 12 hours of play time
  ✓ BUG (counterexample): rename, one save fails (503), the old name stays for 12 hours of play time
  ✓ BUG (counterexample): rename, one save fails (no answer), the old name stays for 12 hours of play time
  ✓ BUG: nothing the app notices makes it try again, not even its own successful requests to the server
  ✓ BUG: the tickets of the day never reach the Today board; the next launch sends the next day
  ✓ BUG: a new player whose first save fails is on no board at all
  ✓ CONTROL: with no failure the same steps reach the server in 2 seconds
  ✓ CONTROL: after the failure the sender still works, a later ranked change repairs the record
  ✓ CONTROL: a new launch on the same day repairs the record
Tests:       9 passed, 9 total
```
**Liveness:** the network came back and stayed up, and timers kept running. The wait was 12 hours of app time, against a 2-second send delay and a 10-second timeout. In the same session, a new rename was then sent within about 2 seconds.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** **Yes**, Level 0.
2. **Injected pre-condition?** None. The only fault is one failed request, which is counterexample state 13.
3. **Who observes the wrong outcome?** Every other player's leaderboard, through `fetchLeaderboard` at `src/screens/LeaderboardScreen.tsx:89`. Lou's screen shows it.
4. **Permanent or later masked?**
   - **No automatic recovery:** the `online` event, returning to the foreground, a settings change and opening the leaderboard all send nothing.
   - **What repairs it:** a later ranked change or name change, or relaunching the app. If the player does neither, the record stays wrong.
   - **What is never repaired:** the Today board, if the next launch is on another day. The record holds one day only, so the missed total is overwritten.

## Recommendation
Retry a failed send with a growing delay: 15 seconds, doubling up to 10 minutes, cancelled when `key` changes. This still avoids the tight loop the comment warns about.

I tried this in a temporary clone (`confirmation/MC-17/suggested-fix.patch`). The record converged after each injected fault, and the typecheck is clean. As expected, all six BUG tests then fail, plus the one CONTROL that also asserts "only one save was sent".

Two optional additions, neither tested:
- Also retry on return to the foreground.
- Stop retrying on 4xx answers other than 408 and 429.

One gap remains: if the app is closed before a retry succeeds and next opened on another day, that day's Today total is still lost.

**Process note:** early on I opened MC-14's run script and part of its test while looking for a working recipe, before applying the "do not read other findings" rule. I used nothing from its conclusions. `issue.json` is written and validates.

---
