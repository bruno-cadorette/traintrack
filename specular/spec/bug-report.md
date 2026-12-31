# Bug Report — TrainTrack

## Summary

- Scenarios tested: 8, plus the baseline guarantees
- Bugs found: 22 (7 High, 15 Medium), all from model checking
- Configs run: all 36 `MC_hunt_*.cfg` (6 of them liveness), `MC.cfg`, 26 filtered variants and controls, and 6 liveness follow-ups (`spec/output/cfg/`)
- Every bug also has a real trace: the app's own code took the same path in the harness and the spec accepted it. That shows the path exists; confirming each bug is the job of the next phase.
- The save queue, the baseline guarantees and the serial leaderboard sync hold. Player data is lost where something *outlives its context*: an old game screen, a session after an import, a provider remount, a date read once.

| # | Finding | Severity | Ledger |
|---|---|---|---|
| 1 | A game screen left in the stack overwrites the newer draft of its mode | High | D-4 |
| 2 | Replaying an older daily erases today's draft | High | D-5 |
| 3 | Completing an older daily erases today's draft | High | D-6 |
| 4 | An import does not end the running game, which writes old state into the imported save | High | D-7 |
| 5 | Undo and Redo on a won board bring its draft back | Medium | D-1 |
| 6 | A free board is counted and paid again when boards alternate | Medium | D-2 |
| 7 | A provider remount loses a waiting change and then erases it from storage | High | D-12 |
| 8 | A write that never settles blocks every later save without a message | Medium | D-13 |
| 9 | One failed read at launch means nothing is saved for the whole session | Medium | D-15 |
| 10 | A confirmed import cannot be stored after an unreadable load | Medium | D-14 |
| 11 | A change made while the save is loading is lost | Medium | D-16 |
| 12 | Tickets earned by the first change of a new day are missing from today's total | Medium | D-21 |
| 13 | Setting the date back and forth resets today's tickets | Medium | D-22 |
| 14 | After midnight in the foreground, reminders are planned for the wrong day | Medium | D-23 |
| 15 | An archive screen drawn yesterday credits a past day to the streak | Medium | D-24 |
| 16 | An older score submission can win while the client believes the newest was sent | High | D-26 |
| 17 | A failed score submission is not sent again until something changes | Medium | D-27 |
| 18 | Two overlapping first submissions leave the older values on the server | Medium | D-28 |
| 19 | Clearing the name leaves the old public record on the leaderboard | High | D-29 |
| 20 | Overlapping reminder syncs leave outdated or duplicate notifications | Medium | D-33 |
| 21 | Time away from the app counts as play time | Medium | D-36 |
| 22 | Time since the last move is forgotten when a game is left | Medium | D-37 |

### Answers to the priority questions

| Question | Answer |
|---|---|
| 1. Fast commits, slow or failing writes | While writes settle, storage ends on the newest document or the player is told (`s4_queue`, `s4_settles_live`: complete). It fails after a remount (Bug 7) and when a write never settles (Bug 8). |
| 2. Before or without a good load | A failed load never overwrites the stored save. New progress can be lost: Bug 9, Bug 10, Bug 11. |
| 3. Solve, restart, undo, redo, replay, leave | Each attempt is recorded once and a restart never removes a success. A finished draft can come back (Bug 5; also through an old screen, Bug 1), a free board can count again (Bug 6), and times can be wrong (Bug 21, Bug 22). |
| 4. Date changes | A daily keeps the date it was opened with. Tickets, streak and reminders can be credited to the wrong day (Bug 12, Bug 13, Bug 14, Bug 15), and today's draft can be erased (Bug 2, Bug 3). |
| 5. Import while something runs | Writes and submissions do not mix. The open game does: Bug 4. |
| 6. Submissions | Yes: Bug 16, Bug 17, Bug 18. A new launch repairs all three. A removed name stays public: Bug 19. |
| 7. Reminder syncs | Yes: Bug 20; outdated also without an overlap: Bug 14. |

---

## Bug 1: A game screen left in the stack overwrites the newer draft of its mode

- **Scenario**: Scenario 2
- **Severity**: High
- **Invariant violated**: `SlotKeepsNewestGame`
- **Config**: `MC_hunt_s2_shared_slot.cfg`
- **Counterexample**: 17 states, `spec/output/MC_hunt_s2_shared_slot_bfs.out`
- **Real trace on the same path**: `traces/archive_old_screen.ndjson` (ledger row D-4)

### Trace Summary

- States 6-7: the weekly board is opened (session A, empty grid).
- States 8-10: a menu is pushed above A (Help > Tutorial > Menu); the same weekly board is opened again (session B).
- State 11: the player moves in B; the weekly draft holds B's grid. States 13-14: it is stored.
- States 15-16: Back twice; A is on top again, still with its empty grid.
- State 17: one move in A. A's older grid replaces B's draft.

### Root Cause

`navigate()` pushes a new screen unless its target is already on top, so finished and unfinished games stay mounted. Each `useGame` session keeps its own grid, and `save*Draft` writes the mode's single slot without comparing it with what the slot holds. `ARCHITECTURE.md:120` intends that game screens do not pile up.

Further counterexamples: another board is replaced (`MC_var_s2_archive_board_bfs.out`, 22 states; `MC_var_s2_hell_board_bfs.out`, 21; `MC_var_s2_free_board_bfs.out`, 17); an older grid of the same campaign level (`MC_var_s2_campaign_grid_bfs.out`, 17); a completed board gets its draft back (`CompletedDraftStaysRemoved`, `MC_hunt_s2_revived.cfg`, `MC_hunt_s2_revived_bfs.out`, 17). Control: without a menu above a mounted game nothing is violated (`MC_var_ctl_s2_no_menu_bfs.out`, 2.8 million states, complete).

### Affected Code

- `src/screens/GameScreen.tsx:417-436`: result dialog goes back with `navigate`, not `popTo`
- `src/screens/GameScreen.tsx:604-607`: Help > Tutorial leaves the game mounted
- `src/screens/TutorialScreen.tsx:178`: Menu button pushes a second Home
- `src/game/useGame.ts:161-181`: `saveDraft` writes the session's own grid
- `src/state/ProgressProvider.tsx:227-237`: `saveDailyDraft`, unconditional
- `src/state/ProgressProvider.tsx:260-351`: same for archive, weekly, free, hell

### Recommendation

Return to existing menus with `popTo`/`reset`, so that no old game stays below. As a second guard, let a session save only while it is the latest one opened for its slot.

---

## Bug 2: Replaying an older daily erases today's draft

- **Scenario**: Scenario 2
- **Severity**: High
- **Invariant violated**: `NoOpeningDropsNewerDraft`
- **Config**: `MC_hunt_s2_daily_open.cfg`
- **Counterexample**: 27 states, `spec/output/MC_hunt_s2_daily_open_bfs.out`
- **Real trace on the same path**: `traces/replay_drops_today.ndjson` (ledger row D-5)
- **Condition**: The process stays alive over midnight with the older day still in the stack.

### Trace Summary

