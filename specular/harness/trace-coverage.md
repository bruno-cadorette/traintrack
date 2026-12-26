Real coverage: 46/46 (100.0%)

40 of 40 traces in `traces/` are accepted by the current `spec/Trace.tla` from the first event to the last, 1106 events in all. Recount: `python3 harness/coverage.py` (writes this file). Every action writes at least one compared field, so none is "event only".

## Actions

| Action | Status | Driven and observed by | Reason if not covered |
|---|---|---|---|
| StartWrite | covered | `writeAfter`, reached through the app's own commits; in flight = the state of the very promise `writeAfter` awaits (106 events: `hell_and_weekly`, `shop_and_settings` and 36 more) | |
| FinishWrite | covered | AsyncStorage's own JavaScript over a real SQLite file; `disk` read back from the file (101 events: `hell_and_weekly`, `shop_and_settings` and 35 more) | |
| FailWrite | covered | A second connection really locks the database: SQLite answers `database is locked`, `setItem` rejects (2 events: `write_fails`) | |
| HangWrite | excluded | | The storage engine never answers. The harness holds a real lock on the database file (`traces/write_never_answers.ndjson`) |
| HydrateRead | covered | `loadProgress` on a missing, good, partly invalid and unreadable save (46 events: `killed_after_write`, `killed_before_write` and 38 more) | |
| HydrateReadFail | covered | The database file is really locked at launch: `getItem` rejects with SQLite's error (1 event: `read_fails_once`) | |
| HydrateApply | covered | `hydrateProgress`, also after a relaunch and after the player acted while the save was loading (47 events: `killed_after_write`, `killed_before_write` and 38 more) | |
| Render | covered | A layout effect in `DailyReminderSync` compares the context value React rendered (204 events: `clock_goes_back`, `shop_and_settings` and 38 more) | |
| EffReminder | covered | The effect of `DailyReminderSync`; running syncs = pending promises of `syncDailyReminders` (76 events: `clock_goes_back`, `reminder_syncs_overlap` and 38 more) | |
| EffPlayerId | covered | The first effect of `LeaderboardSync` on a save without an id (5 events: `first_launch`, `unreadable_save_import` and 2 more) | |
| EffTicketDay | covered | The same effect on a new day, and on a day that comes back (13 events: `clock_goes_back`, `unreadable_save_import` and 8 more) | |
| EffSubmit | covered | The second effect of `LeaderboardSync`; timer = whether its own `setTimeout` handle is still queued (20 events: `killed_with_request`, `name_cleared` and 7 more) | |
| Crash | covered | Real `SIGKILL` of the process; the event is emitted by the first mount of `ProgressProvider` in the new process. Killed before and after the write reached the file, with a request on its way, with a write that hangs (6 events: `killed_after_write`, `killed_before_write` and 4 more) | |
| Remount | covered | The tree is unmounted and mounted again in the same JavaScript runtime while one write runs and one waits (1 event: `remount_loses_change`) | |
| SetPreference | covered | Sound switch of the settings dialog, also while the save is loading (12 events: `clock_goes_back`, `write_fails` and 5 more) | |
| CommitOther | covered | Achievements, tutorial, theme, vibration, 3D board, drag setting (38 events: `campaign_two_levels`, `shop_and_settings` and 27 more) | |
| BuyCosmetic | covered | A purchase in the shop, confirmed in the alert (1 event: `shop_and_settings`) | |
| SetPlayerName | covered | The name field of the settings dialog, also emptied (4 events: `answer_lost`, `name_cleared` and 1 more) | |
| SetReminder | covered | Reminder switch and hour buttons (5 events: `reminder_syncs_overlap`) | |
| Import | covered | Settings > Import: pasted code, confirmation, `replaceProgress`; from the menu and inside a game, with and without a player id (4 events: `import_during_game`, `import_then_solve` and 2 more) | |
| OpenDaily | covered | Home and archive buttons; to the game and to the summary; while the save is loading (33 events: `clock_forgets_study_time`, `first_launch` and 22 more) | |
| OpenArchive | covered | A past day in the archive (2 events: `archive_old_screen`) | |
| OpenWeekly | covered | Home button (4 events: `clock_forgets_study_time`, `clock_runs_while_away` and 1 more) | |
| OpenHell | covered | Home button (2 events: `hell_and_weekly`) | |
| OpenFree | covered | Free play start button (3 events: `free_counted_twice`, `free_resume_solved`) | |
| ResumeFree | covered | Free play resume button (1 event: `free_resume_solved`) | |
| OpenCampaign | covered | A station on the campaign map (6 events: `campaign_hint`, `campaign_two_levels` and 2 more) | |
| Back | covered | Back buttons and the system back button (`hardwareBackPress`) (17 events: `archive_old_screen`, `clock_forgets_study_time` and 8 more) | |
| ReopenMenu | covered | The archive opened from Home (4 events: `archive_old_screen`, `first_launch` and 2 more) | |
| OpenMenu | covered | Result dialog, summary and help > tutorial (9 events: `archive_old_screen`, `campaign_two_levels` and 7 more) | |
| ShowSummary | covered | The train's own animation reaches the exit (11 events: `clock_goes_back`, `first_launch` and 9 more) | |
| ReplayDaily | covered | Replay button of the summary (3 events: `first_launch`, `replay_drops_today` and 1 more) | |
| NextBoard | covered | Result dialog in campaign, free play and hell (3 events: `campaign_two_levels`, `free_resume_solved` and 1 more) | |
| InitSession | covered | `useGame`'s initialization effect, in the screen's first render and in the flush after loading (55 events: `clock_forgets_study_time`, `hell_and_weekly` and 30 more) | |
| SolvedEffect | covered | The second effect of `useGame`, on a stored daily draft that is already solved. The game loads such a save but never writes one, so the test supplies it (1 event: `solved_draft`) | |
| Move | covered | Strokes of the finger on the board (`pressIn`, `touchMove`, `touchEnd`) and cells set by a hint (64 events: `clock_runs_while_away`, `hell_and_weekly` and 29 more) | |
| Undo | covered | Toolbox button, also on a won board (5 events: `archive_old_screen`, `campaign_hint` and 3 more) | |
| Redo | covered | Toolbox button, also on a won board (3 events: `campaign_hint`, `free_resume_solved` and 1 more) | |
| Restart | covered | Settings > reset level, and Replay in the result dialog (4 events: `campaign_hint`, `campaign_two_levels` and 2 more) | |
| MarkHintUsed | covered | Hint button in the campaign (2 events: `campaign_hint`, `import_then_solve`) | |
| Midnight | excluded | | Passing of time. What the code does about it is `Render`, `EffTicketDay`, `EffReminder`, `ReopenMenu` and `Resume` |
| DateStepBack | excluded | | The phone changes its time zone. The harness changes `TZ` of the process |
| ReminderHourPasses | excluded | | Passing of time: the phone rings |
| GoAway | excluded | | The phone puts the app in the background; the app's two `AppState` listeners ignore that status |
| Resume | covered | The listener of `DailyReminderSync` on React Native's real `AppState` (10 events: `clock_goes_back`, `clock_runs_while_away` and 6 more) | |
| Tick | excluded | | Passing of time |
| CancelDone | covered | `syncDailyReminders` through expo-notifications' own JavaScript; reminders on, off and refused by the system (76 events: `clock_goes_back`, `reminder_syncs_overlap` and 38 more) | |
| ScheduleDone | covered | The same function after its `Promise.all` (10 events: `killed_after_write`, `reminder_syncs_overlap` and 2 more) | |
| TimerFires | covered | The effect's own 2 s timer (17 events: `first_submission_race`, `import_while_saving` and 7 more) | |
| ServerHandles | excluded | | The PocketBase server, which the repository does not contain. `instrumentation-spec.md` had it in its action table; the events come from the stub |
| ClientSees | covered | Real HTTP answers from the loopback server: 200, 404 (then the POST), 400 (15 events: `first_submission_race`, `import_while_saving` and 5 more) | |
| ClientTimeout | covered | The app's own 10 s timer aborts the real request, before and after the server applied it (2 events: `answer_lost`, `submission_applied_late`) | |
| NetworkFails | covered | The server side really cuts the connection, and answers 503 (2 events: `submission_never_retried`) | |

