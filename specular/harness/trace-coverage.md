Real coverage: 60/60 (100.0%)

58 of 58 traces in `traces/` are accepted by the current `spec/Trace.tla` from the first event to the last, 1942 events in all. Recount: `python3 harness/coverage.py` (writes this file). Every action writes at least one compared field.

## Actions

| Action | Status | Driven and observed by | Reason if not covered |
|---|---|---|---|
| StartWrite | covered | `writeAfter`, reached through the app's own commits; in flight = the state of the very promise `writeAfter` awaits (189 events: `hell_and_weekly`, `old_daily_completes` and 53 more) | |
| FinishWrite | covered | AsyncStorage's own JavaScript over a real SQLite file; `disk` read back from the file (183 events: `hell_and_weekly`, `old_daily_completes` and 52 more) | |
| FailWrite | covered | A second connection really locks the database: SQLite answers `database is locked`, `setItem` rejects (3 events: `remount_write_fails`, `write_fails`) | |
| HangWrite | excluded | | The storage engine never answers. The harness holds a real lock on the database file (`traces/write_never_answers.ndjson`) |
| SlowWrite | covered | The 10 s timer of `write`, for the write under way and for the one that waits (3 events: `slow_writes`, `write_never_answers`) | |
| HydrateRead | covered | `loadProgress` on a missing, good, partly invalid and unreadable save (72 events: `killed_after_write`, `read_fails_once` and 56 more) | |
| HydrateReadFail | covered | The database file is really locked at launch: `getItem` rejects with SQLite's error (14 events: `read_fails_board_opened`, `read_fails_over_midnight` and 3 more) | |
| HydrateApply | covered | `hydrateProgress`, also after a relaunch and after the player acted while the save was loading (86 events: `read_fails_board_opened`, `read_fails_once` and 56 more) | |
| LateWrite | covered | `update` after `await read()`: the changes of a session whose first read failed (2 events: `read_fails_once`, `setting_while_loading`) | |
| RetryRead | covered | The provider's own retry timer, and its `AppState` listener (6 events: `read_fails_board_opened`, `read_fails_then_resume` and 3 more) | |
| Render | covered | A layout effect in `DailyReminderSync` compares the context value React rendered (323 events: `clock_goes_back`, `old_daily_completes` and 56 more) | |
| EffReminder | covered | The effect of `DailyReminderSync`; a sync counts until its turn is over (114 events: `clock_goes_back`, `reminder_syncs_overlap` and 56 more) | |
| EffPlayerId | covered | The first effect of `LeaderboardSync` on a save without an id (3 events: `first_launch`, `first_submission_late` and 1 more) | |
| EffTicketDay | covered | The same effect on a new day, and on a day that comes back (9 events: `clock_goes_back`, `first_launch` and 6 more) | |
| EffSubmit | covered | The second effect of `LeaderboardSync`; `job` follows the variables of the effect: timer set, waiting for its turn, sending, retry due (38 events: `name_cleared`, `name_cleared_again` and 14 more) | |
| Crash | covered | Real `SIGKILL` of the process; the event is emitted by the first mount of `ProgressProvider` in the new process. Killed before and after the write reached the file, with a request on its way, with a write that hangs (7 events: `killed_after_write`, `killed_before_write` and 5 more) | |
| Remount | covered | The tree is unmounted and mounted again in the same JavaScript runtime while one write runs and one waits (5 events: `old_delivery_after_remount`, `remount_during_game` and 3 more) | |
| SetPreference | covered | Sound switch of the settings dialog, also while the save is loading (18 events: `clock_goes_back`, `write_fails` and 10 more) | |
| CommitOther | covered | Achievements, tutorial, theme, vibration, 3D board, drag setting (42 events: `campaign_two_levels`, `shop_and_settings` and 30 more) | |
| BuyCosmetic | covered | A purchase in the shop, confirmed in the alert (1 event: `shop_and_settings`) | |
| SetPlayerName | covered | The name field of the settings dialog, also emptied (11 events: `name_back_and_forth`, `name_cleared_again` and 5 more) | |
| SetReminder | covered | Reminder switch and hour buttons (6 events: `reminder_syncs_overlap`) | |
| Import | covered | Settings > Import: pasted code, confirmation, `replaceProgress`; from the menu and inside a game, with and without a player id (5 events: `import_during_game`, `import_from_won_level` and 3 more) | |
| ImportBackup | covered | `replaceProgress` on a save that could not be read, before it is copied (1 event: `unreadable_save_import`) | |
| ImportStore | covered | The same call after the copy, reported as `Import` (1 event: `unreadable_save_import`) | |
| OpenDaily | covered | Home and archive buttons; to the game and to the summary; while the save is loading (34 events: `clock_forgets_study_time`, `first_launch` and 22 more) | |
| OpenArchive | covered | A past day in the archive (5 events: `archive_old_screen`, `stale_archive`) | |
| OpenWeekly | covered | Home button (11 events: `clock_forgets_study_time`, `read_fails_game_left_open` and 5 more) | |
| OpenHell | covered | Home button (2 events: `hell_and_weekly`) | |
| OpenFree | covered | Free play start button (4 events: `free_counted_twice`, `free_resume_solved`) | |
| ResumeFree | covered | Free play resume button (2 events: `free_counted_twice`, `free_resume_solved`) | |
| OpenCampaign | covered | A station on the campaign map (10 events: `campaign_hint`, `campaign_two_levels` and 5 more) | |
| Back | covered | Back buttons, the system back button (`hardwareBackPress`) and the result dialog (`popTo`) (22 events: `archive_old_screen`, `clock_forgets_study_time` and 12 more) | |
| BackToMenu | covered | Menu buttons of the result dialog, the summary and the tutorial (`popToTop`) (5 events: `clock_goes_back`, `first_launch` and 3 more) | |
| BackToMap | covered | Campaign button of the tutorial above a level (`popTo`) (1 event: `tutorial_over_level`) | |
| ReopenMenu | covered | The archive opened from Home (4 events: `archive_old_screen`, `first_launch` and 2 more) | |
| OpenMenu | covered | Help > tutorial above a game (4 events: `clock_runs_while_away`, `tutorial_over_level` and 1 more) | |
| ShowSummary | covered | The train's own animation reaches the exit (10 events: `clock_goes_back`, `first_launch` and 8 more) | |
| ReplayDaily | covered | Replay button of the summary (3 events: `first_launch`, `replay_drops_today` and 1 more) | |
| NextBoard | covered | Result dialog in campaign, free play and hell (4 events: `campaign_two_levels`, `free_resume_solved` and 2 more) | |
| InitSession | covered | `useGame`'s initialization effect, in the screen's first render, after loading and after an import (76 events: `archive_old_screen`, `clock_forgets_study_time` and 36 more) | |
| ReturnKeeps | covered | The same effect when the player comes back and the board was not played elsewhere (5 events: `clock_runs_while_away`, `midnight_ticket_day` and 2 more) | |
| SolvedEffect | covered | The second effect of `useGame`, on a stored daily draft that is already solved. The game loads such a save but never writes one, so the test supplies it (1 event: `solved_draft`) | |
| StaleSolvedEffect | covered | The same effect in the flush that loads a won game again after an import; it still sees the solved board (CR-3). Reported by the app as `SolvedEffect`, told apart by the unsolved grid of the session (2 events: `import_from_won_level`, `import_from_won_weekly`) | |
| LeaveSession | covered | `setActive(false)`: a screen above the game, or the app in the background (7 events: `clock_runs_while_away`, `tutorial_over_level` and 3 more) | |
| ReturnSession | covered | `setActive(true)`: back on the game, or back in the app (5 events: `clock_runs_while_away`, `midnight_ticket_day` and 2 more) | |
| LeaveClosed | covered | A game closed while it was on top saves on blur or in its cleanup (8 events: `campaign_hint`, `clock_forgets_study_time` and 6 more) | |
| Move | covered | Strokes of the finger on the board (`pressIn`, `touchMove`, `touchEnd`) and cells set by a hint (79 events: `archive_old_screen`, `hell_and_weekly` and 33 more) | |
| Undo | covered | Toolbox button, also on a won board (3 events: `campaign_hint`, `free_resume_solved` and 1 more) | |
| Redo | covered | Toolbox button, also on a won board (3 events: `campaign_hint`, `free_resume_solved` and 1 more) | |
| Restart | covered | Settings > reset level, and Replay in the result dialog (5 events: `campaign_hint`, `campaign_two_levels` and 3 more) | |
| MarkHintUsed | covered | Hint button in the campaign (2 events: `campaign_hint`, `import_then_solve`) | |
| Midnight | excluded | | Passing of time. What the code does about it is `Render`, `EffTicketDay`, `EffReminder` and `Resume` |
| DateStepBack | excluded | | The phone changes its time zone. The harness changes `TZ` of the process |
| ReminderHourPasses | excluded | | Passing of time: the phone rings |
| GoAway | excluded | | The phone puts the app in the background; what a game does about it is `LeaveSession` |
| Resume | covered | React Native's real `AppState`; reported before the listeners of the app run (12 events: `clock_goes_back`, `clock_runs_while_away` and 8 more) | |
| Tick | excluded | | Passing of time |
| SyncTurn | covered | The turn of a sync in the queue of `syncDailyReminders`, carried out or skipped (114 events: `clock_goes_back`, `reminder_syncs_overlap` and 56 more) | |
| CancelDone | covered | `replaceReminders` through expo-notifications' own JavaScript; reminders on, off and refused by the system (113 events: `clock_goes_back`, `reminder_syncs_overlap` and 56 more) | |
| ScheduleDone | covered | The same function after its `Promise.all` (15 events: `reminder_solved_after_midnight`, `reminder_syncs_overlap` and 2 more) | |
| TimerFires | covered | The effect's own timers: 2 s, 15 s retry, and the return to the app (34 events: `name_cleared`, `name_cleared_again` and 14 more) | |
| SendStarts | covered | `deliver`, after the delivery before it has ended (34 events: `name_cleared`, `name_cleared_again` and 14 more) | |
| ServerHandles | excluded | | The PocketBase server, which the repository does not contain; the events come from the stub, which applies the rules of `docs/leaderboard-api.md` |
| ClientSees | covered | Real HTTP answers from the loopback server to GET, PATCH and POST: 200, 404 (nothing there, or an older revision), 400 (57 events: `name_cleared`, `name_cleared_again` and 14 more) | |
| ClientTimeout | covered | The app's own 10 s timer aborts the real request, before and after the server applied it (4 events: `answer_lost`, `first_submission_late` and 2 more) | |
| NetworkFails | covered | The server side really cuts the connection, and answers 503 (2 events: `submission_never_retried`) | |
| ServerHandlesLate | excluded | | The same server, for a write whose sender gave up or was killed |