- States 6-8: day 1 is opened and solved.
- States 13-14: a menu is pushed above it; midnight passes.
- States 15-17: day 2 is opened from that menu and gets a first move; its draft is saved.
- States 23-25: Back twice; day 1 shows its summary.
- States 26-27: Replay. Opening day 1 sets `dailyDraft` to null: day 2's draft is gone before any move.

### Root Cause

`prepareDailySession` drops every draft whose date differs from the session's, also a newer one. `ARCHITECTURE.md:208` only allows a new date to replace an *older* draft.

Control: `MC_var_ctl_s2_daily_no_menu_bfs.out` holds (complete).

### Affected Code

- `src/state/ProgressProvider.tsx:213-225`: drops any other date
- `src/game/useGame.ts:151-153`: called on every daily opening
- `src/screens/DailySummaryScreen.tsx:550`: Replay opens the older date

### Recommendation

Drop the draft only when its date is older than the date being opened.

---

## Bug 3: Completing an older daily erases today's draft

- **Scenario**: Scenario 2
- **Severity**: High
- **Invariant violated**: `NoCompletionDropsOtherDraft`
- **Config**: `MC_hunt_s2_daily_complete.cfg`
- **Counterexample**: 20 states, `spec/output/MC_hunt_s2_daily_complete_bfs.out`
- **Real trace on the same path**: `traces/old_daily_completes.ndjson` (ledger row D-6)
- **Condition**: The older daily is still mounted when the newer one is started.

### Trace Summary

- States 6-9: day 1 is opened, a menu is pushed above it, midnight passes.
- States 10-12: day 2 is opened and gets a first move; its draft is saved.
- States 18-19: Back twice; day 1 is on top.
- State 20: one stroke solves day 1. `completeDaily` clears `dailyDraft`, which held day 2.

### Root Cause

`completeDaily` writes `dailyDraft: null` unconditionally. Its four siblings (archive, weekly, free, hell) first check that the draft belongs to the completed board.

### Affected Code

- `src/state/ProgressProvider.tsx:239-258`: `dailyDraft: null` at line 244 has no match check
- `src/state/ProgressProvider.tsx:274-277`: the check that `completeArchive` makes

### Recommendation

Clear the draft only if its date and puzzle id match the completed daily.

---

## Bug 4: An import does not end the running game, which writes old state into the imported save

- **Scenario**: Scenario 3
- **Severity**: High
- **Invariant violated**: `ImportIsolation`
- **Config**: `MC_hunt_s3_import.cfg`
- **Counterexample**: 12 states, `spec/output/MC_hunt_s3_import_bfs.out`
- **Real trace on the same path**: `traces/import_during_game.ndjson` (ledger row D-7)

### Trace Summary

- States 6-7: a daily is opened (empty grid).
- State 8: the player imports a save from Settings inside the game. The document now holds the imported draft of the same day.
- State 12: one move. The pre-import grid and start time replace the imported draft.

### Root Cause

`replaceProgress` swaps the document only. The mounted session keeps its grid, start time, hint flag and latch, because its initialization effect returns while the session key is unchanged. Its next move, hint, reset or win is written into the imported save.

Further counterexamples: a win on the old board is credited to the imported save (`NoOldSolveInImportedSave`, `MC_hunt_s3_import_solve_bfs.out`, 12 states; for a hell level `MC_var_s3_hell_solve_bfs.out`, 12); Reset keeps the old hint flag (`MC_var_s3_hint_bfs.out`, 16). Second trace: `import_then_solve`. The save queue itself never mixes documents: `MC_hunt_s3_import_queue.cfg` is complete without a violation.

### Affected Code

- `src/state/ProgressProvider.tsx:516-523`: `replaceProgress` leaves sessions alone
- `src/game/useGame.ts:104-107`: no re-initialization while the key is unchanged
- `src/game/useGame.ts:161-208`: `saveDraft` and `recordCompletion` use the old refs
- `src/screens/GameScreen.tsx:611`: the settings dialog, with the import, opens inside a game

### Recommendation

After a confirmed import, reset navigation to Home, or add an import counter to the session key so that mounted games start again from the imported document.

---

## Bug 5: Undo and Redo on a won board bring its draft back

- **Scenario**: Scenario 1
- **Severity**: Medium
- **Invariant violated**: `NoDraftForSolvedBoard`
- **Config**: `MC_hunt_s1_won_board.cfg`
- **Counterexample**: 16 states, `spec/output/MC_hunt_s1_won_board_bfs.out`
- **Real trace on the same path**: `traces/won_board_redo.ndjson` (ledger row D-1)

### Trace Summary

- States 6-8: a weekly board is opened and solved; the draft slot is empty and the win is recorded.
- State 12: the board is changed after the win; an unsolved draft is saved.
- State 16: Undo solves it again. `recordCompletion` returns early, so the draft stays.
- In the daily mode only the toolbox can do this: win, Undo, then solve again (`MC_var_s1_daily_bfs.out`, 17 states).

### Root Cause

`dispatch` saves a draft for every unsolved grid, also after a win. Only the `complete*` functions remove a draft, and `completionRequestedRef` stops a second call in the same session. `ARCHITECTURE.md:222` asks that the win and the removal of the draft go together. The train overlay blocks the board, but not the toolbox.

Also in the campaign: `MC_var_s1_campaign_bfs.out` (16 states). Second trace: `free_resume_solved`.

### Affected Code

- `src/game/useGame.ts:281-285`: saves a draft after a win
- `src/game/useGame.ts:184-187`: the latch skips the removal
- `src/screens/GameScreen.tsx:563-579`: toolbox stays active on a won board

### Recommendation

Do not save drafts while the completion latch is set (only Restart clears it), and disable the toolbox while the board is solved.

---

## Bug 6: A free board is counted and paid again when boards alternate

- **Scenario**: Scenario 1
- **Severity**: Medium
- **Invariant violated**: `FreeBoardCountedOnce`
- **Config**: `MC_hunt_s1_free_twice.cfg`
- **Counterexample**: 25 states, `spec/output/MC_hunt_s1_free_twice_bfs.out`
- **Real trace on the same path**: `traces/free_counted_twice.ndjson` (ledger row D-2)

### Trace Summary

- States 6-8: free board 1 is solved; `freeSolves` is 1 and the last solved id is 1.
- States 12-15: from the menu, free board 2 is opened and solved; the last solved id is 2.
- States 19-21: Back twice to board 1; reset.
- State 25: board 1 is solved again and counted again: 3 solves for 2 boards.

### Root Cause

`completeFree` compares only with `freeLastSolvedId`, the last solved board. `ProgressProvider.tsx:81` promises "once, whatever the number of replays".

Control: with one free board the invariant holds (`MC_var_ctl_s1_one_board_bfs.out`, complete).

### Affected Code

- `src/state/ProgressProvider.tsx:326-343`: only the last solved id is remembered (line 331)
- `src/state/ProgressProvider.tsx:81`: the stated promise

### Recommendation

Remember every rewarded id of the session, or mark the session as already counted, so that a restart of the same screen never counts again.

---

## Bug 7: A provider remount loses a waiting change and then erases it from storage

