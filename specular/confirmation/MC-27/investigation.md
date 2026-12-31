# MC-27: investigation record (evidence only)

## Code audit (ed7b97c)
- `src/leaderboard/LeaderboardSync.tsx:85-93` `deliver()`: after `await removeScore(...)` it calls `markLeaderboardRemoved()` of the provider it was rendered under. The effect cleanup (`:119-123`) sets `replaced` and clears the timer, but a delivery already under way goes on; nothing in `deliver` looks at `replaced` or at mounting before the call.
- `src/state/ProgressProvider.tsx:629-635` `markLeaderboardRemoved` -> `update` (`:332-356`): applies the change to `progressRef.current` of that provider. `canPersistRef` stays true after unmount; `mountedRef` is read only by `show` (`:228`), `write`'s `setError` (`:242`) and `read` (`:273`). `write` (`:239-259`) hands the old document to `saveProgress`.
- `src/storage/progressStorage.ts:763-785`: the write queue is shared by all providers of the JavaScript runtime. The last document handed over wins; a waiting write has its document replaced (`:769-772`) and its caller is still told it was saved.
- The new provider never reads the storage again on a phone (`readOtherTabProgress` is web only, `:626`), so its memory keeps the newer progress and nothing is shown.

## Call chain
Settings, name cleared (`SettingsDialog.saveName`) -> `setPlayerName('')` sets `leaderboardRemoval` -> 2 s later `deliver()` -> `removeScore`: GET then PATCH, each limited to 10 s -> `markLeaderboardRemoved()`.

## Reachability of the recreated activity (library sources, no device used)
- `expo/template.tgz` (57.0.24) `AndroidManifest.xml:23`: `configChanges` has no `fontScale`, `density`, `locale` or `layoutDirection`: changing the text size, display size or phone language recreates the activity.
- `MainApplication.kt`: the `ReactHost` belongs to the Application. `ReactDelegate.kt:164-175,344-347`: destroying the activity stops the surface (React unmounts the tree) and does not destroy the instance.
- `NetworkingModule.kt:177-179`: requests are cancelled only by `invalidate()`, so one under way survives.
- `app.json` does not change `configChanges`.

## Safeguards met
1. The new provider loads `leaderboardRemoval: true` and sends its own removal 2 s after loading; when answered, its `markLeaderboardRemoved()` writes the newer document. Repairs the storage only if answered AFTER the old one (measured in Phase 2).
2. Any later change in the new provider writes its whole document and repairs the storage.
3. The server's revision rule protects the server record, not the local save.

## Developer knowledge
- No comment, document or test mentions an answer that arrives after a remount. `progressStorage.ts:649` ("Reopened while a save is still being written") and `tests/state/ProgressProvider.test.tsx` ("finds a change again when the app is reopened before it is written") show that reopening in the same runtime is meant to keep progress.
- Introduced by 352be9e "Fix the bugs found by the Specular run"; e2d8cde had no removal and called no provider function after an awaited request.

## Known status
- GitHub REST, read only, 2026-12-28: 8 pull requests (all merged), 0 issues. PR 8 introduces the code; none reports this.
- Earlier Specular results in the git history: nearest is MC-7 (a remount reads the storage before a waiting write is handed over). Other mechanism, other site. -> NEW.

## Counterexample
`Update_s6_old_provider_kept_bfs.out`: SendStarts (8), ServerHandles (9), Remount (10), load (11-12), SetPreference (16), ClientSees (18: the old document, `pref 0`, becomes the waiting write), StartWrite (19), FinishWrite (20: disk has `pref 0` although the change was answered "ok").
