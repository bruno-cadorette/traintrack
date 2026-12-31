# MC-28: After the activity was recreated, the failure of a write that was still pending is not shown

- **Source**: MC
- **Novelty**: NEW. I searched the repository's issues and pull requests, open and closed, and the published results of the previous run. The nearest record is MC-7: same site, different mechanism. This behavior came in with MC-7's fix (352be9e).
- **Status**: REPRODUCED at escalation level 1
- **Severity**: Medium. The loss is silent, but it needs two faults at once.
- **Location**: `src/storage/progressStorage.ts:649-653`, with `src/state/ProgressProvider.tsx:241-245` and `src/state/ProgressProvider.tsx:279-284`
- **Reproduction test**: `repro/test_bugMC-28_remount_hides_failed_write.test.tsx`, run with `repro/test_bugMC-28_run.sh`; output in `repro/test_bugMC-28.log`

## Description

`loadProgress` gives a new provider the newest queued save before its write has settled, and doesn't say that it is still pending. If that write then fails, the error goes only to the old, unmounted provider, whose `setError` does nothing.

The new provider has no unsaved change and no message. The app shows the change as saved while the storage holds the older save.

## Trigger scenario

1. The player makes the winning move of today's puzzle, and the write starts.
2. Android recreates the activity in the same JavaScript runtime, for example after a font size, display size or language change.
3. The new provider starts from the queued save. The menu says "Terminé".
4. The write fails, for example because the disk is full. Nothing is shown.
5. The app is closed before any other change. At the next start the win is gone.

**Conditions:**
- The failing write must outlast the recreation. With the new root mounted 300 ms after the change, writes of 300 ms or more triggered the bug, and writes of 250 ms or less did not.
- I read the Android and AsyncStorage behavior in the installed sources. Nothing was run on a device.

## Developer intent

- The comment at `progressStorage.ts:649` says the queued save "is the newest one, and the storage may still hold the one before". It doesn't consider a failed write.
- `ProgressProvider.tsx:140` promises that a save "still not written after this long is announced as failed, until it lands". That promise is also broken after a recreation.
- The existing test "finds a change again when the app is reopened before it is written" covers only a write that succeeds.
- The project's expected behavior is that storage holds the newest document or the player is told. Neither happens here.

## Reproduction result

Command: `repro/test_bugMC-28_run.sh new fixed old`. All 7 tests pass on each of the three versions; on `new`, they assert the bug.

**New version (ed7b97c):**
```
[control: the write fails and the activity stays: the player is told]
    t= 1500 ms  native: write {daily WON, sound on} -> ERROR database or disk is full (code 13 SQLITE_FULL)
  menu={"daily":"Terminé","warned":true} won on disk=false

[MC-28: the write of a win fails after the activity was recreated]
    t=    0 ms  the player makes the winning move
    t=    0 ms  activity destroyed (root unmounted)
    t=  250 ms  new activity (root mounted again)
    t=  300 ms  menu={"daily":"Terminé","warned":false}
    t= 1500 ms  native: write {daily WON, sound on} -> ERROR database or disk is full (code 13 SQLITE_FULL)
    t=10300 ms  menu={"daily":"Terminé","warned":false} won on disk=false
  six hours later, with space again: 0 more writes, menu={"daily":"Terminé","warned":false} won on disk=false
    t=21610905 ms  native: read -> ok
  after a kill and a new start: menu={"daily":"En cours","warned":false} tickets on disk=0

[counterexample: a setting is changed, the activity recreated, the write fails]
  warned=false sound switch=false sound on disk=true

[a write without an answer: announced after 10 s, but not once the activity was recreated]
  30 s after the change, told that it is not saved: {"stays":true,"recreated":false}

[limit: the next change stores everything, or tells the player]
  next change, storage working again: warned=false won on disk=true
  next change, storage still full: warned=true won on disk=false
  left open past midnight, no change by the player: won on disk=true

Tests:       7 passed, 7 total
```

The decisive line is `t=10300 ms`: the win is shown, nothing is said, and it is not on disk. The expected result is `warned: true`, as in the control without a recreation.

**Previous version (e2d8cde), same sequence:** it gives no message either, but the menu says "En cours", which matches the storage. Showing the lost change as saved is new in this update.

**Match with the counterexample:** the settings test follows the same order: change, write started, remount, load from the queue, write failed. It breaks the same rule, `StoredNewestOrTold`.

### Checklist

1. **Level 0 or 1 alone?** Yes, level 1. The real `<App />` is driven through its own buttons, with no source change. The test controls only how long the native write takes, its SQLite error, and the moment the root is remounted.
2. **Injected state?** None. The remount, the slow write and the failed write are all steps of the counterexample.
3. **Who sees the wrong outcome?** The player, on the menu. `src/screens/HomeScreen.tsx:367` shows no message, and the daily button (`HomeScreen.tsx:194`) says "Terminé".
4. **Permanent or masked?** Permanent if the app closes before another change.
   - Nothing repaired it during six more hours on the same day.
   - The player's next change writes the whole document again, so it either repairs the storage or shows the message. The new ticket day at midnight also repaired it.
   - These can come too late, so they don't mask the bug.

## Recommendation

Let the new provider learn how the queued write ends:
- Have `loadProgress` mark a save taken from the queue, for example `unwritten: true`.
- In `read()`, call `write()` when that mark is set, as it already does for unsaved changes.

I tested this as the `fixed` variant. After a failed or unanswered write, the player is told. When the first write succeeds, the win is still kept, at the cost of one extra write per such reopening. The four related test files of the project still pass with it (36 tests).

Also add a regression test that remounts the provider during a write that then fails.
