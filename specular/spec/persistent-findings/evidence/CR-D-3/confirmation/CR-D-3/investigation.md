# CR-D-3 investigation (evidence only)

Source revision: cef8782 (upstream e2d8cde plus the localhost leaderboard change).

## Step 1: code audit
- `src/screens/GameScreen.tsx:315-320` `confirmRestart` hands `restartPuzzle` to `showAlert`. The callback keeps the `game.dispatch` of the render that opened the dialog. Nothing closes the dialog or cancels the callback when the screen unmounts.
- `src/components/AppAlert.tsx:25-32,35-54`: on the web the dialog is held in module state and drawn by `AlertHost`, mounted in `App.tsx:27` outside the navigator, so it outlives the game screen. On native it is the OS `Alert.alert`, also outside the React tree.
- `src/screens/GameScreen.tsx:221-234`: when the train arrives, a daily game calls `navigation.replace('DailySummary')`, which unmounts the game. An open dialog does not delay this.
- `src/game/useGame.ts:222` is the only guard in `dispatch`: a session-key ref, which stays valid after unmount. `restart` (263-272) clears `completionRequestedRef` and sets `startedAtRef` to now; the initial grid is unsolved, so 284 calls `saveDraft`.
- `src/game/useGame.ts:168-169` -> `src/state/ProgressProvider.tsx:227-237` `saveDailyDraft` writes the draft with no check that the date is already completed.

### Readers of `dailyDraft`
- `HomeScreen.tsx:115-121,239-257`: `dailyDone` wins for both badge and navigation, so the draft is hidden here.
- `DailyArchiveScreen.tsx:195-201`: a completed today opens the summary; the draft is hidden here too.
- `DailySummaryScreen.tsx:548-551` "Rejouer" opens `Game` in `daily` mode for the same date with no completed check. `useGame.ts:131-137` then reads the draft and uses its `startedAtMs`. NOT hidden.
- `ProgressProvider.tsx:213-225` `prepareDailySession` drops the draft only when another day's daily is opened.

### Trigger
Solve the daily; while the train runs (1.8 to 6 s, plus 0.25 s; `TrainRun.tsx:31-35`) open Settings > Reset; the summary replaces the game under the dialog; confirm Reset; press "Rejouer" later.

## Step 2: developer knowledge
- `ARCHITECTURE.md:222`: "Enregistrer la reussite et retirer le brouillon correspondant dans la meme mise a jour du document local." A completed daily should have no draft.
- `ARCHITECTURE.md:186`: a restart must not remove an earlier success (this holds here).
- `ARCHITECTURE.md:221`: Restart is saved as a draft; written for a game in progress.
- Commit 454f4b5 (2026-11-06) introduced `showAlert`/`AlertHost`; its message does not mention a dialog outliving its screen.
- `tests/game/GameScreen.test.tsx` answers the Reset dialog at once, on a mounted game. No test covers a late answer.

## Step 3: known status
Read-only search of github.com/bruno-cadorette/traintrack on 2026-12-26: no issues apart from the 6 pull requests, all merged. Titles, bodies, issue comments and review comments searched for reset/restart/replay/draft/daily/unmount (French and English). The only hit is PR #1 saying restart dialogs are now drawn on the web. Upstream main is still e2d8cde. No report of this mechanism: NEW.
