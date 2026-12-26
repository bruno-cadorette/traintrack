# CR-D-3: Late Reset saves a draft for the finished daily, so the next replay starts with time already on its clock

- **Source**: Code Review
- **Novelty**: NEW. I searched all 6 upstream PRs (all merged, no other issues) including their comments, plus the git history. Nothing reports this. The nearest is PR #1, which only says restart dialogs are now drawn on the web.
- **Severity**: Low. I suggest lowering it from Medium: the window is short, no completion is lost, and the player can recover.
- **Location**: `src/screens/GameScreen.tsx:315-320`, `src/game/useGame.ts:222` and `263-285`

## Description
The Reset confirmation stays open after the game screen is replaced, and it still holds that game's `dispatch`. `dispatch` checks only the session key (`useGame.ts:222`), so confirming restarts a game that is no longer on screen. That saves a daily draft for a day already completed.

The finding stopped at the stored draft, but there is also a visible effect. "Rejouer" (Replay) on the daily summary (`DailySummaryScreen.tsx:550`) reopens that daily, and `useGame.ts:131-137` takes its start time from the leftover draft. The replay clock therefore includes all the time since the Reset was confirmed.

## Trigger scenario
1. Solve today's daily.
2. While the train runs (about 2 to 6 seconds), open Settings and tap Reset.
3. Leave the confirmation open until the daily summary replaces the game.
4. Confirm Reset. Nothing visible happens.
5. Later, even after restarting the app, tap "Rejouer" on the summary.

## Developer intent
- **Draft removal:** `ARCHITECTURE.md:222` says a completion and the removal of its draft are saved together, so a finished daily should have no draft.
- **Earlier success:** `ARCHITECTURE.md:186` says a restart must not remove an earlier success. That still holds here.
- **Late answers:** no comment, commit or test covers a confirmation answered after its screen is gone.

## Reproduction result
**PASS at Level 0.** I ran the unmodified web build in real Chromium, using only taps, a drag, a reload and waiting. The test only reads storage. The bug appeared in both runs.

Command: `repro/test_bugCR-D-3_run.sh` (exit code 1 means the bug was observed)

```
[control] after "Annuler": {"dailyDraft":null,"completedDaily":{"2026-12-26":"daily-2026-12-26"},"dailyBestTimes":{"2026-12-26":9253}}
[control] REPLAY timer when the board opens: 0 s
[control] REPLAY really lasted 1.7 s from the "Rejouer" tap to the solved board
[control] best time 9253 ms before the replay, 1467 ms after

[stale-reset] summary shown; game screens still in the page: 0; saved: {"dailyDraft":null,"completedDaily":{"2026-12-26":"daily-2026-12-26"},"dailyBestTimes":{"2026-12-26":9254}}
[stale-reset] confirmation still open over the summary: true
[stale-reset] after "Réinitialiser": {"dailyDraft":{"date":"2026-12-26","puzzleId":"daily-2026-12-26","grid":"<25 cells>","startedAtMs":1798256050894},"completedDaily":{"2026-12-26":"daily-2026-12-26"},"dailyBestTimes":{"2026-12-26":9254}}
[stale-reset] REPLAY timer when the board opens: 21 s
[stale-reset] REPLAY really lasted 1.6 s from the "Rejouer" tap to the solved board
[stale-reset] best time 9254 ms before the replay, 9254 ms after

controls behave (no draft, replay starts at 0, faster replay becomes the best time): true
BUG OBSERVED: the late Reset saved a draft for the finished day; the replay clock was already running and the faster replay was not recorded as the best time.
```

- **Expected:** the replay starts at 0 s and a faster solve becomes the best time. Both controls did this: answering "Annuler" (Cancel), and never opening the dialog.
- **Actual:** the replay opened at 21 s, and a 1.6 s solve did not beat the 9.3 s best time.
- **Not run:** the Android/iOS path. It uses the same callback through the system `Alert.alert`, but I only read that code.

## Checklist
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was state injected or source patched?** No.
3. **Which real consumer sees a wrong outcome?** The replay opened from `DailySummaryScreen.tsx:550`. `useGame.ts:131-137` loads the leftover draft, the timer at `GameScreen.tsx:514-516` shows the wrong time, and `completeDaily` (`ProgressProvider.tsx:239-258`) receives the inflated duration.
4. **Is it permanent or masked?** It is not masked on this path.
   - **Draft:** it survives an app restart. Home and the archive hide it, because a completed day opens the summary, but "Rejouer" does not. It goes away once the replay is solved or another day's daily is opened.
   - **Lost time:** the faster result is never corrected. The player can avoid the loss by resetting inside the replay, or replay again afterwards.

## Recommendation
- **Main fix:** make `dispatch` in `useGame` do nothing once its screen has unmounted. Use a mounted ref that is set again on mount, so strict-mode remounts still work.
- **Also useful:** close the open confirmation when `GameScreen` unmounts, so the player isn't asked to reset a game that is gone.
- **Avoid:** blocking drafts for every completed date in `saveDailyDraft`, because that would stop real replays from being saved.
- **Test to add:** answer the Reset dialog after the summary has replaced the game.

---