### Changes to the list of `instrumentation-spec.md`, section 2.9

`Crash`, `Remount` and `Resume` were listed there as actions without a code counterpart. They have one and are counted: the mount of the provider and of both sync components, their unmount cleanups, and the `AppState` listener (`DailyReminderSync.tsx:25-32`). `ServerHandles` was in the action table; it is the external server and is left out. Without these changes the count would be 43/43, or one more on each side with `ServerHandles`.

## How close the readings are to the code

The whole `App.tsx` runs: provider, navigation, all screens, effects. Replaced are only the phone and the server around it. What is compared and is not simply a ref or state of the app:

| Field | Where it comes from |
|---|---|
| `loading` | The value handed to `useState(true)` and `setIsLoading`, noted at the call; React does not expose a state that is set but not rendered. At every `Render` the harness fails if it differs from the rendered `isLoading` |
| `inflight`, `syncs`, `reqs` | State of the promises the code itself created, read from the engine; `reqs` adds the requests the server still holds after the client gave up |
| `disk` | The SQLite file, read through a separate connection and the app's own `parseProgress` |
| `scheduled` | The list kept by the stand-in for the phone's notification service. The app cannot read it; it holds the effect of the native calls that expo-notifications made |
| `now`, time | The app's `getLocalDateKey()` on a clock the harness moves. `ts` is real time |
| `record`, `answer` | The stand-in server |
| `sess.grid` | Cells equal to the board's own route, counted on the live grid. The harness fails if the value for "solved" and the app's `isSolved` disagree |