- **Scenario**: Scenario 4
- **Severity**: High
- **Invariant violated**: `AcknowledgedIsKept`
- **Config**: `MC_hunt_s4_remount_erase.cfg`
- **Counterexample**: 14 states, `spec/output/MC_hunt_s4_remount_erase_bfs.out`
- **Real trace on the same path**: `traces/remount_loses_change.ndjson` (ledger row D-12)
- **Condition**: Needs a remount in a living JavaScript runtime while a write is pending, for example an Android activity that is recreated after a font-size or display change. The harness remounted the tree; this was not run on a device.

### Trace Summary

- State 6: change 1 is committed and waits in the module-level queue.
- State 7: the provider is mounted again in the same JavaScript runtime.
- States 8-9: the new provider reads the old document from disk and shows it; change 1 is missing.
- State 12: change 2, based on the old document, takes over the waiting entry.
- States 13-14: the write succeeds. Change 1 is not on disk, although its caller got `true`.

### Root Cause

`loadProgress` reads storage without waiting for the write queue, which lives at module level and survives a remount. The new provider then builds on a document that is older than the queued one, and its next commit overwrites it.

Earlier on the same path: `HydrationKeepsCommits` (`MC_hunt_s4_remount_bfs.out`, 9 states) and `StoredNewestOrTold` (`MC_hunt_s4_remount_cont1.out`, 13). Second variant, the change is stored first and then erased: `DiskNeverOlder` (`MC_hunt_s4_remount_cont3.out`, 16). Control without a remount: holds (`MC_var_ctl_s4_no_remount_bfs.out`).

### Affected Code

- `src/state/ProgressProvider.tsx:132-151`: loads on mount without looking at the queue
- `src/storage/progressStorage.ts:563-568`: `getItem` without waiting for `writeQueue`
- `src/storage/progressStorage.ts:610-668`: module-level queue; callers of a waiting entry share its result

### Recommendation

Let `loadProgress` wait for the write queue to be empty before reading, or return the waiting document.

---

