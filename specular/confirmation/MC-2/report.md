# MC-2: Replaying an older daily erases today's draft

- **Source**: MC
- **Novelty**: NEW
- **Severity**: Medium, in my assessment (the finding says High). It loses one unfinished board and its start time, never a completion, and the path is narrow.
- **Location**: `src/state/ProgressProvider.tsx:213` (called from `src/game/useGame.ts:151`, reached from `src/screens/DailySummaryScreen.tsx:550`)
- **Reproduction test**: `repro/test_bugMC-2_replay_erases_today.test.tsx`, run with `repro/test_bugMC-2_run.sh`, Level 0

For novelty, I searched `bruno-cadorette/traintrack` read-only. It has no issues, open or closed. None of the six merged PRs or four unmerged branches touches this behaviour, and upstream `main` still has the same code.

## Description

`prepareDailySession` sets `dailyDraft` to null whenever the stored draft has another date, without checking which date is newer. `useGame` calls it on every daily opening, before any move. The summary's Replay button opens its own past date in `daily` mode, so replaying yesterday erases today's board and start time, in memory and in storage.

## Trigger scenario

1. In the evening, the player solves day 1's daily, and its summary shows.
2. They press Menu. React Navigation 7 (routers 7.6.4, `StackRouter.tsx:385-397`) adds a new Home on top, so the summary stays in the stack.
3. After midnight, they start day 2's daily and go back to the menu, which says "En cours".
4. They press Back again, and day 1's summary shows.
5. They press "Rejouer", and day 2's draft is erased.

The app process must stay alive throughout. I tested the Android back key. An iOS swipe back should do the same, but I did not test it. The web build has no equivalent control on Home.

## Developer intent

- **Replacing drafts:** `ARCHITECTURE.md:208` only describes a new date replacing the older draft: "A l'ouverture du defi d'une nouvelle date, elle remplace l'ancien brouillon quotidien."
- **Back button:** section 9 says Android's Back "ne perd pas volontairement la partie".
- **Past days:** the archive screen (`DailyArchiveScreen.tsx:204`) opens past days in `archive` mode, which has its own draft slot. Only the summary's Replay opens them as `daily`.
- **Tests:** `tests/DailySummaryScreen.test.tsx:172` expects Replay to use `daily`, but with a mocked provider and no draft from another day.

## Reproduction result

**PASS: the bug triggered at Level 0 on the first attempt.** The test drives the real `<App />` from empty storage using only buttons, the back key and a simulated clock. The source is unmodified. Storage is the project's in-memory AsyncStorage mock, and "app restarted" means the app was unmounted and mounted again on the same storage.

Command: `repro/test_bugMC-2_run.sh <worktree> "MC-2"` (`repro_bug.log`):
```
[00:07:49] after midnight: played 8 moves of day 2
           stack: Home > DailySummary(2026-11-02) > Home > Game(daily 2026-11-03)
           stored dailyDraft: { date: 2026-11-03, cells played: 8, started: 00:05:00 }
[00:07:50] Back: menu says "En cours" for today
           stack: Home > DailySummary(2026-11-02) > Home
           stored dailyDraft: { date: 2026-11-03, cells played: 8, started: 00:05:00 }
[00:07:51] Back again: the summary of day 1 shows, today still saved
           stack: Home > DailySummary(2026-11-02)
           stored dailyDraft: { date: 2026-11-03, cells played: 8, started: 00:05:00 }
[00:07:52] pressed "Rejouer"; no move made
           stack: Home > Game(daily 2026-11-02)
           stored dailyDraft: null
[00:17:53] Back to the menu, 10 minutes later
           stack: Home
           stored dailyDraft: null
           menu says "En cours": false
[00:17:55] app restarted, today's puzzle opened
           stack: Home > Game(daily 2026-11-03)
           stored dailyDraft: null
           board on screen: 0 cells played (had 8), timer 00:01
BUG TRIGGERED: today's board and start time are gone for good
Tests:       1 skipped, 1 passed, 2 total
```

Control, the same walk without pressing Replay (`repro_control.log`):
```
[00:17:54] app restarted, today's puzzle opened
           stored dailyDraft: { date: 2026-11-03, cells played: 8, started: 00:05:00 }
           board on screen: 8 cells played (had 8), timer 12:54
CONTROL OK: board and start time restored
```

**Match with the counterexample:** the final steps are the same. `MCReplayDaily` (state 26) then `MCInitSession` (state 27) clear day 2's draft and violate `NoOpeningDropsNewerDraft`. One ordering differs: the trace opens the menu before the summary appears, while my run opens it from the summary.

### Checklist
1. **Did Level 0 or 1 alone trigger it?** **Yes**, Level 0.
2. **Was any state injected or source patched?** No, so this does not apply.
3. **Which real consumer sees the wrong outcome?** `HomeScreen.tsx:117` stops showing "En cours", and `useGame.ts:134` opens today's puzzle with an empty board and a new start time.
4. **Is it permanent or masked?** Permanent. The draft was still null 10 minutes later and after the restart, and nothing in memory still holds the board.

## Recommendation

- **Recommended fix:** in `DailySummaryScreen.tsx:550`, open past dates in `archive` mode: `mode: date === getLocalDateKey() ? 'daily' : 'archive'`. In a throwaway copy, today's draft survived both the opening and a move in the replay (`fixB_probe.log`).
- **Side effects:** replay times for past days would go to `archiveBestTimes`, and the existing Replay test needs updating.
- **Not enough alone:** a date check only in `prepareDailySession`. In a second copy, the replay's first move still overwrote today's draft through `saveDailyDraft` (`fixA_probe.log`).
- **Also worth guarding:** `completeDaily` (`ProgressProvider.tsx:244`) clears the draft without checking its date.

The two `fix*_probe.log` files end in FAIL as expected, because the test asserts that the bug is present. `issue.json` is written and passes validation.

---
