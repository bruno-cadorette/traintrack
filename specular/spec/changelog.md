# Changelog: traintrack

## Round 1 - Trace Validation
- 39 of 39 traces in `traces/` accepted on the spec as delivered (official tool and `harness/validate.py`, which also requires one state per event).
- [fix-inv] DraftsAreUnsolved -> NoSolvedDraftSaved: a real trace had been set aside in `harness/rejected/` because the invariant forbade any stored draft that is already solved. The app only promises never to *write* one (`useGame.ts:281-285`); it loads one (`progressStorage.ts:211-225`) and records it (`useGame.ts:322-331`). Now an action property on commits. It is still falsifiable: a mutant that saves a draft on a latched board violates it. (Trace: solved_draft.ndjson)
- [fix-harness] SolvedEffect: `solved_draft.ndjson` moved back to `traces/`; `run.sh` and `coverage.py` no longer set it aside. 40 of 40 traces accepted, 1106 events; coverage 45/46 -> 46/46.
- [fix-spec] MCDisksAll (`MC.tla`): added a stored save with solved drafts, so that `SolvedEffect` is also reached by `MC.cfg`, `baseline`, `s4_early_ui` and `s4_load`. `base.tla` actions unchanged.

## Round 1 - Model Checking
- `MC.cfg`, BFS, 4 workers: complete in 5 min 47 s, 24,911,038 states generated, 7,638,066 distinct, depth 51, no violation (`output/MC_run1.out`). No change to spec or invariants.

## Round 1 - Bug Hunting (stopped: two Case B found, back to Round 2)
- [fix-spec] Move: a stroke on a solved *daily* board was allowed. The board swallows input while the train runs (`GameScreen.tsx:536,554`, `TrainRun.tsx:230-237`, `PuzzleBoard.tsx:737,785`, `Board3D.tsx:655-656`) and the screen is replaced on arrival (`GameScreen.tsx:221-234`). Added `BoardTakesInput`. Undo, Redo and Restart stay possible (toolbox and settings are not blocked), and in the other modes the board is live again once the result dialog is closed.
- [fix-spec] SetPreference, SetPlayerName, SetReminder, Import, BuyCosmetic: were allowed on every screen. The settings dialog exists on Home, Leaderboard and a ready game only (`HomeScreen.tsx:417`, `LeaderboardScreen.tsx:229`, `GameScreen.tsx:447,611`), buying only in the shop (`ShopScreen.tsx:236`). Added `SettingsReachable` and a menu guard on `BuyCosmetic`.

## Round 2 - Trace Validation
- No change needed. 40 of 40 traces accepted with the tighter guards, no regression; coverage 46/46; the 27 checks of ledger rows are still reached and the 110 controls hold.

## Round 2 - Model Checking
- `MC.cfg`, BFS, 4 workers: complete in 4 min 24 s, 19,223,519 states generated, 6,094,442 distinct, depth 51, no violation (`output/MC_run2.out`). No change to spec or invariants: **converged**.

## Round 2 - Bug Hunting (one more Case B in the scheduling gate, back to Round 3)
- [fix-spec] Settled (`MC.tla`): with every part switched on, a simulation let the player press Hint on a draft loaded solved before `SolvedEffect` had run, and `NoSolvedDraftSaved` failed. `EagerReact` means that the player waits for React's effects, and `useGame.ts:322-331` is one of them; the gate did not list it. It now does. `base.tla` unchanged. The new condition is always true in configs whose start documents hold no solved draft, so only `MC.cfg`, `baseline`, `s4_early_ui`, `s4_load` and the simulation had to run again.

## Round 3 - Trace Validation
- No change needed. 40 of 40 traces accepted. `base.tla` and `Trace.tla` are those of Round 2, so the coverage recount of Round 2 stands (46/46).

## Round 3 - Model Checking
- `MC.cfg`, BFS, 2 workers: complete in 11 min 22 s, 17,025,177 states generated, 5,441,975 distinct, depth 51, no violation (`output/MC_run3.out`). No change to spec or invariants: **converged**.