## How close the readings are to the code

The whole `App.tsx` runs: provider, navigation, all screens, effects. Replaced are only the phone and the server around it. What is compared and is not simply a ref or state of the app:

| Field | Where it comes from |
|---|---|
| `loading` | The value handed to `useState(true)` and `setIsLoading`, noted at the call; React does not expose a state that is set but not rendered. At every `Render` the harness fails if it differs from the rendered `isLoading` |
| `inflight` | State of the promise of `setItem`, read from the engine |
| `job`, `sends`, `late` | The send effect keeps timer, `replaced` and `retrying` in closure variables; the emit points note them where they change. `late` counts writes the stub still holds after the client gave up |
| `disk` | The SQLite file, read through a separate connection and the app's own `parseProgress` |
| `scheduled` | The list kept by the stand-in for the phone's notification service. The app cannot read it; it holds the effect of the native calls that expo-notifications made |
| `now`, time | The app's `getLocalDateKey()` on a clock the harness moves. `ts` is real time |
| `record`, `answer` | The stand-in server |
| `sess.grid` | Cells equal to the board's own route, counted on the live grid. The harness fails if the value for "solved" and the app's `isSolved` disagree |

`mutation_check.py` changes one captured value at a time in real traces and expects TLC to reject the result (about 20 minutes, not part of `run.sh`). Last run: 1368/1441 changed values rejected. Not noticed are values the replay leaves out on purpose: `state.unsaved` when no read can use it any more, `sess.start` in modes that have no start time, `sync` of a reminder event (there is only one running sync), `from`/`today` of a daily opened from Home, `queued` of a failed read, `backup` of an import that needed none, and `state.retryTimer` right after the save was asked for again (the model also allows that without the timer). All are listed in `mutation_check.txt`.

