# MC-29 investigation (evidence only)

Source: worktree at `ed7b97c`; the only local source difference is `src/leaderboard/config.ts` (URL set to 127.0.0.1).

## Step 1: code audit

- `src/state/ProgressProvider.tsx:139-141`: `SLOW_SAVE_MS = 10_000`; comment: "A save still not written after this long is announced as failed, **until it lands**."
- `:239-259` `write()`: one timer per call (`:246`), started when `write()` is called, so the time spent waiting in the queue counts.
  - success: removes the changes the write held from `unsavedRef` (`:249-250`), then `setError(null)` (`:251`) without looking at what is left in `unsavedRef` or at the timers of other writes.
  - failure: `setError(SAVE_FAILED)` (`:254`). Always: `clearTimeout` of its own timer (`:257`).
- `src/storage/progressStorage.ts:763-785` `saveProgress`: one write in flight, one waiting; later snapshots join the waiting one. The waiting write starts only after the first one settles (`writeAfter`, `:728-753`). No time limit on `setItem`.
- The message is one `string | null` (`:214`) shared by all writes.

Call chain: player action (settings switch, board move, win) -> `update()` (`:332-356`) -> `write()` -> `saveProgress()` -> `AsyncStorage.setItem`.
Readers of the message: `HomeScreen.tsx:367-369`, `GameScreen.tsx:596-598` (through `useGame.ts:481`), `CampaignScreen.tsx:221-223`, `ShopScreen.tsx:284-286`, `DailySummaryScreen.tsx:539-541`, `LeaderboardScreen.tsx:254`.
Callers ignore the returned boolean (`void progress.…` in `useGame.ts:172-187,318-328`, `SettingsDialog.tsx`), so the message is the only thing the player gets.

Trigger: storage takes more than 10 s per write (or stalls). Change 1 starts write 1; change 2 waits. 10 s after each change the message is on screen for both. Write 1 lands: `setError(null)`. Change 2 is not stored, its timer has fired and cannot fire again. Then write 2 is slow, hangs, or the app is closed.

What can bring the message back or remove the harm (to be tested in Phase 2):
1. write 2 lands: nothing is lost, the gap was temporary;
2. write 2 rejects: `:254` shows the message again;
3. the player makes another change: a new timer, message back 10 s later;
4. none of these if write 2 never answers and the player does nothing, or if the app is closed before write 2 lands.

Platform: on the web build `setItem` is synchronous `localStorage` inside a promise (`async-storage/src/AsyncStorage.ts`), so a write cannot be slow. Android/iOS use the native asynchronous module.

Counterexample `Update_s4_slow_bfs.out` (15 states): 6 SetPreference, 8 StartWrite, 9 SetPreference, 11 SlowWrite (message on), 12 Render (player sees it), 13 SlowWrite (second timer), 14 FinishWrite (`err = "none"`, disk holds change 1 only), 15 StartWrite (change 2 in flight, slow, no message). No injected failure is used.

## Step 2: developer knowledge

- `git blame`: all the lines come from `352be9e` "Fix the bugs found by the Specular run" (PR #8, in this update). No body text on this choice.
- Previous version (`e2d8cde`, `commit()`): no timer, slow writes were never announced. The withdrawn announcement is new behavior.
- Test `tests/state/ProgressProvider.test.tsx` "tells the player when a write gets no answer, and stops once it lands": one write only. No test has a second write waiting.
- No TODO/FIXME or document accepts the early withdrawal. The comment at `:140` states the opposite.

## Step 3: known status

Read-only REST search of `bruno-cadorette/traintrack` (GraphQL search is blocked here): all 8 issues/PRs, all closed and merged; bodies of #7 and #8, comments and reviews of #7 and #8 (none). `main` is still `ed7b97c`: no later fix. Nothing reports this mechanism; it could not exist before PR #8.
The findings store and other findings were not opened, as the task requires.
