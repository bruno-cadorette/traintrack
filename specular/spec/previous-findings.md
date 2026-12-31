# Previous findings on the new source

Source tested: `ed7b97c` (frozen copy `ci-source` of run 20261227-190550-6e59; instrumented copy for the traces). Control: the previous source of run `import-e2d8cde`.

Two kinds of fresh attempts were made for the 39 unresolved records:

- **Trace**: the harness drives the whole app through the path that broke the invariant before. The real execution is replayed step by step in the model with that invariant switched on; it must hold (`python3 harness/reach.py`, table "Paths of the previous findings" in `harness/trace-coverage.md`). Where a button no longer exists in the old form, the scenario takes the nearest path the new interface offers.
- **Test**: `harness/regression/run.sh` runs the regression test of the finding on the new source (all 98 pass, `harness/regression/new-source.log`) and lays the same tests over the previous source as the control: there they fail (`harness/regression/old-source.log`), so they do take the old trigger.

In addition the model was searched for other ways to the same violation (`spec/bug-report.md`, "Outcomes").

## Model-checking records

| ID | Repair | Fresh attempt | Why the trigger no longer harms | Search of the model |
|---|---|---|---|---|
| MC-1 | `GameScreen.tsx:431-453` `popTo`/`popToTop`; `TutorialScreen.tsx:172-181` | Trace `archive_old_screen`, `tutorial_over_level` | Going back to a menu closes the game, so no older game under way is left in the slot. A game already won can stay under the next one, but it saves nothing: CR-2 (MASKED; 11,901 navigation states searched in its confirmation, none with a second game under way) | `s2_shared_slot`, `s2_revived`: `SlotKeepsNewestGame` holds; the model leaves the exception of CR-2 out |
| MC-2 | `DailySummaryScreen.tsx:551-560`, `ProgressProvider.tsx:387-392` | Trace `replay_drops_today` | A day that is over is replayed from the archive slot | `s2_daily` complete |
| MC-3 | `ProgressProvider.tsx:398-410` | Trace `old_daily_completes`; test "keeps today's daily when an older one is played or completed" | Only the draft of the completed board is removed | `s2_daily` complete |
| MC-4 | `ProgressProvider.tsx:651`, `useGame.ts:114,193-254` | Traces `import_during_game`, `import_then_solve`; test "starts again from the imported save, and writes nothing old into it" | The open game is loaded again from the imported save. The board of MC-4, a game under way, no longer writes into it. New side effects: CR-3 (import from a board already won), CR-D-49, CR-D-50, CR-D-52 | `Update_s3_import_rest` complete: no other cause than CR-3 |
| MC-5 | `useGame.ts:408-412` | Traces `won_board_redo`, `free_resume_solved`; test "is not saved as a game under way when a move is undone" | A won session saves nothing more | `s1_won_board` complete |
| MC-6 | `ProgressProvider.tsx:475-493`, `freePlay.ts:168-174` | Trace `free_counted_twice`; test "counts each free board once, even when two boards alternate" | Solved boards are remembered. Not remembered: the last board solved in the previous version, CR-1 | `s1_free_twice` complete |
| MC-7 | `progressStorage.ts:646-653` | Traces `remount_loses_change`, `remount_during_game`; test "finds a change again when the app is reopened before it is written" | The new provider starts from the newest queued save. Double fault: MC-28 | `s4_remount`, `s4_remount_game` |
| MC-8 | `ProgressProvider.tsx:239-259` | Trace `write_never_answers`; test "tells the player when a write gets no answer, and stops once it lands" | After 10 s the player is told that the change is not saved. Later saves still wait behind the hanging write; the missing message was the finding | `Update_s4_hang_live` complete |
| MC-9 | `ProgressProvider.tsx:266-314` | Traces `read_fails_once`, `read_fails_then_resume`; test "reads the save again after a failed read, then saves what was played meanwhile" | The save is read again and the session's changes are stored with it. New side effects: MC-24, CR-5 | `Update_s4_readfail_live` complete |
| MC-10 | `ProgressProvider.tsx:642-650` | Trace `unreadable_save_import`; test "stores an import over a save it cannot read, and keeps a copy of that save" | The confirmed import is stored; the unreadable text is copied first | `s4_load` |
| MC-11 | `ProgressProvider.tsx:233-237,280-285` | Trace `setting_while_loading`; test "keeps a change made while the save is still being read" | The change is applied to the loaded save | `s4_early_ui` complete |
| MC-12 | `ProgressProvider.tsx:159-164`, `wallet.ts:65-80` | Trace `midnight_ticket_day`; test "counts the first win of a new day" | The day starts before the change. Other mechanism, after a failed read: CR-5 | `s5_tickets` complete; `Update_s5_late_read_rest` (time limit) |
| MC-13 | `wallet.ts:65-80` (`ticketHistory`) | Trace `clock_goes_back`; test "are found again after the date was moved and set back" | The day's count goes on from where it was | `s5_clock_back` |
| MC-14 | `useToday.ts`, `DailyReminderSync.tsx:17-55` | Traces `reminder_solved_after_midnight`, `reminder_yesterday_after_midnight`; test "plans again at midnight while the app stays open" | One date for the flag and the plan | `s5_reminder` |
| MC-15 | `DailyArchiveScreen.tsx:183,195-206` | Trace `stale_archive` | The date is asked again at the tap: yesterday opens as an archive game | `s5_streak` |
| MC-16 | `LeaderboardSync.tsx:104-113`, `api.ts:188-213` | Traces `submissions_swap`, `submission_applied_late`, `submission_conflict`; tests "waits for the send under way…", "asks for another try when the server refuses a late update" | One delivery at a time; a late update is refused by its revision and sent again. Other paths to an older record: MC-23, MC-26 | `Update_s6_*_rest` |
| MC-17 | `LeaderboardSync.tsx:94-121` | Trace `submission_never_retried`; test "tries a failed send again, less and less often…" | Retry by timer and on return to the app | `Update_s6_failure_rest_live` |
| MC-18 | `LeaderboardSync.tsx:104-113` | Trace `first_submission_race` | First submissions no longer overlap. Remaining path after a timeout: MC-26 | `Update_s6_first_rest`, `Update_s6_first_live` complete |
| MC-19 | `ProgressProvider.tsx:604-615`, `api.ts:267-285` | Trace `name_cleared`; test "takes a player who cleared their name off the boards, once" | The record is emptied and hidden. Remaining paths: MC-23, MC-26, CR-D-51 | `Update_s6_names_rest` complete |
| MC-20 | `reminders.ts:74-92` | Trace `reminder_syncs_overlap`; test "runs one sync at a time and drops the plans replaced meanwhile" | Syncs take turns, replaced plans are skipped (also 300 random runs in the confirmation of CR-7) | `s7_reminders` |
| MC-21 | `useGame.ts:149-163,287-300`, `useScreenActivity.ts` | Trace `clock_runs_while_away`; test "stops while the player is away from the board" | The clock stands still while the game is covered or in the background | `s8_clock` |
| MC-22 | `useGame.ts:250-284` | Trace `clock_forgets_study_time`; tests "counts the time since the last move when the game is left", "keeps running on a daily puzzle from its first opening" | The time is saved on leaving, and the daily start on opening. Remaining path with an occupied slot: MC-25 | `s8_clock` |

