# CR-D-32 investigation (evidence record)

## Code audit
- `src/leaderboard/api.ts:54-79` `request`: starts a 10 s abort timer (`:47`, `:60`), awaits only `fetchImpl(...)` (`:62`), returns the `Response`, and clears the timer in `finally` (`:77`). `fetch` settles when the headers arrive, so the limit ends there.
- `src/leaderboard/api.ts:190-196` `fetchLeaderboard`: awaits `response.json()` with no timer and no way to abort.
- Call chain: Home trophy button (`src/screens/HomeScreen.tsx:188`) -> `LeaderboardScreen` effect (`src/screens/LeaderboardScreen.tsx:78-105`) -> `fetchLeaderboard` -> `request` -> `response.json()`.
- Consumer: `LeaderboardScreen.tsx:89-100` leaves `loading` only when the promise settles. `:113-119` renders loading/slow without a button; Retry exists only in the `error` branch, `:120-126`.
- `submitScore` (`:127`, `:133`) never reads a body, so it is not affected.
- Safeguards looked for: `slowTimer` (`:84-88`) only changes the text. No other timer, focus or app-state handler refetches. A change of `board`, `attempt` or `today`, or a remount, starts a new request; all but `today` need a player action, and Retry (`attempt`) is not on screen.
- Platforms: the web build uses the browser's fetch. On iOS/Android Expo 57 installs `expo/fetch` globally (`node_modules/expo/src/winter/runtime.native.ts:52`); it also resolves on headers (`ExpoFetchModule.kt` `start`, `ExpoFetchModule.swift:103`) and sets no timeout (`ExpoURLSessionTask.swift:27`; `OkHttpClientProvider.kt:52-54`). Read only, not run on a device.
- Fix detail: iOS `arrayBuffer`/`text` wait for `.bodyCompleted` only (`ExpoFetchModule.swift:75,82`), so an abort alone may not settle the read there. The fix should race the timer.

## Trigger scenario
Player opens the leaderboard; the first TCP segment (headers + start of the ~3 kB JSON) arrives; the rest never does, while the connection stays open.

## Developer knowledge
- `LeaderboardScreen.tsx:56`: "After this long without an answer, say the server is slow (the request keeps going)." It covers 5 s to the 10 s limit; it does not describe an unlimited wait.
- The 10 s limit, `leaderboardError` and `leaderboardRetry` strings show the intended outcome of an unanswered request: error + Retry.
- `tests/leaderboard.test.ts:13-19` mocks `json` as immediate; no test covers the timeout or a slow body.
- Commit 2cbbbd9 (introduced `request`), 6bd742d, e6e2fc3 and `docs/leaderboard-api.md`: nothing on timeouts.

## Known status
GitHub REST search, 2026-12-26: 0 issues; PRs #1-#6 (all merged), their bodies and comments, main's commits, and commit titles and leaderboard file names on the other branches. No report or fix of this mechanism. The unmerged branch `claude/youthful-dirac-8n4qj6` publishes this Specular run's own output; it was not opened and is not an independent prior report. -> NEW
