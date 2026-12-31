# MC-8: A write that never settles blocks every later save without a message

- **Source**: MC (`spec/output/MC_hunt_s4_hang_live_bfs.out`, `SaveSettlesOrTold` violated; step 11 `MCHangWrite`, then stuttering)
- **Novelty**: NEW. The project tracker has 6 closed PRs, no issues and no comments, and nothing there mentions this. AsyncStorage's own tracker has older reports of unanswered calls, but they concern the library, not this queue.
- **Severity**: Low (reported as Medium). A whole session can be lost, but I found nothing in TrainTrack that causes the trigger.
- **Location**: src/storage/progressStorage.ts:621
- **Reproduction test**: `repro/test_bugMC-8_run.sh` (whole app, Level 2) and `repro/test_bugMC-8_shared_pool.sh` (real Android executor)

## Description

`writeAfter` waits for the previous `setItem` with no timeout (`progressStorage.ts:621-637`). If one call is never answered, later saves only update a waiting entry that is never written (`:653-657`). `commit` sets `storageError` only after `saveProgress` settles (`ProgressProvider.tsx:161-174`), so the player sees no message.

The defect is real, and I reproduced its full effect in the app. I had to inject the unanswered write myself, so this is not a `REPRODUCED` bug.

## Trigger scenario

1. On Android, the player changes a setting, and that `setItem` is never answered.
2. The player changes another setting, then solves today's puzzle. Both changes wait behind the first write.
3. No message appears, and the app and leaderboard keep working.
4. The app closes. Everything since step 1 is gone.

**Can `setItem` really go unanswered?**
- **Web:** no. `localStorage` is synchronous, so the call always settles.
- **iOS:** every code path calls back, unless the file write itself blocks.
- **Android, exceptions:** some skip the callback, but they stop the app rather than leaving it running silently.
- **Android, blocked thread pool:** yes. AsyncStorage 2.2.0 uses the `AsyncTask` pool shared by the whole process, unless `AsyncStorage_dedicatedExecutor` is set. TrainTrack does not set it.

**Limits of this evidence:**
- I found no job in TrainTrack's dependency sources that blocks this pool. I did not search prebuilt Android libraries.
- The cited trace `write_never_answers.ndjson` does not prove the trigger either. Its harness gets the hang by raising a SQLite lock timeout to 10 minutes.

## Developer intent

- `ARCHITECTURE.md` section 8 says a failed write must be reported, without pretending the game is saved. It accepts losing only "le dernier geste" (the last move) on a sudden close.
- `progressStorage.ts:628` says "A failed write must not block later snapshots."
- Existing tests cover a slow write, but not one that never answers.
- On the other side, this run's guidance describes the expected behaviour only "after writes settle".

## Reproduction result

| Level | Tried | Result |
|---|---|---|
| 0 | Real device | Not possible: no `/dev/kvm`, no Android SDK, and the SDK host is refused by the proxy |
| 1 | Write answered after 60 s | Everything is stored in the end; no message meanwhile |
| 2 | One write never answered | All consequences shown; three identical runs |
| 3 | Source patch | Not used: it would create the symptom |

**Whole app**, `bash repro/test_bugMC-8_run.sh` (exit 0):
```
| after play: screen=DailySummary native writes=1 answered=0 message=false
| one hour later: heartbeat ticks=3600 leaderboard bodies sent=[{"name":"Testeur","day":"2026-11-02","stars":0,"levels":0,"tickets":105,"dayTickets":105}] native writes=1 message=false
| disk: sound=true vibration=true today solved=false draft=false unchanged=true
| after restart: "Puzzle du jour" opens Game, message=false
| a move in the new process: native writes=1 disk: sound=true vibration=true today solved=false draft=true
| healthy: native writes=4 message=false disk: sound=false vibration=false today solved=true draft=false
| rejected: message=true disk: sound=true vibration=true today solved=false draft=false
| next write: message=false disk: sound=false vibration=false today solved=false draft=false
| slow, before the answer: native writes=1 message=false disk: sound=true vibration=true today solved=false draft=false
| slow, after the answer: native writes=2 message=false disk: sound=false vibration=false today solved=true draft=false
```
- **The bug:** the first four lines show it. Timers and the leaderboard ran for a simulated hour, far beyond the app's 2 s and 10 s delays, yet no second write was attempted.
- **Expected behaviour:** the healthy and rejected controls show it.

**Real AsyncStorage executor on the real Android pool**, `bash repro/test_bugMC-8_shared_pool.sh`. The blocking jobs are mine:
```
[api28] blocked jobs=2 (running 2): answered within 10s=true, error thrown=none, with dedicated executor=true, answered once the jobs end=true
[api28] blocked jobs=3 (running 3): answered within 10s=false, error thrown=none, with dedicated executor=true, answered once the jobs end=true
[api36] blocked jobs=24 (running 24): answered within 10s=true, error thrown=none, with dedicated executor=true, answered once the jobs end=true
[api36] blocked jobs=25 (running 25): answered within 10s=false, error thrown=none, with dedicated executor=true, answered once the jobs end=true
```

**Checklist**
1. **Level 0 or 1 alone?** No.
2. **Is the injected state reachable?** It matches counterexample step 11, `MCHangWrite`. The real executor reaches it when the shared pool is blocked, but I have no real call sequence in TrainTrack that blocks it. This is why the verdict is not `REPRODUCED`.
3. **Who sees the wrong outcome?** The error line at `GameScreen.tsx:581` and `HomeScreen.tsx:409` stays empty. After a restart, `loadProgress` returns the old save, so the solved puzzle opens as unsolved.
4. **Permanent or masked?** The lost progress is permanent and nothing masks it. Saving works again after a restart.

**Why not `PENDING REPAIR`:** the real executor can leave a write unanswered without an error, so I can't call the modelled fault impossible.

## Recommendation

These fixes are not implemented or tested in the app:
1. In `commit`, show the "not saved" message if a save has not settled after about 10 s, and clear it when a later save succeeds. This also covers very slow writes.
2. Set `AsyncStorage_dedicatedExecutor=true` in the Android Gradle properties. The probe shows this avoids the blocked-pool cause.
3. If the queue should also move on after a timeout, make sure a late old write cannot overwrite a newer one.

The evidence is in `investigation.md`, and `issue.json` passes validation. I left the Android framework jars (about 318 MB) in `confirmation/MC-8/android-jars` because the pool test needs them.

---