## Code-review records

| ID | Repair | Test on the new source (fails on the previous one) | Why the trigger no longer harms |
|---|---|---|---|
| CR-D-3 | `useGame.ts:345-347`, `GameScreen.tsx:325-333` | "ignores a reset confirmed once the screen is closed" | A closed game ignores the late confirmation |
| CR-D-8 | `SettingsDialog.tsx:138-165,220-223` | "follows an import made while the dialog is open" | The field follows the imported name; an untouched field saves nothing |
| CR-D-9 | `api.ts:240-255` | "never lowers the totals sent by a newer copy of the save" | The higher totals are kept. The name of the older copy and the former record of the device: CR-D-53 |
| CR-D-10 | `SaveTransfer.tsx:65-81` | "asks the phone for the permission", "turns them off, and says so, when the permission is refused" | The permission is asked before the import; refused means off |
| CR-D-11 | `saveCode.ts:119-168`, `SaveTransfer.tsx:98-110` | "warns before replacing the game with a save it cannot read in full", "says when part of the save had to be left out" | The question says that part of the save will be lost |
| CR-D-19 | `ShopScreen.tsx:283-288` | "tells the player that a purchase was not saved" | The shop shows the message |
| CR-D-20 | `progressStorage.ts:613-644`, `ProgressProvider.tsx:316-342` | "adds its change to what the other tab saved" | Each change is applied to what the other tab saved. A game left open across an import: CR-D-52 |
| CR-D-25 | `useGame.ts:149-156`, `dailyProgress.ts:21-37` | "keeps the time played when the phone's clock is set back" | Play time is measured on a clock that only moves forward; an old 0 is no record |
| CR-D-30 | `LeaderboardSync.tsx:42-44`, `LeaderboardScreen.tsx:250-258` | "sends nothing and makes no player id while the save cannot be read", "says that nothing is saved instead of asking for a name that would be lost" | Nothing is sent without a save |
| CR-D-31 | `LeaderboardScreen.tsx:89-145`, `api.ts:344-377` | "asks for the real rank of a player past the end of the list", "does not make up a rank when the server cannot tell" | The rank comes from the server |
| CR-D-32 | `api.ts:79-119` | "gives up on an answer whose body never ends" | The limit covers the body |
| CR-D-34 | `reminders.ts:111-126` | "does not promise a streak that today's missed puzzle will have ended" | The streak text stands only on the last day that can save it |
| CR-D-35 | `DailyReminderSync.tsx:21,30-55` | "plans again when the time zone changed", "plans again when the player comes back…" | Every return plans again. New side effect on Android 12 and later: CR-7 |
| CR-D-38 | `archive.ts:39-46`, `wallet.ts:46` | "does not pay a second time for a daily puzzle replayed from the archive" | Paid once; lower totals of some players are intended (project owner) |
| CR-D-39 | `GameScreen.tsx:182-187,315-323` | "announces tickets for the first win only when the board is replayed at once" | The flags are read again for each replay |
| CR-D-40 | `useGame.ts:387-391` | "gives back the no-hint star when it is restarted" | A won game ends with its hint (intended, project owner) |
| CR-D-41 | `SettingsDialog.tsx:138-159` | "is saved when the dialog closes, even if the field never loses the focus", "is saved when the whole screen goes away" | Closing saves the typed name |
