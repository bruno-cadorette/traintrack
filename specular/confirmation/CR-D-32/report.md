# CR-D-32: A stalled response body leaves the leaderboard loading without end

- **Source**: Code Review
- **Novelty**: NEW. A read-only GitHub search on 2026-12-26 found no report or fix of this mechanism. It covered 0 issues, merged PRs #1–#6 with their comments, commits on main, and commit titles on the other branches. One unmerged branch, `claude/youthful-dirac-8n4qj6`, publishes this Specular run's own output. I did not open it or count it as a prior report.
- **Severity**: Low in my assessment (filed as Medium). No progress is lost, the trigger is an uncommon network stall, and changing tabs gets the player out.
- **Location**: `src/leaderboard/api.ts:77` (timer cleared), `src/leaderboard/api.ts:193` (body read with no limit)

## Description
`request` limits each call to 10 s, but it clears that timer as soon as `fetch` resolves, which happens when the headers arrive. `fetchLeaderboard` then awaits `response.json()` with no time limit.

If the body stalls, the promise never settles and `LeaderboardScreen` stays in its loading state. The Retry button exists only in the error state, so the player never gets one.

## Trigger scenario
1. The player opens the leaderboard from the home screen.
2. The first TCP segment arrives, with the headers and the start of the roughly 3 kB JSON.
3. The rest of the body never arrives, and the connection stays open.
4. After 5 s the text changes to "Le serveur met du temps à répondre…". Nothing changes after that, even once the network is healthy again.

## Developer intent
- **Intended outcome:** the 10 s limit and the "Impossible de joindre le classement." / "Réessayer" strings show that an unanswered request should end in an error with Retry.
- **Nearest comment:** `LeaderboardScreen.tsx:56` says "say the server is slow (the request keeps going)". That fits the wait between 5 s and the 10 s limit, not an unlimited one.
- **Other sources:** commit messages, docs and tests say nothing about a stalled body. The existing tests mock `json()` as immediate.

## Reproduction result
**PASS at Level 0.** I ran the unmodified web export in Chrome 159, driven only by clicks. The origin always sent a complete, valid answer. A TCP relay delivered only the first 1460 bytes of the first "stars" reply and passed every later request through.

Command: `repro/test_bugCR-D-32_run.sh`. Excerpt from `repro/test_bugCR-D-32.log`:

```
[  1.5s] stall           relay: stars request, mode=stall, 1460 bytes delivered
[  1.6s] stall           browser: response headers received, status 200
[  1.6s] stall           screen (+0.0s): {"state":"loading","retry":false,"rows":0}
[  6.7s] stall           screen (+5.1s): {"state":"slow","retry":false,"rows":0}
[ 11.5s] noheaders       screen (+9.9s): {"state":"error","retry":true,"rows":0}
[ 12.1s] fixed-stall     screen (+10.1s): {"state":"error","retry":true,"rows":0}
[ 13.9s] fixed-stall     player presses Retry: {"state":"ready","retry":false,"rows":50}
[ 24.0s] stall-30min     page clock moved on by 30 min 12 s: {"state":"slow","retry":false,"rows":0}
[ 46.7s] stall           after 45.1s, page timer ticks 45; same GET from this page now: {"items":50,"ms":7}; screen: {"state":"slow","retry":false,"rows":0}
[ 48.3s] stall           player presses another tab: {"state":"ready","retry":false,"rows":50}

yes  BUG  body stalled: still loading, no Retry, 45 s after opening
yes  BUG  ...it never reached error or ready
yes       ...while page timers ran and the same GET worked
yes  BUG  body stalled: still loading after 30 min of page clock
yes       another tab sends a new request and works
yes  CTRL no headers: error with Retry at the 10 s limit
yes  CTRL no headers: Retry then loads the board
yes  CTRL healthy network: board shown
yes  FIX  body stalled: error with Retry at the 10 s limit
yes  FIX  body stalled: Retry then loads the board
yes  FIX  healthy network: board shown

RESULT: bug triggered, controls and fix behave as expected
```

- **What shows the bug:** the `stall` line at 46.7 s. The screen still waits while the same request from the same page returns 50 entries in 7 ms.
- **Expected:** an error with Retry at about 10 s, as the `noheaders` control shows.

**Limits of the evidence**
- The real wait was 45 s. The 30 minutes were simulated by advancing the page's clock.
- "Without end" assumes the connection stays open. If it closes or errors, the browser ends the wait.
- iOS and Android were not run. Expo 57's native `fetch` source also resolves on headers and sets no timeout, so they are probably affected.

**Checklist**
1. **Level 0 or 1 alone?** Yes, Level 0. The stall is a network fault outside the app.
2. **Injected state?** Not applicable: no state injection and no source patch.
3. **Real consumer:** `src/screens/LeaderboardScreen.tsx:89-100` waits on the promise, and `:113-119` renders the loading text with no Retry.
4. **Permanent or masked?** Nothing in the app resolved it during the test. The slow-server timer only changes the text. The player has to change tabs or reopen the screen, and nothing on screen says so.

## Recommendation
Keep the 10 s limit running until the body has been read. `repro/test_bugCR-D-32_fix.patch` does this by racing the whole exchange against the timer. With the patch, the browser scenarios above, the typecheck and `tests/leaderboard.test.ts` (10 tests) pass; I did not run the full test suite. The patch is not applied to the source.

Moving `clearTimeout` alone may not be enough on iOS, where Expo's body read appears to wait only for completion and may ignore an abort. It would also help to abort the request when the tab changes or the screen closes, because the stalled connection currently stays open.

---