## Unobservable Fields

| Field | Why it has no code counterpart |
|---|---|
| `nchg`, `res`, `epoch`, `lastImp`, `disk0`; `chg`, `ep`, `earn`, `freeIds` in documents | History of commits, imports and earned tickets, kept only for invariants |
| `viol`, `spent`; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over`, `blind` in stack entries | Bookkeeping of the Scenario invariants |
| `expect`, `lbClean` | Result of the latest plan; process without a failed request |
| `effq`, `flushing`, `dirty`; `drawn` in stack entries | React's internal schedule; the order of the events checks it |
| `gen`, `usedFree` | Counters behind random ids; visible as player id and free board number, which are compared |
| `waiting.who`, `waiting.cur`, `inflight.who`, `inflight.cur`, `inflight.hung`, `cov`, `late`, `lateW`, `old` | Which commit or provider an entry belongs to, what an unmounted provider or a waiting caller still holds, a promise that will never settle, whether the reminder hour is past: no such value exists in the code |

`err` after `FinishWrite` and `FailWrite` is observable but set a few microtasks after the event; the next `Render` compares it. `seen` of a menu is compared through `today` of the next `ReopenMenu`, `OpenDaily` or `OpenArchive`.

## Paths of the previous findings

Each trace takes the path that broke the invariant in the previous version. Replayed with the invariant switched on, it must hold now. (`python3 harness/reach.py`)

| Finding | Trace | Invariant | Result |
|---|---|---|---|
| MC-1 | `traces/archive_old_screen.ndjson` | `SlotKeepsNewestGame` | holds |
| MC-2 | `traces/replay_drops_today.ndjson` | `SlotKeepsNewestGame` | holds |
| MC-3 | `traces/old_daily_completes.ndjson` | `SlotKeepsNewestGame` | holds |
| MC-4 | `traces/import_during_game.ndjson` | `ImportIsolation` | holds |
| MC-4 | `traces/import_then_solve.ndjson` | `ImportIsolation` | holds |
| MC-5 | `traces/won_board_redo.ndjson` | `NoDraftForSolvedBoard` | holds |
| MC-5 | `traces/free_resume_solved.ndjson` | `NoDraftForSolvedBoard` | holds |
| MC-6 | `traces/free_counted_twice.ndjson` | `FreeBoardCountedOnce` | holds |
| MC-7 | `traces/remount_loses_change.ndjson` | `HydrationKeepsCommits` | holds |
| MC-7 | `traces/remount_loses_change.ndjson` | `AcknowledgedIsKept` | holds |
| MC-7 | `traces/remount_during_game.ndjson` | `AcknowledgedIsKept` | holds |
| MC-8 | `traces/write_never_answers.ndjson` | `SlowSaveStaysTold` | holds |
| MC-9 | `traces/read_fails_once.ndjson` | `StoredNewestOrTold` | holds |
| MC-9 | `traces/read_fails_then_resume.ndjson` | `HydrationKeepsCommits` | holds |
| MC-10 | `traces/unreadable_save_import.ndjson` | `ConfirmedImportCanBeStored` | holds |
| MC-11 | `traces/setting_while_loading.ndjson` | `HydrationKeepsCommits` | holds |
| MC-12 | `traces/midnight_ticket_day.ndjson` | `DayTicketsExact` | holds |
| MC-13 | `traces/clock_goes_back.ndjson` | `DayTicketsExact` | holds |
| MC-14 | `traces/reminder_solved_after_midnight.ndjson` | `ReminderDayAgrees` | holds |
| MC-14 | `traces/reminder_yesterday_after_midnight.ndjson` | `ReminderDayAgrees` | holds |
| MC-15 | `traces/stale_archive.ndjson` | `StreakOnlyFromTheDay` | holds |
| MC-16 | `traces/submissions_swap.ndjson` | `BelievedCurrentIsCurrent` | holds |
| MC-16 | `traces/submission_applied_late.ndjson` | `BelievedCurrentIsCurrent` | holds |
| MC-16 | `traces/submission_conflict.ndjson` | `BelievedCurrentIsCurrent` | holds |
| MC-17 | `traces/submission_never_retried.ndjson` | `BelievedCurrentIsCurrent` | holds |
| MC-18 | `traces/first_submission_race.ndjson` | `BelievedCurrentIsCurrent` | holds |
| MC-19 | `traces/name_cleared.ndjson` | `NoNameNoRecord` | holds |
| MC-20 | `traces/reminder_syncs_overlap.ndjson` | `ScheduledMatchesPlan` | holds |
| MC-21 | `traces/clock_runs_while_away.ndjson` | `RecordedTimeIsPlayTime` | holds |
| MC-22 | `traces/clock_forgets_study_time.ndjson` | `RecordedTimeIsPlayTime` | holds |

## Paths of this version

Each trace takes the path of a finding of this version: TLC reports the violation at the given event. Control: the same invariants hold in 5 traces of ordinary play (45 of 45 checks). This is not a bug confirmation. (`python3 harness/reach.py`)

| Finding | Trace | Invariant | Result |
|---|---|---|---|
| MC-23 | `traces/name_back_and_forth.ndjson` | `BelievedCurrentIsCurrent` | breaks at event 29 |
| MC-23 | `traces/name_cleared_again.ndjson` | `NoNameNoRecord` | breaks at event 44 |
| MC-24 | `traces/read_fails_board_opened.ndjson` | `NoLookedBoardReplacesStoredGame` | breaks at event 18 |
| MC-24 | `traces/read_fails_game_left_open.ndjson` | `NoLookedBoardReplacesStoredGame` | breaks at event 20 |
| MC-25 | `traces/study_time_slot_taken.ndjson` | `NoTimeTooShort` | breaks at event 14 |
| MC-26 | `traces/first_submission_late.ndjson` | `BelievedCurrentIsCurrent` | breaks at event 28 |
| MC-27 | `traces/removal_after_remount.ndjson` | `AcknowledgedIsKept` | breaks at event 25 |
| MC-28 | `traces/remount_write_fails.ndjson` | `StoredNewestOrTold` | breaks at event 17 |
| MC-29 | `traces/slow_writes.ndjson` | `SlowSaveStaysTold` | breaks at event 16 |
| MC-30 | `traces/old_delivery_after_remount.ndjson` | `BelievedCurrentIsCurrent` | breaks at event 32 |
| CR-3 | `traces/import_from_won_level.ndjson` | `ImportIsolation` | breaks at event 18 |
| CR-3 | `traces/import_from_won_weekly.ndjson` | `ImportIsolation` | breaks at event 20 |
| CR-5 | `traces/read_fails_over_midnight.ndjson` | `DayTicketsExact` | breaks at event 39 |
