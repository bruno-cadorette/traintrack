# MC-7: A provider remount loses a waiting change and then erases it from storage

- **Source**: MC
- **Novelty**: NEW. The repository's tracker holds only closed PRs #1–#6 and no issues. None describes this mechanism, and neither does the commit history.
- **Severity**: Medium suggested (the finding says High). The loss is silent and permanent, but it needs a slow write and an activity recreation at the same moment.
- **Location**: `src/storage/progressStorage.ts:563` (with `:610-619` and `src/state/ProgressProvider.tsx:132`)

## Description
The write queue lives at module level, so it survives when `ProgressProvider` is unmounted and mounted again in the same JavaScript runtime. `loadProgress` reads storage without waiting for that queue. A provider mounted while a change is still waiting therefore starts from an older document. The waiting change does reach storage, but the player's next change is built on the older document and overwrites it.

## Trigger scenario
1. A move is being written and storage is slow.
2. The player makes the winning move, which waits behind that write.
3. Android recreates the activity, for example after a font-size, display-size or language change. The new root reads storage before the win has been handed over.
4. The Home screen shows the puzzle as unfinished. The player's next change erases the stored win.

**Why a remount is reachable:** I read this from the installed sources; I did not run it on a device.
- Expo 57's `MainActivity` does not list `fontScale`, `density` or `locale` in `configChanges`, so Android recreates the activity for those changes.
- React Native then stops the root surface and starts a new one (`ReactDelegate.kt:164-165`, `:322-329`, `:344-347`).
- `ReactHostImpl.kt:314` keeps the JavaScript runtime alive.

## Developer intent
- `ARCHITECTURE.md:220` promises the opposite: "Serialiser les ecritures pour qu'une ancienne sauvegarde ne remplace pas une plus recente."
- `ARCHITECTURE.md:224` accepts losing the last gesture only when the app is killed before the write ends. Here nothing is killed, and the win had already been stored.
- No existing test mounts the provider again while a write is queued.

## Reproduction result
**PASS at escalation level 1.** The test drives the real `<App />` through its own buttons, with AsyncStorage's own JavaScript and no source changes. The native storage module is a stand-in that answers calls strictly in order, like Android's `SerialExecutor`. The test controls only storage latency and the moment of the remount.

Command: `repro/test_bugMC-7_run.sh`. All 6 tests passed in both runs of the final version. Output, saved in `repro/test_bugMC-7.log`:

```
[MC-7] order of the native storage calls:
         JS -> native  multiSet [daily draft, sound on]
         ------------- root unmounted (old activity destroyed)
         ------------- root mounted again (new activity)
         JS -> native  multiGet
         native done   multiSet [daily draft, sound on]
         JS -> native  multiSet [daily COMPLETED, sound on]
         native done   multiGet
         native done   multiSet [daily COMPLETED, sound on]
         ------------- everything settled; the player turns the sound off
         JS -> native  multiSet [daily draft, sound off]
         native done   multiSet [daily draft, sound off]
[MC-7] after the remount    home says "En cours", error shown: false
[MC-7]                      storage: completedDaily={"2026-12-25":"daily-2026-12-25"} bestTime=set draft=no tickets=105 sound=true
[MC-7] after one more tap   storage: completedDaily={} bestTime=none draft=yes tickets=0 sound=false
[MC-7] at the next start    home says "En cours"
[provider] completeDaily() returned true; after the remount {"told":true,"inMemory":false,"onDiskBefore":true,"onDiskAfter":false,"error":null}
[provider] single write under way: {"told":true,"inMemory":true,"onDiskBefore":true,"onDiskAfter":true,"error":null}
```

The decisive lines are "after the remount" and "after one more tap". Home should say "Terminé", and the win, best time and 105 tickets should stay stored. Both app-level controls (no remount, and a remount once the queue is empty) keep the win.

**Match with the counterexample:** the order is that of `MC_hunt_s4_remount_erase_cont1.out`: remount, old read, late write, load applied, new change, erasing write. Two differences:
- With in-order storage, a single write under way is safe. The lost change must be waiting behind another write.
- I did not reproduce the `_bfs.out` variant, where the new change replaces the waiting snapshot before it is written. From the code, in-order storage should rule it out.

**How wide the window is:** the write must last longer than the time from the previous change to the new root's mount.

| One storage call takes | Remount after 20 ms | Remount after 150 ms |
|---|---|---|
| 5 ms | kept | kept |
| 60 ms | lost | kept |
| 400 ms | lost | lost |

The full-app test stalls one write for 2.5 s, because the app redraws slowly under jest. How often this window is hit on a real phone was not measured.

**Checklist**
1. **Level 0 or 1 alone?** Yes, level 1: real buttons and public APIs, with help only on timing. The harness performs the unmount and mount that activity recreation causes.
2. **Injected state?** Not applicable. No state was injected and no source was patched.
3. **Who observes the wrong outcome?** The Home screen's daily button (`src/screens/HomeScreen.tsx:236`) shows "En cours" for a solved puzzle. The stored win, best time and tickets are also gone.
4. **Permanent?** Yes, once any later change is made; the next start still shows the loss. Restarting the app after the late write but before any further change would recover it, but nothing forces that. The player can replay the lost move, but the original win and time are gone.

## Recommendation
Make `loadProgress` wait for the queue before reading, by adding `await writeQueue;` as its first line. That promise never rejects, and on a cold start it is already resolved.

I tried this in a scratch copy:
- The win survived the remount and the next change, and the test's assertions that expect the loss failed as intended (`with-candidate-fix.log`).
- The project's storage and provider tests I ran still passed (24 of 24).

One trade-off is that a write that never finishes would then hold the loading screen. Starting from the newest queued document instead of waiting would avoid that. Either way, add a test that remounts the provider while a write is queued.

---