## Bug 8: A write that never settles blocks every later save without a message

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Invariant violated**: `SaveSettlesOrTold` (liveness, the cfg's `PROPERTY`)
- **Config**: `MC_hunt_s4_hang_live.cfg`
- **Counterexample**: 12 states, `spec/output/MC_hunt_s4_hang_live_bfs.out`
- **Real trace on the same path**: `traces/write_never_answers.ndjson` (ledger row D-13)
- **Condition**: Needs a storage call that never answers. Rejected or slow calls are handled correctly.

### Trace Summary

- States 6-8: change 1 is committed and its `setItem` starts.
- State 9: change 2 is committed and waits.
- State 11: the `setItem` promise will never settle.
- State 12: stuttering. No action is enabled that could finish the write; both callers wait forever and no message is shown.

### Root Cause

The queue awaits the previous write without a timeout, and `commit` reports only writes that settle. Every later snapshot merges into the waiting entry, which is never written.

Same result with one more change allowed (`MC_hang_up1_live_bfs.out`). Control `MC_hunt_s4_settles_live.cfg` holds when writes settle or are rejected (complete; premise reachable).

### Affected Code

- `src/storage/progressStorage.ts:621-637`: no timeout around `setItem`
- `src/storage/progressStorage.ts:653-657`: later snapshots join the blocked entry
- `src/state/ProgressProvider.tsx:161-174`: reports settled writes only

### Recommendation

Give a write a time limit after which the player is told and the newest snapshot is written again.

---

## Bug 9: One failed read at launch means nothing is saved for the whole session

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Invariant violated**: `SaveSettlesOrTold` (liveness, the cfg's `PROPERTY`)
- **Config**: `MC_hunt_s4_readfail_live.cfg`
- **Counterexample**: 13 states, `spec/output/MC_hunt_s4_readfail_live_bfs.out`
- **Real trace on the same path**: `traces/read_fails_once.ndjson` (ledger row D-15)
- **Condition**: Severity depends on how the message is read: the player is told that progress is unavailable, not that new progress is lost.

### Trace Summary

- States 2-3: `getItem` rejects once; the app starts with an empty document and `canPersist` false.
- States 9 and 11: the player makes changes. `commit` returns before the queue.
- State 13: stuttering. Storage works again, but no action reads or writes it any more.

### Root Cause

`canPersistRef` is decided once, at hydration. Refusing to overwrite the save is intended (`ARCHITECTURE.md:226`), but nothing retries the load, so a passing error costs the whole session.

Same result with one more change allowed (`MC_readfail_up1_live_bfs.out`).

### Affected Code

- `src/storage/progressStorage.ts:566-576`: a rejected read gives `canPersist: false`
- `src/state/ProgressProvider.tsx:132-159`: one load per mount; `commit` returns `false` without a new message

### Recommendation

Retry the load after a rejected read, before the first change if possible, and say clearly that this session is not being saved.

---

## Bug 10: A confirmed import cannot be stored after an unreadable load

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Invariant violated**: `ConfirmedImportCanBeStored`
- **Config**: `MC_hunt_s4_load.cfg`
- **Counterexample**: 10 states, `spec/output/MC_hunt_s4_load_bfs.out`
- **Real trace on the same path**: `traces/unreadable_save_import.ndjson` (ledger row D-14)

### Trace Summary

- States 2-3: the load fails; `canPersist` is false.
- State 9: the player imports a save and confirms "Replace".
- State 10: storage works, nothing is pending, and the import is not on disk.
- With a stored document that is itself unreadable the same happens at every launch (`MC_var_s4_bad_save_bfs.out`, 10 states).

### Root Cause

`replaceProgress` goes through the same `commit`, which refuses to write while `canPersistRef` is false. A confirmed replacement is not a silent overwrite, but it is treated like one.

### Affected Code

- `src/state/ProgressProvider.tsx:157-159`: no write while `canPersistRef` is false
- `src/state/ProgressProvider.tsx:516-523`: import uses the ordinary `commit`
- `src/storage/progressStorage.ts:586-601`: unreadable or incompatible document

### Recommendation

Set `canPersistRef` to true when the player confirms a replacement.

---

## Bug 11: A change made while the save is loading is lost

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Invariant violated**: `HydrationKeepsCommits`
- **Config**: `MC_hunt_s4_early_ui.cfg`
- **Counterexample**: 4 states, `spec/output/MC_hunt_s4_early_ui_bfs.out`
- **Real trace on the same path**: `traces/setting_while_loading.ndjson` (ledger row D-16)
- **Condition**: Needs a menu that is visible while the save loads. The native splash screen normally covers a cold start, and the web build loads at once, so the window is narrow: a slow read, or a remount.

### Trace Summary

- State 2: the read has answered; the document is not applied yet.
- State 3: the player changes a setting. `commit` updates the ref and returns `false`.
- State 4: hydration replaces the ref. The change is gone and no message is shown.

### Root Cause

Hydration overwrites `progressRef` without looking at commits made before it, and the settings, shop, archive, statistics and leaderboard buttons are not disabled while loading.

### Affected Code

- `src/state/ProgressProvider.tsx:139-143`: replaces the ref
- `src/state/ProgressProvider.tsx:153-159`: a commit before hydration returns `false` silently
- `src/screens/HomeScreen.tsx:371-406`: buttons without `disabled={progress.isLoading}`

### Recommendation

Disable these buttons while loading, as the play buttons already are, or apply early commits on top of the loaded document.

---

## Bug 12: Tickets earned by the first change of a new day are missing from today's total

- **Scenario**: Scenario 5
- **Severity**: Medium
- **Invariant violated**: `DayTicketsExact`
- **Config**: `MC_hunt_s5_tickets.cfg`
- **Counterexample**: 10 states, `spec/output/MC_hunt_s5_tickets_bfs.out`
- **Real trace on the same path**: `traces/midnight_ticket_day.ndjson` (ledger row D-21)

### Trace Summary

- State 6: midnight passes with the app open.
- State 7: the first change of the new day earns tickets (here the first purchase, which pays the "new-look" achievement).
- States 8-9: only now does the ticket-day effect run. It takes the total *with* the new tickets as the start of the day: today counts 0.
- With a daily solved in one stroke: `MC_var_s5_ticket_solve_bfs.out`, 12 states.

### Root Cause

`LeaderboardSync` notices a new day only in an effect that follows a document change, and `startTickets` is computed from the document that already contains that change.

Control: if the ticket day starts before anything is earned, the invariant holds (`MC_var_ctl_s5_tickets_bfs.out`, complete).

### Affected Code

- `src/leaderboard/LeaderboardSync.tsx:23-34`: start of the day taken after the change
- `src/leaderboard/stats.ts:26-32`: today = earned minus start

### Recommendation

Start the ticket day from a midnight timer and on resume, or in `commit`, from the document *before* the first change of the day.

---

## Bug 13: Setting the date back and forth resets today's tickets

- **Scenario**: Scenario 5
- **Severity**: Medium
- **Invariant violated**: `DayTicketsExact`
- **Config**: `MC_hunt_s5_clock_back.cfg`
- **Counterexample**: 18 states, `spec/output/MC_hunt_s5_clock_back_bfs.out`
- **Real trace on the same path**: `traces/clock_goes_back.ndjson` (ledger row D-22)
- **Condition**: Needs a time zone or clock change that crosses midnight, with a document change on each date.

### Trace Summary

- States 6-8: a daily is solved on day 1 (25 tickets).
- States 13-16: midnight; a change on day 2 starts the ticket day 2.
- State 18: the local date is day 1 again. Today's total is 0 instead of 25, and the next change makes 25 the start of day 1.

### Root Cause

Only one ticket day is stored, and any other date replaces it, also an earlier one.

### Affected Code

- `src/leaderboard/LeaderboardSync.tsx:30-33`: any different date starts a new day
- `src/state/ProgressProvider.tsx:505-514`: `setTicketDay` keeps one day

### Recommendation

Do not move the ticket day backwards, or keep the start value of the previous day.

---

## Bug 14: After midnight in the foreground, reminders are planned for the wrong day

- **Scenario**: Scenario 5
- **Severity**: Medium
- **Invariant violated**: `ReminderDayAgrees`
- **Config**: `MC_hunt_s5_reminder.cfg`
- **Counterexample**: 14 states, `spec/output/MC_hunt_s5_reminder_bfs.out`
- **Real trace on the same path**: `traces/reminder_solved_after_midnight.ndjson` (ledger row D-23)

### Trace Summary

- States 5-7: reminders are scheduled for days 1, 2 and 3.
- State 8: midnight with the app in the foreground.
- States 9-11: day 2 is opened and solved.
- State 14: idle. No sync ran, because `today` is still day 1 in `DailyReminderSync`: the reminder of day 2 will ring although day 2 is solved.
- Reverse case (`NoReminderMissing`, `MC_hunt_s5_reminder_missing_bfs.out`, 17 states): day 1 is solved after midnight, and the sync removes the reminder of day 2, which is unsolved.

### Root Cause

`DailyReminderSync` refreshes `today` only when the app becomes active, while `syncDailyReminders` uses the real current time. After midnight the two disagree. `HomeScreen` has a midnight timer; this component has none.

Second trace: `reminder_yesterday_after_midnight`. Control: whenever `today` is right the reminders agree (`MC_var_ctl_s5_reminder_bfs.out`, complete).

### Affected Code

- `src/state/DailyReminderSync.tsx:16-32`: `today` changes only on AppState "active"
- `src/state/DailyReminderSync.tsx:34-45`: plan computed from the old `today`
- `src/app/reminders.ts:36-39`: the flag is applied to the real current day

### Recommendation

Refresh `today` with the same midnight timer that `HomeScreen` uses.

---

## Bug 15: An archive screen drawn yesterday credits a past day to the streak

- **Scenario**: Scenario 5
- **Severity**: Medium
- **Invariant violated**: `StreakOnlyFromTheDay`
- **Config**: `MC_hunt_s5_streak.cfg`
- **Counterexample**: 9 states, `spec/output/MC_hunt_s5_streak_bfs.out`
- **Real trace on the same path**: `traces/stale_archive.ndjson` (ledger row D-24)

### Trace Summary

- State 6: midnight passes while the archive screen is open.
- State 7: the player taps the day still marked as today. It opens in the daily mode.
- State 9: solving it fills `completedDaily` for a day that is over: one streak day and 25 tickets, instead of an archive result with 10.

### Root Cause

`DailyArchiveScreen` reads the date only while rendering, and neither `useGame` nor `completeDaily` checks the date of a daily when it is opened.

Control: with a screen drawn today the invariant holds (`MC_var_ctl_s5_streak_bfs.out`, complete).

### Affected Code

- `src/screens/DailyArchiveScreen.tsx:182`: `today` read during render
- `src/screens/DailyArchiveScreen.tsx:193-205`: `openDay` compares with that value

### Recommendation

Read the date again inside `openDay`, and render the screen again at midnight and on resume.

---

## Bug 16: An older score submission can win while the client believes the newest was sent

- **Scenario**: Scenario 6
- **Severity**: High
- **Invariant violated**: `BelievedCurrentIsCurrent`
- **Config**: `MC_hunt_s6_overlap.cfg`
- **Counterexample**: 15 states, `spec/output/MC_hunt_s6_overlap_bfs.out`
- **Real trace on the same path**: `traces/submissions_swap.ndjson` (ledger row D-26)

### Trace Summary

- States 6-7: the first submission ("ann") is sent and stays under way.
- States 8-11: the name becomes "bob"; two seconds later a second submission is sent.
- States 12-13: the server applies "bob" first and "ann" after it.
- States 14-15: both answers are 200. The client holds "bob" as sent, the server keeps "ann".

### Root Cause

Every debounced change starts its own request, with no sequence number, no single-flight rule and no read-back. Aborting after 10 seconds does not recall a request that the server already has.

Without two awaited requests, through a timeout: `MC_var_s6_late_request_bfs.out` (15 states), trace `submission_applied_late`. `MC_hunt_s6_restart.cfg` holds: a new launch repairs the record.

### Affected Code

- `src/leaderboard/LeaderboardSync.tsx:46-60`: a new send does not wait for the one under way
- `src/leaderboard/api.ts:114-139`: plain PATCH, last applied wins
- `src/leaderboard/api.ts:52-79`: a client timeout does not undo a request

### Recommendation

Allow one submission at a time and send the newest key when the previous one has settled; after a timeout, send again.

---

## Bug 17: A failed score submission is not sent again until something changes

- **Scenario**: Scenario 6
- **Severity**: Medium
- **Invariant violated**: `RecordConverges` (liveness, the cfg's `PROPERTY`)
- **Config**: `MC_hunt_s6_failure_live.cfg`
- **Counterexample**: 14 states, `spec/output/MC_hunt_s6_failure_live_bfs.out`
- **Real trace on the same path**: `traces/submission_never_retried.ndjson` (ledger row D-27)

### Trace Summary

- States 7-12: the name changes and the submission is sent.
- State 13: the network fails once; `lastSentRef` goes back to null.
- State 14: stuttering. The network works again, but no timer is set and nothing sends the record.

### Root Cause

Resetting `lastSentRef` does not run the effect again, because the effect depends only on `key`. The comment at line 53 shows that this is a choice; it contradicts the component's stated goal, "keeps the player's leaderboard record up to date".

As a state, checked without fairness: `MC_var_s6_failed_stays_bfs.out` (8 states). Same with two name changes (`MC_failure_up1_live_bfs.out`). Control `MC_hunt_s6_serial_live.cfg` holds (complete; premise reachable).

### Affected Code

- `src/leaderboard/LeaderboardSync.tsx:50-60`: no retry after a failure

### Recommendation

Retry with a growing delay, and on resume or when the network returns.

---

## Bug 18: Two overlapping first submissions leave the older values on the server

- **Scenario**: Scenario 6
- **Severity**: Medium
- **Invariant violated**: `RecordConverges` (liveness, the cfg's `PROPERTY`)
- **Config**: `MC_hunt_s6_first_live.cfg`
- **Counterexample**: 26 states, `spec/output/MC_hunt_s6_first_live_bfs.out`
- **Real trace on the same path**: `traces/first_submission_race.ndjson` (ledger row D-28)
- **Condition**: The 400 answer to a duplicate id is PocketBase's rule as built into the stub; the real server was not contacted.

### Trace Summary

- States 6-13: first submission ever ("ann"): the PATCH gets 404.
- States 11-20: the name becomes "bob"; its PATCH also gets 404. Both now send a POST with the same id.
- States 22-23: the POST of "ann" creates the record; the POST of "bob" is refused with 400.
- States 24-26: the refusal is treated as a failure and never retried: stuttering with "ann" on the server.

### Root Cause

`submitScore` falls back only from PATCH 404 to POST. A create that is refused because the record exists does not go back to PATCH, and the failure is not retried.

As a state: `MC_var_s6_first_race_bfs.out` (21 states). Same with two name changes (`MC_first_up1_live_bfs.out`).

### Affected Code

- `src/leaderboard/api.ts:126-138`: no fallback when the create is refused
- `src/leaderboard/LeaderboardSync.tsx:50-57`: no retry

### Recommendation

When the create is refused, PATCH again; one submission at a time also prevents the case.

---

## Bug 19: Clearing the name leaves the old public record on the leaderboard

- **Scenario**: Scenario 6
- **Severity**: High
- **Invariant violated**: `NoNameNoRecord`
- **Config**: `MC_hunt_s6_name.cfg`
- **Counterexample**: 9 states, `spec/output/MC_hunt_s6_name_bfs.out`
- **Real trace on the same path**: `traces/name_cleared.ndjson` (ledger row D-29)

### Trace Summary

- Initial state: the player "ann" has a record on the server.
- State 7: the player empties the name field.
- State 9: the submission becomes null, so nothing is sent. Idle, and the server still shows "ann" with all totals.

### Root Cause

Without a name the submission is null, and there is no other request that could remove or blank the record. The server's delete rule is locked (`docs/leaderboard-api.md:36`). The setting says "Leave empty to stay off it".

### Affected Code

- `src/leaderboard/LeaderboardSync.tsx:40-44`: no name, no submission
- `src/screens/LeaderboardScreen.tsx:128-140`: shows the old row next to the invitation to pick a name
- `src/app/locale.ts:589`: "Shown on the online leaderboard. Leave empty to stay off it."

### Recommendation

When a name is cleared after a record was sent, send one last update that blanks the row, and leave blank names out of the boards.

---

## Bug 20: Overlapping reminder syncs leave outdated or duplicate notifications

- **Scenario**: Scenario 7
- **Severity**: Medium
- **Invariant violated**: `ScheduledMatchesPlan`
- **Config**: `MC_hunt_s7_reminders.cfg`
- **Counterexample**: 11 states, `spec/output/MC_hunt_s7_reminders_bfs.out`
- **Real trace on the same path**: `traces/reminder_syncs_overlap.ndjson` (ledger row D-33)
- **Condition**: Needs two plan changes within one native round trip.

### Trace Summary

- States 5-6: the sync of the launch (reminders on, 18:00) has cancelled and waits for the permission answer.
- States 7-9: the player switches reminders off; a second sync starts.
- State 10: the second sync cancels (nothing is scheduled yet) and ends.
- State 11: the first sync schedules its reminders. Reminders are off, and three are queued.
- With two hour choices: two reminders on every day (`MC_var_s7_two_hours_bfs.out`, 12 states).

### Root Cause

Each plan change starts "cancel all, ask permission, schedule all" without waiting for the running sync, and a sync never checks whether its plan is still the latest.

Resuming on a new day while the launch sync runs is a further trigger. Control: syncs that never overlap match the plan (`MC_var_ctl_s7_serial_bfs.out`, complete).

### Affected Code

- `src/app/reminders.ts:75-109`: three awaits between cancel and schedule
- `src/state/DailyReminderSync.tsx:34-45`: starts a sync without waiting

### Recommendation

Run syncs one after the other and skip those that are no longer the latest.

---

## Bug 21: Time away from the app counts as play time

- **Scenario**: Scenario 8
- **Severity**: Medium
- **Invariant violated**: `NoTimeTooLong`
- **Config**: `MC_hunt_s8_time_long.cfg`
- **Counterexample**: 11 states, `spec/output/MC_hunt_s8_time_long_bfs.out`
- **Real trace on the same path**: `traces/clock_runs_while_away.ndjson` (ledger row D-36)

### Trace Summary

- States 6-7: the weekly board is opened.
- States 8-10: the app goes to the background, one unit of time passes, the app comes back.
- State 11: the board is solved at once and recorded with 1 unit; the player spent 0.

### Root Cause

The clock is `Date.now()` minus a virtual start. Nothing pauses it while the app is in the background or another screen covers the game. `useGame.ts:119` says that a weekly board "counts only the time actually spent on it".

Campaign: `MC_var_s8_long_campaign_bfs.out` (11 states). Combined invariant: `RecordedTimeIsPlayTime`, `MC_hunt_s8_clock_bfs.out`. Control: one opening, never away (`MC_var_ctl_s8_stay_bfs.out`, complete).

### Affected Code

- `src/game/useGame.ts:109-130`: virtual start for campaign, weekly, free and hell
- `src/game/useGame.ts:156-159`: elapsed = wall time since then

### Recommendation

Add up play time while the screen is focused and the app is active, and use that for drafts and results.

---

## Bug 22: Time since the last move is forgotten when a game is left

- **Scenario**: Scenario 8
- **Severity**: Medium
- **Invariant violated**: `NoTimeTooShort`
- **Config**: `MC_hunt_s8_time_short.cfg`
- **Counterexample**: 12 states, `spec/output/MC_hunt_s8_time_short_bfs.out`
- **Real trace on the same path**: `traces/clock_forgets_study_time.ndjson` (ledger row D-37)

### Trace Summary

- Weekly (`MC_var_s8_short_weekly_bfs.out`, 12 states): the board is opened, and one unit of time passes while the player studies it.
- The player leaves without a move and opens the board again: the clock starts at 0.
- The board is solved in one stroke and recorded with 0 units; the player spent 1.

### Root Cause

Elapsed time and start time are written only together with a grid change. Nothing is saved when a board is opened or left.

Campaign: `MC_var_s8_short_campaign_bfs.out` (12 states).

### Affected Code

- `src/game/useGame.ts:161-181`: time is saved only with a grid change
- `src/game/useGame.ts:109-138`: without a draft the clock starts now

### Recommendation

Save the draft, or only its time, when the screen loses focus or the app goes to the background, and a first draft when a daily is opened.

---

## Not Reproduced

| Scenario | Config | States Explored | Result |
|---|---|---|---|
| Baseline | `MC.cfg` | BFS, 5,441,975 distinct, depth 51, complete | No violation. Queue, loading, daily sessions, menus, one new day, one kill, one failed read and write (`MC_run3.out`) |
| Baseline (brief MC-18) | `MC_hunt_baseline.cfg` | BFS, 5,963,794 distinct, depth 61, complete | No violation. `SuccessIsMonotone`, `SolveRecordedOnce`, `DailyKeepsOpeningDate`, `FailedLoadNeverOverwrites` and the rest hold |
| 4: rejected and slow writes, kill (brief MC-6) | `MC_hunt_s4_queue.cfg` | BFS, 5,102,186 distinct, depth 50, complete | No violation. The queue is correct while calls settle |
| 4: every commit settles, liveness (brief MC-6) | `MC_hunt_s4_settles_live.cfg` | BFS, 212 distinct, depth 17, complete | No violation. BFS finished; premise reachable (`MC_premise_settles_live_bfs.out`) |
| 3 and 4: import against pending writes (brief MC-5) | `MC_hunt_s3_import_queue.cfg` | BFS, 627,081 distinct, depth 36, complete | No violation. An import never mixes with a write in flight, a waiting snapshot, a kill or a new day |
| 6: a restart repairs the record (brief MC-14) | `MC_hunt_s6_restart.cfg` | BFS, 1,623,427 distinct, depth 52, complete | No violation |
| 6: serial submissions converge, liveness (brief MC-14) | `MC_hunt_s6_serial_live.cfg` | BFS, 267 distinct, depth 27, complete | No violation. BFS finished; premise reachable (`MC_premise_serial_live_bfs.out`) |
| 3: import between a render and its effects (brief MC-5) | `MC_hunt_s3_import_effects.cfg` | BFS, violation after 8 states; complete after the property is dropped | `ImportIsolation` violated, **not counted**. The cfg lets a press land between a React render and its effects. The harness could not produce this, and code analysis found no way to do it through the interface |
| 2: session opened from an old render | `MC_hunt_render_gap.cfg` | BFS, violation after 14 states; complete after the property is dropped | `SlotKeepsNewestGame` violated, **not counted**. The cfg switches React's batching off. All 40 real traces replay with batching on |
| 4: StrictMode double mount | `MC_hunt_strict_mode.cfg` | BFS, violation after 8 states; complete after four properties are dropped | `HydrationKeepsCommits` and others violated, **not counted**. The app does not use StrictMode; a build that did would lose changes made between the two loads |
| Two browser tabs (D-20) | none | — | Not testable: the model has one app instance, as the guidance assumes. Needs two tabs on the web build |
| Two devices with one player id (D-9) | none | — | Not testable: needs a second client |
| Other ledger rows marked `CR` | none | — | Not modeled (brief §6.2); they go to Bug Confirmation directly |

## Coverage per config

For each violated config the violated property was then dropped and the rest checked again (`_cont` runs), until the state space was complete or the time budget was used. Only `s2_shared_slot` needed the budget; a 30 min simulation followed.

| Run | Explored | Result |
|---|---|---|
| `MC_hunt_baseline_bfs.out` | BFS, 5,963,794 distinct, depth 61, complete | No violation |
| `MC_hunt_render_gap_bfs.out` | BFS, 173 distinct, depth 14, stopped at the violation | **SlotKeepsNewestGame** violated |
| `MC_hunt_render_gap_cont1.out` | BFS, 2,991 distinct, depth 32, complete | No violation |
| `MC_hunt_s1_free_twice_bfs.out` | BFS, 2,337 distinct, depth 25, stopped at the violation | **FreeBoardCountedOnce** violated |
| `MC_hunt_s1_free_twice_cont1.out` | BFS, 5,002 distinct, depth 42, complete | No violation |
| `MC_hunt_s1_won_board_bfs.out` | BFS, 2,074 distinct, depth 16, stopped at the violation | **NoDraftForSolvedBoard** violated |
| `MC_hunt_s1_won_board_cont1.out` | BFS, 13,012 distinct, depth 38, complete | No violation |
| `MC_hunt_s2_daily_complete_bfs.out` | BFS, 3,855 distinct, depth 20, stopped at the violation | **NoCompletionDropsOtherDraft** violated |
| `MC_hunt_s2_daily_complete_cont1.out` | BFS, 64,249 distinct, depth 52, complete | No violation |
| `MC_hunt_s2_daily_open_bfs.out` | BFS, 29,155 distinct, depth 27, stopped at the violation | **NoOpeningDropsNewerDraft** violated |
| `MC_hunt_s2_daily_open_cont1.out` | BFS, 58,238 distinct, depth 49, complete | No violation |
| `MC_hunt_s2_revived_bfs.out` | BFS, 1,277 distinct, depth 17, stopped at the violation | **CompletedDraftStaysRemoved** violated |
| `MC_hunt_s2_revived_cont1.out` | BFS, 136,107 distinct, depth 53, complete | No violation |
| `MC_hunt_s2_shared_slot_bfs.out` | BFS, 40,336 distinct, depth 17, stopped at the violation | **SlotKeepsNewestGame** violated |
| `MC_hunt_s2_shared_slot_cont1_bfs.out` | BFS, 11,807,636 distinct, depth 36, 30 min budget used, 1,257,682 left in the queue | No violation |
| `MC_hunt_s2_shared_slot_cont1_sim.out` | simulation, 14,304,151 states in 364,675 traces (mean length 43), 30 min | No violation |
| `MC_hunt_s3_import_bfs.out` | BFS, 831 distinct, depth 12, stopped at the violation | **ImportIsolation** violated |
| `MC_hunt_s3_import_cont1.out` | BFS, 163,858 distinct, depth 43, complete | No violation |
| `MC_hunt_s3_import_effects_bfs.out` | BFS, 339 distinct, depth 8, stopped at the violation | **ImportIsolation** violated |
| `MC_hunt_s3_import_effects_cont1.out` | BFS, 1,565 distinct, depth 15, complete | No violation |
| `MC_hunt_s3_import_queue_bfs.out` | BFS, 627,081 distinct, depth 36, complete | No violation |
| `MC_hunt_s3_import_solve_bfs.out` | BFS, 832 distinct, depth 12, stopped at the violation | **NoOldSolveInImportedSave** violated |
| `MC_hunt_s3_import_solve_cont1.out` | BFS, 163,858 distinct, depth 43, complete | No violation |
| `MC_hunt_s4_early_ui_bfs.out` | BFS, 53 distinct, depth 4, stopped at the violation | **HydrationKeepsCommits** violated |
| `MC_hunt_s4_early_ui_cont1.out` | BFS, 1,527 distinct, depth 22, complete | No violation |
| `MC_hunt_s4_hang_live_bfs.out` | BFS, 31 distinct, depth 13, stopped at the violation | **SaveSettlesOrTold** violated |
| `MC_hunt_s4_load_bfs.out` | BFS, 425 distinct, depth 10, stopped at the violation | **ConfirmedImportCanBeStored** violated |
| `MC_hunt_s4_load_cont1.out` | BFS, 5,199 distinct, depth 25, complete | No violation |
| `MC_hunt_s4_queue_bfs.out` | BFS, 5,102,186 distinct, depth 50, complete | No violation |
| `MC_hunt_s4_readfail_live_bfs.out` | BFS, 34 distinct, depth 12, stopped at the violation | **SaveSettlesOrTold** violated |
| `MC_hunt_s4_remount_bfs.out` | BFS, 30 distinct, depth 9, stopped at the violation | **HydrationKeepsCommits** violated |
| `MC_hunt_s4_remount_cont1.out` | BFS, 125 distinct, depth 13, stopped at the violation | **StoredNewestOrTold** violated |
| `MC_hunt_s4_remount_cont2.out` | BFS, 167 distinct, depth 14, stopped at the violation | **AcknowledgedIsKept** violated |
| `MC_hunt_s4_remount_cont3.out` | BFS, 244 distinct, depth 16, stopped at the violation | **DiskNeverOlder** violated |
| `MC_hunt_s4_remount_cont4.out` | BFS, 325 distinct, depth 20, complete | No violation |
| `MC_hunt_s4_remount_erase_bfs.out` | BFS, 167 distinct, depth 14, stopped at the violation | **AcknowledgedIsKept** violated |
| `MC_hunt_s4_remount_erase_cont1.out` | BFS, 244 distinct, depth 16, stopped at the violation | **DiskNeverOlder** violated |
| `MC_hunt_s4_remount_erase_cont2.out` | BFS, 325 distinct, depth 20, complete | No violation |
| `MC_hunt_s4_settles_live_bfs.out` | BFS, 212 distinct, depth 17, complete | No violation |
| `MC_hunt_s5_clock_back_bfs.out` | BFS, 2,645 distinct, depth 18, stopped at the violation | **DayTicketsExact** violated |
| `MC_hunt_s5_clock_back_cont1.out` | BFS, 97,175 distinct, depth 55, complete | No violation |
| `MC_hunt_s5_reminder_bfs.out` | BFS, 609 distinct, depth 14, stopped at the violation | **ReminderDayAgrees** violated |
| `MC_hunt_s5_reminder_cont1.out` | BFS, 7,477 distinct, depth 38, complete | No violation |
| `MC_hunt_s5_reminder_missing_bfs.out` | BFS, 1,164 distinct, depth 17, stopped at the violation | **NoReminderMissing** violated |
| `MC_hunt_s5_reminder_missing_cont1.out` | BFS, 7,477 distinct, depth 38, complete | No violation |
| `MC_hunt_s5_streak_bfs.out` | BFS, 106 distinct, depth 9, stopped at the violation | **StreakOnlyFromTheDay** violated |
| `MC_hunt_s5_streak_cont1.out` | BFS, 241,917 distinct, depth 45, complete | No violation |
| `MC_hunt_s5_tickets_bfs.out` | BFS, 253 distinct, depth 10, stopped at the violation | **DayTicketsExact** violated |
| `MC_hunt_s5_tickets_cont1.out` | BFS, 49,275 distinct, depth 42, complete | No violation |
| `MC_hunt_s6_failure_live_bfs.out` | BFS, 315 distinct, depth 21, stopped at the violation | **RecordConverges** violated |
| `MC_hunt_s6_first_live_bfs.out` | BFS, 212 distinct, depth 25, stopped at the violation | **RecordConverges** violated |
| `MC_hunt_s6_name_bfs.out` | BFS, 70 distinct, depth 9, stopped at the violation | **NoNameNoRecord** violated |
| `MC_hunt_s6_name_cont1.out` | BFS, 48,980 distinct, depth 39, complete | No violation |
| `MC_hunt_s6_overlap_bfs.out` | BFS, 1,444 distinct, depth 15, stopped at the violation | **BelievedCurrentIsCurrent** violated |
| `MC_hunt_s6_overlap_cont1.out` | BFS, 165,768 distinct, depth 39, complete | No violation |
| `MC_hunt_s6_restart_bfs.out` | BFS, 1,623,427 distinct, depth 52, complete | No violation |
| `MC_hunt_s6_serial_live_bfs.out` | BFS, 267 distinct, depth 27, complete | No violation |
| `MC_hunt_s7_reminders_bfs.out` | BFS, 440 distinct, depth 11, stopped at the violation | **ScheduledMatchesPlan** violated |
| `MC_hunt_s7_reminders_cont1.out` | BFS, 72,340 distinct, depth 29, complete | No violation |
| `MC_hunt_s8_clock_bfs.out` | BFS, 498 distinct, depth 11, stopped at the violation | **RecordedTimeIsPlayTime** violated |
| `MC_hunt_s8_clock_cont1.out` | BFS, 1,533,418 distinct, depth 43, complete | No violation |
| `MC_hunt_s8_time_long_bfs.out` | BFS, 498 distinct, depth 11, stopped at the violation | **NoTimeTooLong** violated |
| `MC_hunt_s8_time_long_cont1.out` | BFS, 1,533,418 distinct, depth 43, complete | No violation |
| `MC_hunt_s8_time_short_bfs.out` | BFS, 831 distinct, depth 12, stopped at the violation | **NoTimeTooShort** violated |
| `MC_hunt_s8_time_short_cont1.out` | BFS, 1,533,418 distinct, depth 43, complete | No violation |
| `MC_hunt_strict_mode_bfs.out` | BFS, 22 distinct, depth 8, stopped at the violation | **HydrationKeepsCommits** violated |
| `MC_hunt_strict_mode_cont1.out` | BFS, 66 distinct, depth 11, stopped at the violation | **StoredNewestOrTold** violated |
| `MC_hunt_strict_mode_cont2.out` | BFS, 92 distinct, depth 12, stopped at the violation | **AcknowledgedIsKept** violated |
| `MC_hunt_strict_mode_cont3.out` | BFS, 122 distinct, depth 14, stopped at the violation | **DiskNeverOlder** violated |
| `MC_hunt_strict_mode_cont4.out` | BFS, 129 distinct, depth 15, complete | No violation |

**Filtered variants and controls** (`spec/output/cfg/`, module `Variants.tla`). Variants look past a known counterexample; controls (`ctl`) take the cause away and must hold; `up1` raises a bound by one; `premise` checks must be violated.

| Run | Explored | Result |
|---|---|---|
| `MC_failure_up1_live_bfs.out` | BFS, 1,897 distinct, depth 24, stopped at the violation | **RecordConverges** violated |
| `MC_first_up1_live_bfs.out` | BFS, 1,538 distinct, depth 34, stopped at the violation | **RecordConverges** violated |
| `MC_hang_up1_live_bfs.out` | BFS, 63 distinct, depth 15, stopped at the violation | **SaveSettlesOrTold** violated |
| `MC_premise_serial_live_bfs.out` | BFS, 15 distinct, depth 8, stopped at the violation | **NoSubmissionInv** violated |
| `MC_premise_settles_live_bfs.out` | BFS, 10 distinct, depth 6, stopped at the violation | **NoCommitInv** violated |
| `MC_readfail_up1_live_bfs.out` | BFS, 56 distinct, depth 14, stopped at the violation | **SaveSettlesOrTold** violated |
| `MC_var_ctl_s1_one_board_bfs.out` | BFS, 360 distinct, depth 28, complete | No violation |
| `MC_var_ctl_s2_daily_no_menu_bfs.out` | BFS, 7,937 distinct, depth 37, complete | No violation |
| `MC_var_ctl_s2_no_menu_bfs.out` | BFS, 2,800,147 distinct, depth 56, complete | No violation |
| `MC_var_ctl_s4_no_remount_bfs.out` | BFS, 43 distinct, depth 14, complete | No violation |
| `MC_var_ctl_s5_reminder_bfs.out` | BFS, 7,477 distinct, depth 38, complete | No violation |
| `MC_var_ctl_s5_streak_bfs.out` | BFS, 186,319 distinct, depth 45, complete | No violation |
| `MC_var_ctl_s5_tickets_bfs.out` | BFS, 35,899 distinct, depth 42, complete | No violation |
| `MC_var_ctl_s7_serial_bfs.out` | BFS, 2,802 distinct, depth 29, complete | No violation |
| `MC_var_ctl_s8_stay_bfs.out` | BFS, 25,530 distinct, depth 34, complete | No violation |
| `MC_var_s1_campaign_bfs.out` | BFS, 552 distinct, depth 16, stopped at the violation | **NoDraftForSolvedBoard** violated |
| `MC_var_s1_daily_bfs.out` | BFS, 468 distinct, depth 17, stopped at the violation | **NoDraftForSolvedBoard** violated |
| `MC_var_s2_archive_board_bfs.out` | BFS, 6,487 distinct, depth 22, stopped at the violation | **NoOtherBoardReplaced** violated |
| `MC_var_s2_campaign_grid_bfs.out` | BFS, 4,084 distinct, depth 17, stopped at the violation | **NoOlderMoveReplacesDraft** violated |
| `MC_var_s2_free_board_bfs.out` | BFS, 3,454 distinct, depth 17, stopped at the violation | **NoOtherBoardReplaced** violated |
| `MC_var_s2_hell_board_bfs.out` | BFS, 22,839 distinct, depth 21, stopped at the violation | **NoOtherBoardReplaced** violated |
| `MC_var_s3_hell_solve_bfs.out` | BFS, 258 distinct, depth 12, stopped at the violation | **NoOldSolveInImportedSave** violated |
| `MC_var_s3_hint_bfs.out` | BFS, 1,512 distinct, depth 16, stopped at the violation | **NoOldHintAlone** violated |
| `MC_var_s4_bad_save_bfs.out` | BFS, 23 distinct, depth 10, stopped at the violation | **ConfirmedImportCanBeStored** violated |
| `MC_var_s5_ticket_solve_bfs.out` | BFS, 262 distinct, depth 12, stopped at the violation | **DayTicketsExact** violated |
| `MC_var_s6_failed_stays_bfs.out` | BFS, 22 distinct, depth 8, stopped at the violation | **QuietMeansSent** violated |
| `MC_var_s6_first_race_bfs.out` | BFS, 176 distinct, depth 21, stopped at the violation | **QuietMeansSent** violated |
| `MC_var_s6_late_request_bfs.out` | BFS, 967 distinct, depth 15, stopped at the violation | **BelievedCurrentIsCurrent** violated |
| `MC_var_s7_two_hours_bfs.out` | BFS, 985 distinct, depth 12, stopped at the violation | **OneReminderPerDay** violated |
| `MC_var_s8_long_campaign_bfs.out` | BFS, 219 distinct, depth 11, stopped at the violation | **NoTimeTooLong** violated |
| `MC_var_s8_short_campaign_bfs.out` | BFS, 432 distinct, depth 12, stopped at the violation | **NoTimeTooShort** violated |
| `MC_var_s8_short_weekly_bfs.out` | BFS, 361 distinct, depth 12, stopped at the violation | **NoTimeTooShort** violated |

**Supplementary run, beyond the workflow**: `MC_combined.cfg` switches every part on at once (six modes, import, dates, leaderboard, reminders, kills, storage and network faults) and checks the baseline and structural properties only. Simulation, 11,627,681 states in 89,145 traces (mean length 119), 30 min: no violation.

**Liveness**: fairness covers the event loop, storage calls that settle, and the server handling requests it received (`MC.tla`, `Fairness`); none on faults. All six BFS runs finished. Each violation stays when the nearest workload bound is raised by one (`MC_*_up1_live_bfs.out`). Every liveness counterexample ends in stuttering with no fair action enabled.

## Limits of these results

- A config that holds, holds for its bounds and scheduling gates only (header of `MC.tla`). `MC_hunt_s2_shared_slot.cfg` was not exhausted once its known violation was dropped.
- Traces come from the app's own code under jest, with stand-ins for the native modules and the score server. Nothing was run on a device, and the production leaderboard was never contacted.

## Spec changes during hunting

All are in `changelog.md`. After each, traces and `MC.cfg` were run again.

- `Move` no longer changes a solved *daily* board: the train overlay blocks the board and the summary then replaces it (Case B).
- Settings, import and purchases are possible only where the app offers them (Case B).
- The `EagerReact` gate also waits for `SolvedEffect` (Case B, found by the combined simulation).
- `DraftsAreUnsolved` became `NoSolvedDraftSaved`: the game loads a solved draft but never writes one (Case A). One real trace that had been set aside is accepted again.
