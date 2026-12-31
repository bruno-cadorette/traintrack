# MC-27: A removal answered after the activity was recreated lets the old provider overwrite newer progress

- **Source**: MC (`spec/output/Update_s6_old_provider_kept_bfs.out`, `AcknowledgedIsKept` violated)
- **Novelty**: NEW. The repository has 8 merged pull requests and no issues, and none reports this. PR 8 introduced the code. The nearest earlier Specular result, MC-7, has a different mechanism: a remount that reads storage before a waiting write lands.
- **Status**: REPRODUCED
- **Severity**: I suggest Medium (the finding says High). The loss is silent and can be permanent, but it needs several events to line up.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:92`, through `src/state/ProgressProvider.tsx:332-356` and `:239-259`

## Description
`deliver()` calls `markLeaderboardRemoved()` once the removal is answered, without checking that its component is still mounted. The unmounted provider then applies the change to its own old document and passes it to the write queue it shares with the new provider. Stored progress goes back to its state before the activity was recreated. The screen still shows the newer progress and no error appears.

## Trigger scenario
1. A player who is on the leaderboard clears their name. Two seconds later the removal starts: a GET, then a PATCH, each allowed up to 10 s.
2. While a request is under way, Android recreates the activity, for example after a text-size, display-size or language change.
3. The new provider loads the save. The player wins a level, and the win is stored.
4. The old removal is answered, and the old document is written over the win.
5. The app closes before anything else is saved. At the next start the win is gone.

**Reachability of step 2:** this comes from library sources, not a device run. Expo's manifest template does not list `fontScale`, `density` or `locale` in `configChanges`. React Native stops the surface but keeps the JavaScript runtime and its open requests.

## Developer intent
No comment, document or test covers this case. The code does intend progress to survive a reopen: see `progressStorage.ts:649` and the test "finds a change again when the app is reopened before it is written". Commit 352be9e introduced the defect. The previous version sent no removal and called no provider function after a request.

## Reproduction result
**PASS at level 1 (timing only).**
- **Level 0:** with ordinary 300 ms round trips, the bug did not trigger.
- **Level 1:** the real `<App />` was driven through its own buttons, against a stub server that follows the documented revision rule. The test controls the answer delays and performs the unmount and mount.

Command: `repro/test_bugMC-27_run.sh <checkout> lost test_bugMC-27_app_win_lost.test.tsx`

```
    20.6s  server: PATCH handled -> 200, answer under way for 9500 ms
    21.1s  --- Android recreates the activity (same JavaScript runtime) ---
    23.0s  tap Indice
    23.0s    disk <- won=["campaign-01"] stars={"campaign-01":2} draft=no removalPending=true
    23.7s  the winning move is stored: won=["campaign-01"] stars={"campaign-01":2} draft=no removalPending=true
    24.2s    disk <- won=["campaign-01"] stars={"campaign-01":2} draft=no removalPending=false
    30.1s  server: PATCH answer reaches the phone
    30.1s    disk <- won=[] stars={} draft=yes removalPending=false
    35.7s  app closed by the player; an error was shown: false
    36.2s  NEXT START: the campaign button says "0 / 250 stations visitées"; won=[] stars={} draft=yes removalPending=false
    96.2s  one minute later: "0 / 250 stations visitées"
```

The decisive lines are 30.1s and NEXT START, where the button should say "1 / 250".

| Whole-app run | Next start |
|---|---|
| New version, activity recreated | **0 / 250** |
| New version, not recreated | 1 / 250 |
| Previous version e2d8cde, same taps | 1 / 250 |
| New version with the candidate fix | 1 / 250 |

A second test runs only the provider and `LeaderboardSync`. It includes the counterexample's order:

```
    3000 ms  sound turned off: told saved=true, storage says sound=false
    4250 ms  old removal answered: storage says sound=true, screen says sound=false, error=null
   64250 ms  left open for a minute (its own removal is answered meanwhile): storage says sound=false
[a waiting write is replaced]
    5100 ms  told: sound=true win=true; storage: won=[]; writes holding the win so far: 0
[an imported save is replaced by the old progress]
    4250 ms  import told saved=true; after the old answer storage holds 0 won levels
```

It also measures how long storage stays wrong if the player changes nothing more:

```
  activity recreated after:      0.2 s |     1.5 s |     3.5 s |     6.0 s
same delay for all requests
  round trip   300 ms |        ok |        ok |        ok |        ok
  round trip  1000 ms |     2.3 s |        ok |        ok |        ok
  round trip  4000 ms |    25.3 s |    26.6 s |     5.5 s |     8.1 s
  round trip  9500 ms |    36.3 s |    37.5 s |    39.5 s |    42.0 s
only the old PATCH answer is slow
  old answer  3000 ms |  for good |     0.7 s |        ok |        ok
  old answer  9500 ms |  for good |  for good |  for good |  for good
```

**Match with the counterexample:** same invariant, code path and order. A removal is sent, the activity is recreated, a change is acknowledged, the old answer arrives, and the old document is written.

### Checklist
1. **Level 0 or 1 alone?** Yes, level 1. It uses the real interface with timing help only.
2. **Injected state?** None in the whole-app run. The provider tests start from the save that `setPlayerName('')` leaves for a player who has an id.
3. **Who sees the wrong outcome?** The player. At the next start, `read()` (`ProgressProvider.tsx:266-295`) loads the old document and the home screen shows "0 / 250".
4. **Permanent or masked?** Neither repair below is guaranteed:
   - Any later change saves the full document again.
   - The new provider's own removal also does, but only if it is answered after the old one.
   - The loss is permanent if the app closes first. With the slow old answer, the new removal had already finished and nothing else repaired the storage.

## Recommendation
In `LeaderboardSync`, call `markLeaderboardRemoved()` only while the component is still mounted. The new provider sends its own removal anyway, and repeating it is harmless.

I tested this as `confirmation/MC-27/candidate-fix.patch`. All the reproduction tests then keep the progress, the 36 related existing tests pass, and so does the type check. Avoid blocking every `update()` on an unmounted provider, because `useGame` saves the current draft while it unmounts. A regression test should recreate the provider during a removal.

**Files:** the full output is in `repro/test_bugMC-27.log`, and `issue.json` validates. While looking for the test-run pattern I opened part of MC-24's reproduction script, which was outside my scope. I used only its general approach to launching and driving the app, and nothing about that finding affected this verdict.
