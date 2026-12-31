# MC-30: A delivery that outlives its component overwrites the newer leaderboard record with an older name

- **Status**: REPRODUCED
- **Source**: MC (`spec/output/Update_s6_old_delivery_bfs.out`, `CurrentPastKnown` violated, 25 states)
- **Novelty**: NEW. On 2026-12-28 I searched the upstream repository: 0 issues, 8 merged PRs (#8 is this update) and no comments. None describes this mechanism.
  - The closest earlier record is MC-16 in the git history. It has the same symptom but a different cause: sends were not ordered at all and carried no revision. This update replaced that code.
- **Severity**: Medium, as filed. The timing window is narrow, but one variant never repairs itself.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:73` (also `:104-113`, `:122-126`, and `src/leaderboard/api.ts:223-258`)
- **Reproduction test**: `repro/test_bugMC-30_run.sh`, which runs `repro/test_bugMC-30_old_delivery_after_remount.test.tsx`. Level 1 was enough.

## Description

`LeaderboardSync` sends one message at a time, but the promise that orders the sends (`sendingRef`) belongs to one mounted component. When Android recreates the activity in the same JavaScript runtime, the old delivery keeps running and the new component doesn't wait for it.

The server's revision rule doesn't help, because `submitScore` reads the revision first. If the old GET is answered after the newer write, the old delivery sends its older name with the newest revision + 1, and the server accepts it.

The same mechanism also undoes a removal. A player who clears their name can reappear on the boards with their name and totals.

## Trigger scenario

1. Ann opens the game. Two seconds later the app sends its GET over a bad connection.
2. She renames herself Bob, or clears her name.
3. She changes the phone's font size, display size or language, and Android recreates the activity.
4. The new component sends "Bob" and gets a 200.
5. The first GET now reaches the server and reads Bob's revision. The old delivery then writes "Ann" and also gets a 200.

**Why step 3 is reachable** (read in the installed sources, not run on a device):
- `ReactDelegate.kt:164-175, 344-354` only stops the surface; the JavaScript runtime stays alive.
- Expo's manifest template leaves `density`, `fontScale` and `locale` out of `configChanges`, so those changes recreate the activity.
- Expo's `AppContext.kt:328-340` says modules may outlive the activity, and its `fetch` cancels requests only when the module itself is destroyed.

## Developer intent

- **The order is intended:** "One send at a time, or an older one could land last" (`LeaderboardSync.tsx:107`).
- **So is the revision guard:** "an old request that arrives late cannot undo a newer one" (`api.ts:195`). That holds for a late PATCH, but not for a late GET followed by a PATCH.
- **Remounts are expected elsewhere:** `progressStorage.ts:649` handles being "Reopened while a save is still being written". The leaderboard code has no equivalent.
- **Tests:** the existing test checks the order inside one component only. No comment, doc or test accepts an older name winning.

## Reproduction result

**PASS: the bug triggered at Level 1.** The test drives the unmodified `<App />` through its settings dialog, with real time and real HTTP. The server is PocketBase 0.40.6 with the documented update rule.

| Scenario | Final server record |
|---|---|
| Control: slow request, no recreation | Bob (correct) |
| Control: recreation, normal network | Bob (correct) |
| Rename, first record (the counterexample) | **Ann** |
| Rename, returning player | **Ann** |
| Name cleared | **Ann, 3 stars** (should be `-`, 0) |

Command: `bash repro/test_bugMC-30_run.sh` (exit 0, 55 s; full log in `repro/test_bugMC-30.log`). The counterexample's scenario:

```
    2.88s  app -> #1 GET   (slow connection)
    4.71s  player: name set to "Bob" in the settings
    5.29s  phone: activity recreated (font size changed), same JavaScript runtime
    7.28s  app -> #2 GET
    7.29s  app <- #2 404
    7.29s  app -> #3 POST name=Bob stars=3 rev=undefined
    7.29s  app <- #3 200 (name=Bob rev=0)
   10.38s         #1 reaches the server only now
   10.39s  app <- #1 200 (name=Bob rev=0)
   10.39s  app -> #4 PATCH name=Ann stars=3 rev=1
   10.39s  app <- #4 200 (name=Ann rev=1)
   14.41s  saved name on the phone : "Bob"
   14.41s  server record           : name=Ann stars=3 levels=1 tickets=50 rev=1
   43.02s  requests in the next 28 s, with a return to the game: 0
   45.48s  another player's screen : ["1. Ann, 3"]
   50.05s  after the player's next launch: name=Bob stars=3 levels=1 tickets=50 rev=2
```

The end of the name-cleared scenario:

```
    7.22s  app -> #3 PATCH name=- stars=0 rev=5
   10.37s  app -> #4 PATCH name=Ann stars=3 rev=6
   10.37s  app <- #4 200 (name=Ann rev=6)
   14.44s  saved name on the phone : ""
   45.49s  another player's screen : ["1. Ann, 3"]
   49.98s  after the player's next launch: name=Ann stars=3 levels=1 tickets=50 rev=6 (requests sent: 0)
```

**Match with the counterexample:** the first scenario follows its order exactly: old GET sent, rename, remount, 404 and POST of the new name, old GET answered, PATCH of the old name accepted. The invariant fails for the same reason: the app considers "bob" settled while the server holds "ann".

**Limits**
- **Simulated parts:** the activity recreation is an unmount and mount of the root, and one GET is held back for 7.5 s.
- **Narrow window:** the old GET must be answered after the rename, the recreation and the 2 s send delay, but within the app's 10 s limit.

### Checklist
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 1. Only network timing was changed, plus the simulated recreation.
2. **Injected state?** Not applicable: no state injection and no source patch.
3. **Which real consumer sees the wrong outcome?** Another player's leaderboard: `src/screens/LeaderboardScreen.tsx:107` fetches the record and `:173-207` shows it. The test read "1. Ann, 3" from that screen.
4. **Is the bad state permanent?**
   - **Rename:** nothing repairs it in the running app. No request was sent in 28 s, nor on returning to the game. It lasts until the player's next launch, ranked change or new day.
   - **Name cleared:** yes. The next launch sent nothing, because there is no name and the removal is already marked done. It stays until the player picks a name again.

## Recommendation

Keep the ordering promise outside the component, for example as a module-level `let sending`, so a new component waits for the old delivery. The patch is `repro/test_bugMC-30_fix.patch`.

With the patch on a scratch copy, all three scenarios ended with the newest state, so their assertions that expect the bug failed as intended (`repro/test_bugMC-30_with_fix.log`). The type check and the 24 existing leaderboard tests pass. I'd also add a test that unmounts `LeaderboardSync` during a send.
