# MC-2 investigation (Phase 1 - evidence only, no verdict)

Source under test: worktree at cef8782 (upstream main e2d8cde + one commit pointing the leaderboard at localhost).

## Step 1 - code audit
- `src/state/ProgressProvider.tsx:213-225` `prepareDailySession(date, puzzleId)`: returns early only when `dailyDraft` is null or
  has the same date and puzzle; otherwise commits `{...current, dailyDraft: null}`. There is no comparison of which date is newer.
  `commit` (153-177) updates the ref and state and calls `saveProgress`, so the erase is persisted.
- `src/game/useGame.ts:151-153`: called from the session-initialization effect for every `mode === 'daily'` opening, before any move.
- `src/screens/DailySummaryScreen.tsx:550`: Replay does `navigation.replace('Game', { mode: 'daily', puzzleId, date })` with the
  summary's own route date, whatever today's date is. No confirmation, no date check.
- Same single slot, same missing check, reached right after the opening: `saveDailyDraft` (ProgressProvider.tsx:227-237) and
  `completeDaily` (239-258, `dailyDraft: null`).

### Can yesterday's summary and today's draft coexist? (what the finding stands on)
- GameScreen.tsx:229 replaces the solved game by DailySummary -> stack [Home, Summary(D1)].
- "Menu"/back button on the summary: `navigation.navigate('Home')` (DailySummaryScreen.tsx:466, 558).
- Installed router: @react-navigation/routers 7.6.4 (native 7.4.1; worktree package-lock identical to the installed tree's).
  StackRouter.tsx:369-397 `NAVIGATE`: reuses a route only if it is the *current* one, or if `pop` is set; otherwise pushes.
  So the stack becomes [Home, Summary(D1), Home']. This is CE state 13 (MCOpenMenu), and it is what the code does.
- Home' follows midnight (HomeScreen.tsx:39-79) and opens D2's daily: [Home, Summary(D1), Home', Game(D2)]; a move saves D2's draft.
- Back (GameScreen.tsx:473 goBack / Android back / iOS swipe) -> Home'; Android back or iOS swipe -> Summary(D1); Replay.

### Safeguards looked for
- None on the path: no date check in Replay, useGame or prepareDailySession; no confirmation dialog; Game(D2) was popped, so nothing
  holds D2's grid in memory to save it again; undo history is per screen.
- Limits: the process must stay alive over midnight (stack is not persisted). The web build has no `linking` and Home has no back
  button, so the path is Android back / iOS swipe.

### Trigger scenario
Solve D1's daily late in the evening, press Menu, pass midnight, start D2's daily, leave it with Back, press Back once more
(yesterday's summary shows), press Replay.

## Step 2 - developer knowledge
- ARCHITECTURE.md:208: "Une seule partie quotidienne non terminee est conservee pour la V1. A l'ouverture du defi d'une nouvelle date,
  elle remplace l'ancien brouillon quotidien." -> replacement is described for a *new* date replacing an *old* draft only.
- ARCHITECTURE.md section 9: "Le bouton Retour Android suit la navigation normale et ne perd pas volontairement la partie."
- ARCHITECTURE.md section 4: "Rejouer ne retire jamais le statut termine deja acquis." (about completions, silent on drafts)
- Commit 0f31d61 (archives): "Archives des puzzles du jour en calendrier, sauvegardees a part et sans effet sur la serie." Past days
  opened from DailyArchiveScreen.tsx:204 use mode 'archive' with their own slot; only the summary's Replay opens a past day as 'daily'.
- `prepareDailySession` dates from the initial commit 4be3dc0; no message discusses it. No TODO/FIXME at the sites.
- Tests: tests/DailySummaryScreen.test.tsx:172-177 asserts Replay opens mode 'daily' with the summary's date, with a mocked navigation and
  provider and no draft of another day. tests/game/useGame.test.tsx only uses a mocked prepareDailySession. Nothing covers this case.

## Step 3 - known status
Read-only REST search of github.com/bruno-cadorette/traintrack (2026-12-25): no issues at all (open or closed), no issue or review
comments; 6 PRs, all merged (#1-#6: web build/leaderboard/save transfer, CI x3, hints/toolbox x2), none about daily drafts or replay.
Unmerged branches ccr-85c2254f-lb8htw, ccr-8692a5ff-985u77, claude/csv-import-..., claude/high-scores-... do not change these sites.
Upstream main still has the same code. -> NEW.

MC finding with a real counterexample -> no pre-filter, Phase 2 runs.

# Phase 2 - reproduction record
- `repro/test_bugMC-2_run.sh` (runner) + `repro/test_bugMC-2_replay_erases_today.test.tsx`; Level 0, triggered on the first attempt, no escalation.
- `repro_bug.log`: Replay with no move -> stored dailyDraft null; still null 10 min later and after an app restart; today's board 0 cells, timer 00:01.
- `repro_control.log`: same walk without Replay -> draft, 8 cells and start time restored after an app restart.
- `fixA_probe.log` (throwaway copy, date guard in prepareDailySession only): the opening keeps today's draft, but the first replay move
  overwrites it through saveDailyDraft. The FAIL in this log is expected: the bug assertion no longer holds as written.
- `fixB_probe.log` (throwaway copy, Replay of a past day uses mode 'archive'): today's draft survives the opening and a move. Same expected FAIL.