## Round 3 - Bug Hunting
- [bug] SlotKeepsNewestGame (D-4, MC-1): a game screen left in the stack overwrites the newer draft of its mode (`MC_hunt_s2_shared_slot.cfg`; Trace: archive_old_screen.ndjson)
- [bug] NoOpeningDropsNewerDraft (D-5, MC-2): replaying an older daily erases today's draft (`MC_hunt_s2_daily_open.cfg`; Trace: replay_drops_today.ndjson)
- [bug] NoCompletionDropsOtherDraft (D-6, MC-3): completing an older daily erases today's draft (`MC_hunt_s2_daily_complete.cfg`; Trace: old_daily_completes.ndjson)
- [bug] ImportIsolation (D-7, MC-4): an import does not end the running game, which writes old state into the imported save (`MC_hunt_s3_import.cfg`; Trace: import_during_game.ndjson)
- [bug] NoDraftForSolvedBoard (D-1, MC-5): undo and Redo on a won board bring its draft back (`MC_hunt_s1_won_board.cfg`; Trace: won_board_redo.ndjson)
- [bug] FreeBoardCountedOnce (D-2, MC-6): a free board is counted and paid again when boards alternate (`MC_hunt_s1_free_twice.cfg`; Trace: free_counted_twice.ndjson)
- [bug] AcknowledgedIsKept (D-12, MC-7): a provider remount loses a waiting change and then erases it from storage (`MC_hunt_s4_remount_erase.cfg`; Trace: remount_loses_change.ndjson)
- [bug] SaveSettlesOrTold (D-13, MC-8): a write that never settles blocks every later save without a message (`MC_hunt_s4_hang_live.cfg`; Trace: write_never_answers.ndjson)
- [bug] SaveSettlesOrTold (D-15, MC-9): one failed read at launch means nothing is saved for the whole session (`MC_hunt_s4_readfail_live.cfg`; Trace: read_fails_once.ndjson)
- [bug] ConfirmedImportCanBeStored (D-14, MC-10): a confirmed import cannot be stored after an unreadable load (`MC_hunt_s4_load.cfg`; Trace: unreadable_save_import.ndjson)
- [bug] HydrationKeepsCommits (D-16, MC-11): a change made while the save is loading is lost (`MC_hunt_s4_early_ui.cfg`; Trace: setting_while_loading.ndjson)
- [bug] DayTicketsExact (D-21, MC-12): tickets earned by the first change of a new day are missing from today's total (`MC_hunt_s5_tickets.cfg`; Trace: midnight_ticket_day.ndjson)
- [bug] DayTicketsExact (D-22, MC-13): setting the date back and forth resets today's tickets (`MC_hunt_s5_clock_back.cfg`; Trace: clock_goes_back.ndjson)
- [bug] ReminderDayAgrees (D-23, MC-14): after midnight in the foreground, reminders are planned for the wrong day (`MC_hunt_s5_reminder.cfg`; Trace: reminder_solved_after_midnight.ndjson)
- [bug] StreakOnlyFromTheDay (D-24, MC-15): an archive screen drawn yesterday credits a past day to the streak (`MC_hunt_s5_streak.cfg`; Trace: stale_archive.ndjson)
- [bug] BelievedCurrentIsCurrent (D-26, MC-16): an older score submission can win while the client believes the newest was sent (`MC_hunt_s6_overlap.cfg`; Trace: submissions_swap.ndjson)
- [bug] RecordConverges (D-27, MC-17): a failed score submission is not sent again until something changes (`MC_hunt_s6_failure_live.cfg`; Trace: submission_never_retried.ndjson)
- [bug] RecordConverges (D-28, MC-18): two overlapping first submissions leave the older values on the server (`MC_hunt_s6_first_live.cfg`; Trace: first_submission_race.ndjson)
- [bug] NoNameNoRecord (D-29, MC-19): clearing the name leaves the old public record on the leaderboard (`MC_hunt_s6_name.cfg`; Trace: name_cleared.ndjson)
- [bug] ScheduledMatchesPlan (D-33, MC-20): overlapping reminder syncs leave outdated or duplicate notifications (`MC_hunt_s7_reminders.cfg`; Trace: reminder_syncs_overlap.ndjson)
- [bug] NoTimeTooLong (D-36, MC-21): time away from the app counts as play time (`MC_hunt_s8_time_long.cfg`; Trace: clock_runs_while_away.ndjson)
- [bug] NoTimeTooShort (D-37, MC-22): time since the last move is forgotten when a game is left (`MC_hunt_s8_time_short.cfg`; Trace: clock_forgets_study_time.ndjson)
- Violated but not counted, because the shipped app cannot take the schedule: `s3_import_effects`, `render_gap`, `strict_mode` (reasons in `bug-report.md`).

## Result
Converged in 3 rounds. Bug hunting: 22 bugs found.
