# MC-7 investigation (evidence only)

## Code audit
- `src/storage/progressStorage.ts:610` `writeQueue` and `:619` `waitingWrite` are module-level: they outlive any React tree.
- `saveProgress` (`:647-668`): a write that has not started is one entry; later snapshots replace its document (`:654`) and share its result.
- `loadProgress` (`:563-568`) calls `storage.getItem` at once. It never looks at `writeQueue` or `waitingWrite`.
- `src/state/ProgressProvider.tsx:132-151`: on mount the provider loads, then sets `progressRef.current` to what it read. `:153-177` `commit` bases every later document on that ref and returns `true` once `saveProgress` resolves.
- Call chain: `App.tsx:19` mounts `ProgressProvider` at the root -> `hydrateProgress` -> `loadProgress`. Every game action -> `commit` -> `saveProgress`.
- Changes made in the same tick share one write. A write waits only when a separate event commits while an earlier native write is unanswered.

## Reachability of a remount in a living runtime (read from the installed sources, not run on a device)
- `expo/template.tgz` (Expo 57) MainActivity `configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths"`: no `fontScale`, `density` or `locale`, and neither `app.json` nor its plugins add them. Android recreates the activity for those changes.
- `ReactActivityDelegate.java:206-207` onDestroy -> `ReactDelegate.kt:164-165` `onHostDestroy` -> `unloadApp` -> `reactSurface.stop()` (`:344-347`); the new activity's onCreate -> `loadApp` -> `reactSurface.start()` (`:322-329`).
- `ReactHostImpl.kt:314` `onHostDestroy(activity)` only moves the lifecycle state; the ReactInstance (the JS runtime) stays. `MainApplication.kt:19` holds `reactHost` for the life of the process.
- The web build has no such event, and its storage is synchronous. iOS does not recreate the root this way.

## Safeguards met
- `AsyncStorageModule.java:64` runs all calls on one `SerialExecutor`. A read made after a write was handed over sees that write, so ONE write under way is safe. Only a change still waiting in JavaScript is lost.
- `isLoading` blocks play until hydration ends; it does not help, the document read is already old.
- A process start after the late write and before any further change reads the good document. Nothing forces that to happen.

## Trigger scenario
Move 1 is being written (slow storage); move 2 / the win waits; Android recreates the activity; the new root reads before the waiting write is handed over; the player makes any other change.

## Developer knowledge
- `ARCHITECTURE.md:220`: "Serialiser les ecritures pour qu'une ancienne sauvegarde ne remplace pas une plus recente." The document promises the opposite of this behaviour.
- `ARCHITECTURE.md:224` accepts losing the last gesture on a brutal shutdown before the write ends. No shutdown happens here, and the win had been stored.
- `tests/storage/progressStorage.test.ts:282` covers collapsing queued snapshots. No test mounts the provider again while a write is queued.
- Queue code dates from 4be3dc0 and f237ab9; neither message discusses a remount.

## Known status
REST search of bruno-cadorette/traintrack on 2026-12-25: 6 items in total, all closed pull requests (#1-#6: web build, CI, toolbox, hints). None describes this. The local log has no commit about it, and upstream main (e2d8cde) equals this checkout apart from the localhost leaderboard commit.
