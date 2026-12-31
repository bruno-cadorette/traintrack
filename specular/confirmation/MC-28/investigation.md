# MC-28 investigation

## Code (ed7b97c)
- `src/storage/progressStorage.ts:649-653`: `loadProgress` returns `newestWrite.document` with `canPersist: true` and no sign that the write has not settled.
- `src/storage/progressStorage.ts:728-753`: `writeAfter` clears `newestWrite` when the write settles, success or failure. The error goes only to the callers of that `saveProgress`.
- `src/state/ProgressProvider.tsx:239-262`: `write()` reports through `setError`, which does nothing once `mountedRef` is false. The 10 s "slow save" timer uses the same function.
- `src/state/ProgressProvider.tsx:269-300`: the new provider's `read()` sets `storageError` to null and writes only if its own `unsavedRef` is not empty. It is empty after a mount.
- Readers of the wrong state: `HomeScreen.tsx:367` (message), `HomeScreen.tsx:193-204` (daily status), and the same message in the campaign, shop, summary and game screens.

## Reachability
- Provider at the root (`App.tsx`), queue at module level: the queue survives a new root in the same runtime.
- Android: `ReactDelegate.kt:164-175` `onHostDestroy` -> `unloadApp` -> `reactSurface.stop()`; the React instance stays. Expo's manifest template (`expo/template.tgz`) lists `keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths` in `configChanges`, so font scale, density and locale changes recreate the activity. Read from source, not run on a device.
- Rejected write: `AsyncStorageModule.java:168-227` catches any SQLite exception (disk full, I/O) and calls back with the error; `setItem` rejects.
- The write must outlast the recreation, and fail afterwards.

## Safeguards looked for
- Achievements, player id, ticket day, reminders: no write after the remount on the same day (measured: 0 writes in six hours with six returns to the game).
- The player's next change, or the ticket-day change at midnight, writes the whole document: it repairs the storage or shows the message. Nothing does so if the app is closed before.

## Developer knowledge
- `loadProgress` and `newestWrite` come from 352be9e "Fix the bugs found by the Specular run". Comment: "Reopened while a save is still being written: that save is the newest one, and the storage may still hold the one before." It does not mention a failure.
- `ProgressProvider.tsx:140`: "A save still not written after this long is announced as failed, until it lands." The promise is not kept after a remount.
- `tests/state/ProgressProvider.test.tsx` "finds a change again when the app is reopened before it is written" covers only a write that succeeds.
- Target guidance, question 1: "after writes settle, storage holds the newest committed document, or the player is told that the last change was not saved."

## Known status
- GitHub issues and pull requests, open and closed (8 pull requests, no separate issue), read through the REST API on 2026-12-28; texts of PR 8; published results of the previous run in `specular/`.
- Nearest: MC-7 of the previous run, same site, other mechanism (the new provider read an OLDER save and later erased the queued one). Its fix introduced this behavior. No report of this one: NEW.
