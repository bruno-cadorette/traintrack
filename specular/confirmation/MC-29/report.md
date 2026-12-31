# MC-29: An older slow write that lands clears the message that a newer change is not saved

- **Source**: MC (counterexample `spec/output/Update_s4_slow_bfs.out`, invariant `SlowSaveStaysTold`)
- **Novelty**: NEW. I read all 8 issues and PRs of the repository (all merged), plus the comments and reviews on #7 and #8 (there are none). `main` is still `ed7b97c`. Nothing reports this, and the 10 s message only arrived with PR #8.
- **Status**: REPRODUCED
- **Severity**: Medium
- **Location**: `src/state/ProgressProvider.tsx:251` (in `write()`, lines 239-259)
- **Reproduction test**: `repro/test_bugMC-29_cleared_message.test.tsx`, run with `repro/test_bugMC-29_run.sh`; Level 1 reached

## Description

A save that takes more than 10 s is announced as failed "until it lands" (`ProgressProvider.tsx:140`). The message is one value shared by all writes, and `write()` runs `setError(null)` after any successful write. It never checks whether `unsavedRef` still holds a newer change.

When an older write lands, the message disappears even though the newer change is not stored. That change's own timer has already fired, so nothing shows the message again.

## Trigger scenario

1. The phone's storage takes 15 s per write.
2. At 0 s the player makes a change, and write 1 starts.
3. At 2 s the player makes a second change, which waits behind write 1.
4. At 10 s the message appears. By 12 s both changes are overdue.
5. At 15 s write 1 lands and the message disappears. Write 2 has only just started.
6. The app is closed, or write 2 never answers. The second change is lost, and the player was last shown no warning.

This follows counterexample steps 6 to 15 in the same order. It needs native storage (Android or iOS), because the web build writes to `localStorage` synchronously.

## Developer intent

- **Stated intent:** the comment at line 140 says the message stays "until it lands", which this behaviour contradicts.
- **Origin:** all these lines come from `352be9e` (PR #8), part of this update. The previous version never announced slow writes.
- **Tests:** the existing test, "tells the player when a write gets no answer, and stops once it lands", uses a single write. No test has a second one waiting.
- **Acceptance:** I found no comment or document that accepts the early withdrawal.

## Reproduction result

The test runs the real `App` and drives it with button presses; it opens the campaign level through the app's own navigation. The only thing it controls is how long `AsyncStorage.setItem` takes.

- **Level 0** (instant storage): not triggered, because no write is ever slow.
- **Level 1** (slow storage): triggered in all three scenarios. Levels 2 and 3 were not needed.

Command: `./test_bugMC-29_run.sh`. This is an extract from `repro/test_bugMC-29.log`:

```
--- Level 1: storage that takes its time A. each write takes 15 s: message withdrawn, app closed, the change is lost
t=  0s  player: turns the sound off
t=  0s  storage: write 1 starts
t=  2s  player: turns the vibration off
t= 10s  SCREEN: "not saved" message SHOWN
t= 15s  storage: write 1 landed
t= 15s  storage: write 2 starts
t= 15s  SCREEN: "not saved" message GONE
t= 20s  stored: sound=false vibration=true
t= 20s  the app's process is killed
after reopening: settings show: sound=false vibration=true

--- Level 1: storage that takes its time B. a campaign level is won while the storage is slow: the win is lost unannounced
t=  0s  player: last move but one
t=  0s  storage: write 1 starts
t=  1s  player: winning move
t=  8s  player: goes back to the campaign map
t= 10s  SCREEN: "not saved" message SHOWN
t= 15s  storage: write 1 landed
t= 15s  storage: write 2 starts
t= 15s  SCREEN: "not saved" message GONE
t= 20s  stored wins: []
t= 20s  the app's process is killed
after reopening: stored wins: [] message: false

--- Level 1: storage that takes its time C. the second write never answers: the message never comes back
...
t= 15s  SCREEN: "not saved" message GONE
t=3615s  stored: sound=false vibration=true, message: false

Tests:       8 passed, 8 total
exit 0
```

The tests assert the bug, so a pass means it is present. The `GONE` lines at 15 s show it: the second change is not stored at that moment. The expected behaviour is that the message stays until write 2 lands.

**Controls on the same source:**

| Case | Result |
|---|---|
| D. One write that never answers | Message stays for the whole hour, as promised |
| E. Second write lands | Nothing is lost; the gap lasted 15 s |
| F. Second write is refused | Message is shown |
| G. Player makes another change after the gap | Message returns 10 s later |

**Control with the candidate fix:** on a patched copy, A, B, C and G fail, each at the assertion that the message is gone (`repro/test_bugMC-29_fixed_control.log`). Level 0, D, E and F still pass, and so do the 54 existing tests I ran around saving, settings, the shop and games.

### Checklist

1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 1, with storage delay only.
2. **Injected pre-condition?** None. There is no state injection and no source patch.
3. **Which real consumer sees the wrong outcome?** The player, on the menu (`src/screens/HomeScreen.tsx:367-369`) in A and C, and on the campaign map (`src/screens/CampaignScreen.tsx:221-223`) in B. Callers ignore the save result, so this message is the only signal.
4. **Is it permanent or masked?** It is permanent in A and B (change lost after the app closes). In C the message was still absent after an hour. E, F and G show what can end the gap, but none of them applies if the app is closed or the write hangs with no further action.

### Limits

- The slow storage is simulated; I did not measure a real phone taking more than 10 s per write.
- In B the player loses the win, but the board one move before it was stored.
- The fix keeps the player informed; it does not prevent the loss itself if the app is closed.
- I read a few lines of `spec/Update.tla` and part of `spec/Update_s4_slow.cfg` while looking up the invariant, although your instructions exclude the spec files. I changed nothing there, and the verdict rests on the source, the counterexample and the test.

## Recommendation

Clear the message only when no unsaved change is left. The patch is in `confirmation/MC-29/candidate-fix.patch`:

```ts
unsavedRef.current.splice(0, saved);
if (unsavedRef.current.length === 0) {
  setError(null);
}
```

Also add a regression test with two overdue writes, next to the existing single-write test.