`mutation_check.py` changes one captured value at a time in real traces and expects TLC to reject the result (about 8 minutes, not part of `run.sh`). Last run: 779/781 changed values rejected. Not noticed, because the spec does not use them for a daily opened from Home: `OpenDaily from`, `OpenDaily today`.

## Unobservable Fields

| Field | Why it has no code counterpart |
|---|---|
| `nchg`, `res`, `epoch`, `lastImp`, `disk0`; `chg`, `ep`, `earn`, `freeIds` in documents | History of commits, imports and earned tickets, kept only for invariants |
| `viol`, `spent`; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over` in stack entries | Bookkeeping of the Scenario invariants |
| `expect`, `lbClean` | Result of the latest plan; process without failure or overlap |
| `effq`, `flushing`, `dirty` | React's internal schedule; the order of the events checks it |
| `gen`, `usedFree` | Counters behind random ids; visible as player id and free board number, which are compared |
| `waiting.who`, `waiting.cur`, `inflight.who`, `inflight.cur`, `inflight.hung`, `late` | Which commit or provider an entry belongs to, a promise that will never settle, whether the reminder hour is past: no such value exists in the code |

`err` after `FinishWrite` and `FailWrite` is observable but set a few microtasks after the event; the next `Render` compares it. `seen` of a menu is compared through `today` of the next `ReopenMenu`, `OpenDaily` or `OpenArchive`.

## Bug-Relevant Paths

Every row was checked by replaying the trace with the named invariant switched on (`python3 harness/reach.py`): TLC then reports the violation at the given event. This shows that the real execution takes the path the row describes. It is not a bug confirmation. Control: the same invariants hold in 5 traces of ordinary play (110 of 110 checks).

| Scenario or ledger row | Trace that reaches the trigger path | Reason if none |
|---|---|---|
| D-1 | `traces/won_board_redo.ndjson`, `NoDraftForSolvedBoard` breaks at event 24; `traces/free_resume_solved.ndjson`, `NoDraftForSolvedBoard` breaks at event 20 |  |
| D-2 | `traces/free_counted_twice.ndjson`, `FreeBoardCountedOnce` breaks at event 25 |  |
| D-4 | `traces/archive_old_screen.ndjson`, `NoOlderMoveReplacesDraft` breaks at event 26 |  |
| D-5 | `traces/replay_drops_today.ndjson`, `NoOpeningDropsNewerDraft` breaks at event 36 |  |
| D-6 | `traces/old_daily_completes.ndjson`, `NoCompletionDropsOtherDraft` breaks at event 33 |  |
| D-7 | `traces/import_during_game.ndjson`, `NoOldGridInImportedSave` breaks at event 16; `traces/import_then_solve.ndjson`, `NoOldSolveInImportedSave` breaks at event 17 |  |
| D-12 | `traces/remount_loses_change.ndjson`, `HydrationKeepsCommits` breaks at event 17; `traces/remount_loses_change.ndjson`, `AcknowledgedIsKept` breaks at event 25 |  |
| D-13 | `traces/write_never_answers.ndjson`, `NoSilentStuckWrite` breaks at event 14 |  |
| D-14 | `traces/unreadable_save_import.ndjson`, `ConfirmedImportCanBeStored` breaks at event 13 |  |
| D-15 | `traces/read_fails_once.ndjson`, `NoUnsavedWins` breaks at event 15 |  |
| D-16 | `traces/setting_while_loading.ndjson`, `HydrationKeepsCommits` breaks at event 6 |  |
| D-21 | `traces/midnight_ticket_day.ndjson`, `DayTicketsExact` breaks at event 26 |  |
| D-22 | `traces/clock_goes_back.ndjson`, `DayTicketsExact` breaks at event 39 |  |
| D-23 | `traces/reminder_solved_after_midnight.ndjson`, `NoReminderForSolvedDay` breaks at event 17; `traces/reminder_yesterday_after_midnight.ndjson`, `NoReminderMissing` breaks at event 26 |  |
| D-24 | `traces/stale_archive.ndjson`, `StreakOnlyFromTheDay` breaks at event 13 |  |
| D-26 | `traces/submissions_swap.ndjson`, `BelievedCurrentIsCurrent` breaks at event 24; `traces/submission_applied_late.ndjson`, `BelievedCurrentIsCurrent` breaks at event 24 |  |
| D-27 | `traces/submission_never_retried.ndjson`, `QuietMeansSent` breaks at event 22 |  |
| D-28 | `traces/first_submission_race.ndjson`, `QuietMeansSent` breaks at event 32 |  |
| D-29 | `traces/name_cleared.ndjson`, `NoNameNoRecord` breaks at event 20 |  |
| D-33 | `traces/reminder_syncs_overlap.ndjson`, `ScheduledMatchesPlan` breaks at event 26 |  |
| D-36 | `traces/clock_runs_while_away.ndjson`, `NoTimeTooLong` breaks at event 16 |  |
| D-37 | `traces/clock_forgets_study_time.ndjson`, `NoTimeTooShort` breaks at event 12 |  |
| Scenario 1 | see D-1, D-2 | |
| Scenario 2 | see D-4, D-5, D-6 | |
| Scenario 3 | see D-7 | |
| Scenario 4 | see D-12, D-13, D-14, D-15, D-16 | |
| Scenario 5 | see D-21, D-22, D-23, D-24 | |
| Scenario 6 | see D-26, D-27, D-28, D-29 | |
| Scenario 7 | see D-33 | |
| Scenario 8 | see D-36, D-37 | |

`NoSilentStuckWrite`, `NoUnsavedWins` and `QuietMeansSent` are defined in `reach.py`: D-13, D-15, D-27 and D-28 break liveness properties, which a finite trace cannot, so the stuck state itself is checked.

Paths of the brief without a ledger row:

| Finding | Trace |
|---|---|
| MC-5 import while a write, a waiting write and a submission are under way | `traces/import_while_saving.ndjson`: nothing mixes. An import between a render and its effects was not produced; React runs both in one go here |
| MC-6 failing writes, several changes merged into one write | `traces/write_fails.ndjson` |
| MC-14 restart with a request on its way | `traces/killed_with_request.ndjson` |
| MC-18 ordinary play in all modes | `traces/first_launch.ndjson`, `traces/campaign_two_levels.ndjson`, `traces/hell_and_weekly.ndjson`, `traces/shop_and_settings.ndjson` |
