# MC-30 investigation (Phase 1: evidence only)

Source: ed7b97c (worktree; only local difference in `src/` is `LEADERBOARD_URL`, set to 127.0.0.1:18090).

## 1. Code audit

- `src/leaderboard/LeaderboardSync.tsx:71-73`: `settledKeyRef` and `sendingRef` are `useRef`s, so each mounted component has its own.
- `:104-113` `send()` waits for `sendingRef.current` of **its own** component before `deliver()`.
- `:122-126` cleanup sets `replaced`, clears the timer, removes the listener. It does not stop a `deliver()` under way.
- `:85-103` `deliver()` reads `replaced` only at `:97`, to decide on a retry.
- `src/leaderboard/api.ts:223-258` `submitScore`: `GET` (`:231`), then `PATCH` with the submission's own name and `rev` = revision just read + 1 (`:197`), or `POST` when the GET answered 404. No signal is passed, nothing is checked between the two.
- `docs/leaderboard-api.md`, Update rule: `@request.body.rev > rev`. It refuses a late **PATCH**. It cannot refuse a late **GET** followed by a PATCH: that PATCH carries the newest revision + 1.
- `:241-255`: stars, levels, tickets are `max(stored, sent)`; `name` and `day` are the sender's.
- `removeScore` (`api.ts:267-279`) has the same GET-then-PATCH shape; an old `submitScore` after it writes name and totals back.

### Call chain
`App.tsx` -> `<LeaderboardSync />` -> effect on `key` -> 2 s timer -> `send` -> `deliver` -> `submitScore` -> `fetch`.
Runs 2 s after every launch for a player with a name, and 2 s after each rename or ranked change.

### Is a remount in the same runtime reachable? (read in installed sources, not run on a device)
- `react-native/.../ReactDelegate.kt:164-175,344-354`: `onHostDestroy` -> `unloadApp()` -> `reactSurface.stop()`; the instance is not destroyed.
- Expo 57 template: `reactHost` belongs to `MainApplication`; `MainActivity` lists `configChanges="keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths"`. `density`, `fontScale`, `locale`, `layoutDirection` are absent: changing display size, font size or language recreates the activity. The project has no plugin that adds them.
- The global `fetch` is Expo's (`expo/src/winter/runtime.native.ts:52`). `ExpoFetchModule.kt` cancels in `OnDestroy` (MODULE_DESTROY) only. `AppContext.kt:328-340 onHostDestroy` posts `ACTIVITY_DESTROYS` and says: "The host (Activity) was destroyed, but it doesn't mean that modules will be destroyed too." A request under way goes on.
- The Android back button does not destroy the activity (template `invokeDefaultOnBackPressed`: moves the task to the back).

### Trigger scenario
1. Player "Ann" opens the game. 2 s later the sync's GET leaves on a bad connection.
2. She renames herself "Bob" in the settings.
3. She changes the phone's font size / display size / language: activity recreated, same runtime.
4. The new `LeaderboardSync` sends "Bob": GET, PATCH/POST, 200. Settled.
5. The first GET now reaches the server, answers with Bob's revision, and the old `deliver()` PATCHes "Ann" with the next revision: 200.

### Safeguards met
- Server revision rule: does not apply (see above).
- Client time limit 10 s (`api.ts:72,95`): steps 2-5 must fit in it. After it the old delivery ends without retry (`replaced`). A narrow window, not a guard.
- `max` of totals: protects totals, not `name`/`day`, and not a removal.
- Resend: a new key (rename, ranked change, new day) or a new mount/launch sends again. For a cleared name there is no message at all once `leaderboardRemoval` is false (`LeaderboardSync.tsx:59-67`).

## 2. Developer knowledge
- `LeaderboardSync.tsx:25`: "Keeps the player's leaderboard record up to date".
- `:107-108`: "One send at a time, or an older one could land last. Whatever changed while waiting has replaced this message with the newest one."
- `api.ts:195-196`: "The server only accepts a revision above the one it holds, so an old request that arrives late cannot undo a newer one."
- `docs/leaderboard-api.md`: "one at a time"; "The Update rule refuses a request that reaches the server late, after a newer one".
- `src/storage/progressStorage.ts:649-653`: "Reopened while a save is still being written": the storage layer handles a remount in the same runtime. The leaderboard has no counterpart.
- `tests/LeaderboardSync.test.tsx` "waits for the send under way, then sends only the newest values": asserts the order inside one component. No test unmounts it during a send.
- No comment, doc or test accepts an older name winning.

## 3. Known status
Searched 2026-12-28, read-only REST API: bruno-cadorette/traintrack has 0 issues, 8 PRs (all merged, #8 being this update; its body has no description), 0 issue or review comments. No branch has a later commit to `LeaderboardSync.tsx`; `main` is ed7b97c.
Prior results in git history (`specular/`): MC-16 "An older score submission can win..." has the same symptom, but another cause: no ordering of sends at all and no revision. This update replaced that code. MC-30 is what the replacement leaves open: ordering per component, and a revision read late. MC-7 is a remount defect in storage, another site.
-> not reported before. MC-sourced with a real counterexample: goes to Phase 2.

## Counterexample steps (`spec/output/Update_s6_old_delivery_bfs.out`)
8 SendStarts (GET of "ann") -> 9 SetPlayerName "bob" -> 10 Remount -> 17 SendStarts (GET of "bob") -> 18-20 404, POST "bob", rev 0 -> 21 the old GET is handled, reads rev 0 -> 22-23 PATCH "ann" rev 1 accepted -> 25 server "ann", `settled` = "bob", nothing in flight.
