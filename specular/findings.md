# Confirmation Report

Reproduced bugs: 17; other unresolved findings: 1; other dispositions: 39.

| Entry | Finding | Status | Counts as final bug? |
|---|---|---|---|
| 1 | MC-23 | REPRODUCED | yes |
| 2 | MC-24 | REPRODUCED | yes |
| 3 | MC-25 | REPRODUCED | yes |
| 4 | MC-26 | REPRODUCED | yes |
| 5 | MC-27 | REPRODUCED | yes |
| 6 | MC-28 | REPRODUCED | yes |
| 7 | MC-29 | REPRODUCED | yes |
| 8 | MC-30 | REPRODUCED | yes |
| 9 | CR-1 | REPRODUCED | yes |
| 10 | CR-2 | MASKED | no |
| 11 | CR-3 | REPRODUCED | yes |
| 12 | CR-5 | REPRODUCED | yes |
| 13 | CR-7 | REPRODUCED | yes |
| 14 | CR-D-49 | REPRODUCED | yes |
| 15 | CR-D-50 | REPRODUCED | yes |
| 16 | CR-D-51 | REPRODUCED | yes |
| 17 | CR-D-52 | REPRODUCED | yes |
| 18 | CR-D-53 | REPRODUCED | yes |
| 19 | CR-D-3 | FIXED | no |
| 20 | CR-D-8 | FIXED | no |
| 21 | CR-D-9 | FIXED | no |
| 22 | CR-D-10 | FIXED | no |
| 23 | CR-D-11 | FIXED | no |
| 24 | CR-D-19 | FIXED | no |
| 25 | CR-D-20 | FIXED | no |
| 26 | CR-D-25 | FIXED | no |
| 27 | CR-D-30 | FIXED | no |
| 28 | CR-D-31 | FIXED | no |
| 29 | CR-D-32 | FIXED | no |
| 30 | CR-D-34 | FIXED | no |
| 31 | CR-D-35 | FIXED | no |
| 32 | CR-D-38 | FIXED | no |
| 33 | CR-D-39 | FIXED | no |
| 34 | CR-D-40 | FIXED | no |
| 35 | CR-D-41 | FIXED | no |
| 36 | MC-1 | FIXED | no |
| 37 | MC-2 | FIXED | no |
| 38 | MC-3 | FIXED | no |
| 39 | MC-4 | FIXED | no |
| 40 | MC-5 | FIXED | no |
| 41 | MC-6 | FIXED | no |
| 42 | MC-7 | FIXED | no |
| 43 | MC-8 | FIXED | no |
| 44 | MC-9 | FIXED | no |
| 45 | MC-10 | FIXED | no |
| 46 | MC-11 | FIXED | no |
| 47 | MC-12 | FIXED | no |
| 48 | MC-13 | FIXED | no |
| 49 | MC-14 | FIXED | no |
| 50 | MC-15 | FIXED | no |
| 51 | MC-16 | FIXED | no |
| 52 | MC-17 | FIXED | no |
| 53 | MC-18 | FIXED | no |
| 54 | MC-19 | FIXED | no |
| 55 | MC-20 | FIXED | no |
| 56 | MC-21 | FIXED | no |
| 57 | MC-22 | FIXED | no |

## Entry 1: A message equal to the last settled one is not sent while another is under way, so the leaderboard keeps the other name or totals

- **Finding ID**: MC-23
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: The send effect of LeaderboardSync returns when key equals settledKeyRef.current, but that ref still names the previous message while a delivery is under way or after one whose answer was lost. The effect does not run again when the ref changes.
- **Trigger scenario**: The name goes from A to B and back to A (or is cleared and typed again, or typed and cleared again) while B is being sent, or after B reached the server and its answer was lost.
- **Impact**: The server keeps B and nothing is sent again: other players see the wrong name, do not see the player, or still see a player who left, until another message or a new launch.
- **Evidence**: [evidence 1](<confirmation/MC-23/report.md>), [evidence 2](<spec/output/Update_s6_names_bfs.out>), [evidence 3](<traces/name_back_and_forth.ndjson>), [evidence 4](<traces/name_cleared_again.ndjson>), [evidence 5](<spec/bug-report.md>)

## Entry 2: After failed reads at launch, opening a board replaces the stored game of that board once the save can be read

- **Finding ID**: MC-24
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: rebase replays the draft changes of the session over the save that is read late, and a draft change replaces the slot of the same board without comparing it with the stored game; an untouched board counts as a change. A game already open is not loaded again after a late read, so its next save also replaces the recovered draft.
- **Trigger scenario**: A game is started and stored. At the next launch the storage rejects the reads until after the tutorial has opened by itself; the player opens the board of the stored game before a later read succeeds. For daily and archive boards opening is enough; a weekly or hell board is lost when it is left; a campaign or free board needs one move.
- **Impact**: The started game is gone for good: storage holds an empty or almost empty board, no copy is kept and no message is shown. The previous version kept the stored game with the same steps.
- **Evidence**: [evidence 1](<confirmation/MC-24/report.md>), [evidence 2](<spec/output/Update_s9_recover_bfs.out>), [evidence 3](<spec/output/Update_s9_left_open_bfs.out>), [evidence 4](<spec/output/Update_s9_recover_played_bfs.out>), [evidence 5](<traces/read_fails_board_opened.ndjson>), [evidence 6](<traces/read_fails_game_left_open.ndjson>), [evidence 7](<spec/bug-report.md>)

## Entry 3: Study time is lost on leaving when the mode's draft slot holds another started board, such as last week's challenge

- **Finding ID**: MC-25
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: keepsDraft refuses an untouched draft, which only carries the play time, whenever the single slot of the mode holds another started board. The refusal is silent and the time is stored nowhere else. For the weekly challenge the board it protects can be last week's, which can no longer be opened.
- **Trigger scenario**: Make one move on a weekly challenge and leave it unfinished; the next week, open the new one, think, go back, open it again and solve it. Same with two archive days, or an Inferno level next to a started replay of the previous one.
- **Impact**: The clock restarts at zero at each opening, and the best time is stored too short for good: 109 s instead of 711 s after two five-minute visits, shown as 01:49 on the Home screen.
- **Evidence**: [evidence 1](<confirmation/MC-25/report.md>), [evidence 2](<spec/output/Update_s8_slot_bfs.out>), [evidence 3](<traces/study_time_slot_taken.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 4: A first submission carried out late by the server publishes a removed name again, or makes the server refuse the newer name and totals

- **Finding ID**: MC-26
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Only updates carry a revision. The creating POST has none, and giving it up after 10 s (or closing the app) does not undo it. removeScore counts a 404 as done although a creation may still be under way, and a creation refused with 400 because the record now exists is treated as final instead of being read again.
- **Trigger scenario**: A new player's creating POST gets no answer within 10 s, or the app is reopened while it is under way, and the player clears or changes the name. (b) The removal's GET answers 404 before the POST is carried out. (a) The POST is carried out between the next submission's GET and POST.
- **Impact**: (b) The name the player gave up is public on every other player's board and nothing removes it, not even reopening the app. (a) The board keeps the older name or totals until the next change of name, totals or day, or until the app is reopened. The player's own screen hides both.
- **Evidence**: [evidence 1](<confirmation/MC-26/report.md>), [evidence 2](<spec/output/Update_s6_first_bfs.out>), [evidence 3](<spec/output/Update_s6_post_bfs.out>), [evidence 4](<traces/first_submission_late.ndjson>), [evidence 5](<spec/bug-report.md>)

## Entry 5: A removal answered after the activity was recreated lets the old provider overwrite newer progress

- **Finding ID**: MC-27
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: LeaderboardSync.deliver() calls markLeaderboardRemoved() after an awaited removal without checking that it is still mounted; update() and write() of the unmounted ProgressProvider then hand its old document to the write queue shared with the new provider.
- **Trigger scenario**: The player clears their name; while the removal is under way Android recreates the activity in the same JavaScript runtime; the player makes progress; the old removal is answered; the app is closed before anything else is saved.
- **Impact**: The stored save goes back to the state before the activity was recreated: a won level, a setting or an imported save already reported as saved is gone at the next start, with no message.
- **Evidence**: [evidence 1](<confirmation/MC-27/report.md>), [evidence 2](<spec/output/Update_s6_old_provider_kept_bfs.out>), [evidence 3](<traces/removal_after_remount.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 6: After the activity was recreated, the failure of a write that was still pending is not shown

- **Finding ID**: MC-28
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: loadProgress gives a new provider the newest queued save before its write has settled, without saying so. If the write then fails or hangs, only the unmounted provider hears of it, and its setError does nothing.
- **Trigger scenario**: The player makes a change, Android recreates the activity in the same JavaScript runtime while the write is pending, and the write is then rejected.
- **Impact**: The app shows the change as saved (for example today's puzzle won) with no message, while storage holds the older save. The change is lost if the app closes before another change.
- **Evidence**: [evidence 1](<confirmation/MC-28/report.md>), [evidence 2](<spec/output/Update_s4_remount_fail_bfs.out>), [evidence 3](<traces/remount_write_fails.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 7: An older slow write that lands clears the message that a newer change is not saved

- **Finding ID**: MC-29
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: write() calls setError(null) after every successful write, without checking whether unsavedRef still holds a newer change. The message is one value shared by all writes, and the newer change's own 10 s timer has already fired, so nothing shows it again.
- **Trigger scenario**: Storage takes more than 10 s per write. One change is being written and a newer one waits; both are announced as not saved. The first write lands.
- **Impact**: The 'last change could not be saved' message disappears from the screen while the last change is not stored. If the second write never answers, or the app is closed before it lands, the change is lost and the player was last told nothing was wrong.
- **Evidence**: [evidence 1](<confirmation/MC-29/report.md>), [evidence 2](<spec/output/Update_s4_slow_bfs.out>), [evidence 3](<traces/slow_writes.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 8: A delivery that outlives its component overwrites the newer leaderboard record with an older name

- **Finding ID**: MC-30
- **Status**: REPRODUCED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: The promise that orders the sends (sendingRef) belongs to one mounted LeaderboardSync. After a remount in the same JavaScript runtime the old delivery goes on and the new component does not wait for it. submitScore reads the revision first, so an old delivery whose GET is answered late sends its older name with the newest revision + 1, and the server's rule accepts it.
- **Trigger scenario**: A named player's GET is slow (under the 10 s limit). Meanwhile the player changes or clears the name and Android recreates the activity (font size, display size or language changed); the new component sends the new state, then the old GET is answered.
- **Impact**: Other players see the older name until the player's next launch, ranked change or day. A player who cleared the name is back on the boards with name and totals, and no later launch sends anything.
- **Evidence**: [evidence 1](<confirmation/MC-30/report.md>), [evidence 2](<spec/output/Update_s6_old_delivery_bfs.out>), [evidence 3](<traces/old_delivery_after_remount.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 9: The last free board solved before the update can be counted and paid a second time

- **Finding ID**: CR-1
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: completeFree appends only the new board to freeSolvedIds. A save from the old version has no such list, and its freeLastSolvedId is never copied into it, so the next counted board makes the game forget the previous one.
- **Trigger scenario**: In the old version, solve free board A, then Undo and Redo or reset it, so its draft is stored. Update. Solve another free board in a single stroke, then resume A and finish it.
- **Impact**: A counts as a second trip and pays 5 more tickets if it is 6x6 or larger; the result card and the shop balance show the extra tickets, and they stay after a restart.
- **Evidence**: [evidence 1](<confirmation/CR-1/report.md>)

## Entry 10: A solved game covered while its train runs stays mounted under another game of the same draft slot

- **Finding ID**: CR-2
- **Status**: MASKED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: GameScreen calls navigation.replace and popTo without a target, so the router acts on the screen on top instead of the game that asks. A solved game covered by another screen replaces that screen and stays mounted.
- **Trigger scenario**: Win a game, open the tutorial or the achievement banner while the train is still running, let the train arrive, then use the summary's Replay or the result dialog's button and play the new game.
- **Impact**: Two games of one draft slot are mounted and Back leads to the old solved board. Its moves and undo would replace the newer draft, but useGame does not save a board already won.
- **Evidence**: [evidence 1](<confirmation/CR-2/report.md>)

## Entry 11: Importing a save from a won board records that win in the imported save, with a time of 0 and without its draft

- **Finding ID**: CR-3
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: An import changes the session key. The session effect in useGame resets completionRequestedRef and marks the new session as initialized, then the completion effect of the same commit still sees the analysis of the old, solved grid and calls recordCompletion on the imported document.
- **Trigger scenario**: Win a board, dismiss the result, open the settings from that game, paste a save code and confirm the replacement.
- **Impact**: The imported save gains a win it never had (campaign level with 3 stars, weekly or archive best time of 0 ms, Inferno level, free board, and their tickets), loses its own draft of that board, does not save the next moves of the restarted game, and wrong totals go to the leaderboard.
- **Evidence**: [evidence 1](<confirmation/CR-3/report.md>), [evidence 2](<spec/output/MC_hunt_s3_import_bfs.out>), [evidence 3](<traces/import_from_won_level.ndjson>), [evidence 4](<traces/import_from_won_weekly.ndjson>), [evidence 5](<spec/bug-report.md>)

## Entry 12: Tickets won while the save cannot be read count on the day it is read again, not the day they were won

- **Finding ID**: CR-5
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: unsavedRef keeps the changes without the date they were made on, and rebase applies them again through applyChange, which reads the local date at that moment.
- **Trigger scenario**: Storage reads fail from the start of the app; the player wins on day D; the save becomes readable on day D+1, on resume or by the provider's own retry.
- **Impact**: Day D is closed without the tickets, and day D+1 starts with them: the public board of D+1 ranks the player on tickets not won that day.
- **Evidence**: [evidence 1](<confirmation/CR-5/report.md>), [evidence 2](<spec/output/Update_s5_late_read_bfs.out>), [evidence 3](<traces/read_fails_over_midnight.ndjson>), [evidence 4](<spec/bug-report.md>)

## Entry 13: Returning to the app cancels today's reminder when Android has not delivered it yet

- **Finding ID**: CR-7
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Every return to the foreground now runs a full reminder sync, which cancels all scheduled notifications and then skips today because its hour has passed. On Android 12+ the alarm is inexact, so today's reminder can still be pending at that moment.
- **Trigger scenario**: The app was opened earlier the same day, the daily puzzle is unsolved, and the player returns to the app after the reminder hour but before Android delivers the alarm, then leaves without solving.
- **Impact**: No reminder is shown that day. The previous version delivered it in the same sequence.
- **Evidence**: [evidence 1](<confirmation/CR-7/report.md>)

## Entry 14: An import made inside a game never shows its result message

- **Finding ID**: CR-D-49
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: An import changes the session key of the open game, so GameContent draws only its loading view for one render. That unmounts the settings dialog and the SaveTransfer whose message is set after the import.
- **Trigger scenario**: Open a game, then Settings, Import, paste a valid code, Import this code, Replace.
- **Impact**: The dialog comes back scrolled to the top without any result: neither 'Game imported!', nor that it could not be saved, nor that reminders were turned off because the phone refused them. The version before the update showed the message.
- **Evidence**: [evidence 1](<confirmation/CR-D-49/report.md>)

## Entry 15: Leaving a campaign level after an import, without drawing, opens its locked zone in the imported save

- **Finding ID**: CR-D-50
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: useGame saves a campaign draft on leaving even when nothing is drawn (marked untouched), and getUnlockedZones counts any campaign draft as progress in its zone without checking isUnderWay.
- **Trigger scenario**: Inside a campaign level whose zone is locked in the save being imported and not won there: Settings, Import, Replace, then the back button or another app, without drawing.
- **Impact**: The zone stays open in the imported save after a restart, and if it is the second open zone the new-horizons achievement adds 50 spendable tickets.
- **Evidence**: [evidence 1](<confirmation/CR-D-50/report.md>)

## Entry 16: A name cleared in the previous version stays public after the app is updated

- **Finding ID**: CR-D-51
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: parseProgress reads a missing leaderboardRemoval field as false, so a save of the previous version with an empty name and a player id never asks for its online record to be emptied.
- **Trigger scenario**: The player clears the leaderboard name in e2d8cde, which leaves the record online, then updates to ed7b97c; or imports in ed7b97c a save code exported by e2d8cde after clearing the name.
- **Impact**: Other players still see the old name and totals on the leaderboard, while the player's own screen hides the row.
- **Evidence**: [evidence 1](<confirmation/CR-D-51/report.md>)

## Entry 17: On the web, a game left open in one tab writes its old grid into a save imported in another tab

- **Finding ID**: CR-D-52
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: The storage listener and update() take over the document another tab wrote without telling open games it was replaced: importCount lives in the importing tab only, so the session key of a game open elsewhere does not change and its old grid, time and hint flag stay in refs.
- **Trigger scenario**: Web build, two tabs: play a level in tab A, import a save code in tab B, go back to tab A and make a move without leaving the game.
- **Impact**: The old board is stored in the imported save and its solve is credited there for good (level completed, stars from the old time and hint). With two windows side by side, an imported draft of the same board is replaced by the old grid.
- **Evidence**: [evidence 1](<confirmation/CR-D-52/report.md>)

## Entry 18: Imports and older copies leave or bring back an old name on the leaderboard

- **Finding ID**: CR-D-53
- **Status**: REPRODUCED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: replaceProgress asks for the removal of the device's leaderboard record only when the player id does not change, and it drops the former id. submitScore merges the totals with the stored record but always writes its own name, and nothing on an emptied record tells an older copy that the player left.
- **Trigger scenario**: (a) Import a save code that has another player id on a device whose player is on the leaderboard. (b) Transfer a save, rename the player or clear the name on the new copy, then open the older copy.
- **Impact**: (a) The former record stays listed under its old name, and no copy holds its id any more to empty it. (b) The older name replaces the new one until the new copy is opened again; a player who had left the boards is listed again and stays listed, while the new copy hides that row from them.
- **Evidence**: [evidence 1](<confirmation/CR-D-53/report.md>)

## Entry 19: Reset confirmed after the daily summary opens saves a draft for the finished day, so the next replay starts with its clock already running

- **Finding ID**: CR-D-3
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: The Reset confirmation outlives GameScreen and keeps its dispatch; useGame's dispatch checks only the session key, so an unmounted game restarts and saves a daily draft. Repaired in useGame.ts:345-347, GameScreen.tsx:325-333.
- **Trigger scenario**: Solve the daily, open Settings > Reset while the train runs, let the daily summary replace the game, confirm Reset, later press Replay on the summary.
- **Impact**: No longer occurs on the new source: A closed game ignores the late confirmation.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 20: Leaving the untouched name field after an import writes the pre-import name over the imported one

- **Finding ID**: CR-D-8
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: SettingsDialog keeps the name in local state that is reset only when the dialog opens, and its blur handler saves that draft unconditionally. An import from the same dialog changes the saved name without refreshing the draft. Repaired in SettingsDialog.tsx:138-165,220-223.
- **Trigger scenario**: Import a save from the settings dialog, then focus the name field in the same dialog and leave it without typing.
- **Impact**: No longer occurs on the new source: The field follows the imported name; an untouched field saves nothing.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 21: Opening an older copy of a transferred save lowers the newer leaderboard record

- **Finding ID**: CR-D-9
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: replaceProgress adopts the imported playerId, so two copies share one record. LeaderboardSync forgets what it sent at every launch and sends its totals again, and submitScore overwrites the record without comparing it. Repaired in api.ts:240-255.
- **Trigger scenario**: Export on copy A, import on copy B, play on copy B, then open copy A without playing.
- **Impact**: No longer occurs on the new source: The higher totals are kept. The name of the older copy and the former record of the device: CR-D-53.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 22: Importing a save with reminders on never asks for notification permission, so none is scheduled

- **Finding ID**: CR-D-10
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: replaceProgress copies settings.reminderEnabled from the imported save, but the permission is requested only when the switch is turned on by hand; syncDailyReminders then returns silently, and the sync effect does not depend on the permission. Repaired in SaveTransfer.tsx:65-81.
- **Trigger scenario**: A save exported from a phone with reminders on is imported on a phone that has not granted notification permission (Android 13+ or iOS).
- **Impact**: No longer occurs on the new source: The permission is asked before the import; refused means off.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 23: An import drops unreadable entries and still reports success

- **Finding ID**: CR-D-11
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: importSaveCode reads parsed.recovered only to refuse other versions and does not return it, parseProgress leaves unknown fields out without setting recovered, and SaveTransfer then shows the plain success message. Repaired in saveCode.ts:119-168, SaveTransfer.tsx:98-110.
- **Trigger scenario**: A player imports, in Settings, a code holding entries this build cannot read: a code from a build with other saved fields under the same PROGRESS_VERSION, or a damaged code that is still valid JSON.
- **Impact**: No longer occurs on the new source: The question says that part of the save will be lost.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 24: A failed save is not shown on the shop, so an unsaved purchase looks successful

- **Finding ID**: CR-D-19
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: ShopScreen drops the false returned by buyCosmetic and equipCosmetic and never renders storageError, while commit has already put the unsaved change in the React state. Repaired in ShopScreen.tsx:283-288.
- **Trigger scenario**: The storage write rejects (storage or quota full) when the player buys or equips an item, and the app is closed from the shop.
- **Impact**: No longer occurs on the new source: The shop shows the message.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 25: On the web, a second open tab overwrites the first tab's progress with its older copy

- **Finding ID**: CR-D-20
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: Each tab loads the progress document once and then saves its whole in-memory copy, with no storage listener, revision check or merge; the write queue only orders writes inside one tab. Repaired in progressStorage.ts:613-644, ProgressProvider.tsx:316-342.
- **Trigger scenario**: Web build with two tabs of the same origin open: win a level in tab 1, then change a setting or play in tab 2, which loaded before that win.
- **Impact**: No longer occurs on the new source: Each change is applied to what the other tab saved. A game left open across an import: CR-D-52.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 26: Setting the clock back during a game records a best time of zero

- **Finding ID**: CR-D-25
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: useGame measures a game as Date.now() minus its start and clamps negative values to 0; the best-time updates accept 0 and then never replace it. Repaired in useGame.ts:149-156, dailyProgress.ts:21-37.
- **Trigger scenario**: The device clock goes back past the start of an unfinished daily, archive or weekly game (by hand, or automatic time correcting a fast clock), then the game is solved.
- **Impact**: No longer occurs on the new source: Play time is measured on a clock that only moves forward; an old 0 is no record.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 27: A failed load creates an extra public leaderboard record

- **Finding ID**: CR-D-30
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: LeaderboardSync checks only isLoading, so after a failed read it gives the empty in-memory document a new random player id and submits it; the provider does not expose that the document cannot be stored. Repaired in LeaderboardSync.tsx:42-44, LeaderboardScreen.tsx:250-258.
- **Trigger scenario**: The saved progress cannot be read at launch (for example Chrome blocks site data, so localStorage throws) and the player types a name, as the leaderboard screen invites them to.
- **Impact**: No longer occurs on the new source: Nothing is sent without a save.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 28: A player outside the first 50 is always shown as number 51 on the leaderboard

- **Finding ID**: CR-D-31
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: LeaderboardScreen appends the player's own row to the 50 fetched rows and shows its position in that list as the rank; the client never asks the server for the player's real rank or for a total. Repaired in LeaderboardScreen.tsx:89-145, api.ts:344-377.
- **Trigger scenario**: More than 51 named players on a board, and a player ranked 52nd or lower opens it (for example a new player who has just picked a name).
- **Impact**: No longer occurs on the new source: The rank comes from the server.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 29: A stalled response body leaves the leaderboard loading with no error and no Retry

- **Finding ID**: CR-D-32
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: request() clears its 10 s abort timer once the response headers arrive; fetchLeaderboard then awaits response.json() with no time limit. Repaired in api.ts:79-119.
- **Trigger scenario**: The player opens the leaderboard; headers and the start of the body arrive, then the rest of the body stalls on an open connection.
- **Impact**: No longer occurs on the new source: The limit covers the body.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 30: The streak reminder promises a streak that is already lost

- **Finding ID**: CR-D-34
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: syncDailyReminders puts the streak text on the first planned reminder. When today is skipped because the reminder hour has passed, that reminder is tomorrow's, after the last day that could save the streak. Repaired in reminders.ts:111-126.
- **Trigger scenario**: With a streak alive and today's puzzle unsolved, the app is opened after the reminder hour, the puzzle is not solved, and the app is not opened again before the next day's reminder.
- **Impact**: No longer occurs on the new source: The streak text stands only on the last day that can save it.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 31: Daily reminders ring at the wrong local hour after a time zone change

- **Finding ID**: CR-D-35
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: Reminders are queued at absolute instants (DATE triggers) and the DailyReminderSync effect depends on the local date and settings but not on the time zone. Repaired in DailyReminderSync.tsx:21,30-55.
- **Trigger scenario**: The phone changes time zone and the app returns to the foreground in the same process, on the same local date, with settings and daily status unchanged.
- **Impact**: No longer occurs on the new source: Every return plans again. New side effect on Android 12 and later: CR-7.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 32: A solved daily puzzle pays again when the same day is replayed from the archive

- **Finding ID**: CR-D-38
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: getEarnedTickets and the Historian achievement count every key of archiveBestTimes, without leaving out days already paid through completedDaily, and the archive screen opens solved days as archive games. Repaired in archive.ts:39-46, wallet.ts:46.
- **Trigger scenario**: Solve a daily puzzle on its day; on a later day tap the same solved day in the archive and solve it again.
- **Impact**: No longer occurs on the new source: Paid once; lower totals of some players are intended (project owner).
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 33: Replaying a beaten weekly, hell or free board announces tickets that are not paid

- **Finding ID**: CR-D-39
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: GameScreen reads its 'already won' flags once, when the screen mounts, and restartPuzzle does not refresh them before the next result message is built. Repaired in GameScreen.tsx:182-187,315-323.
- **Trigger scenario**: Beat the weekly challenge or a hell level, press Rejouer in the result dialog and win again; in free play, close the dialog, reset the level in the settings and win again.
- **Impact**: No longer occurs on the new source: The flags are read again for each replay.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 34: Resetting a won campaign level keeps the old hint flag, so a hint-free replay is denied its no-hint star

- **Finding ID**: CR-D-40
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: The restart action starts a new game (completion guard, timer, result) but keeps hintUsedRef from the game already won, and saves it into the new draft. Repaired in useGame.ts:387-391.
- **Trigger scenario**: Win a campaign level with a hint, close the result card with Android back or Escape, reset the level from Settings, solve it again without a hint.
- **Impact**: No longer occurs on the new source: A won game ends with its hint (intended, project owner).
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 35: A typed leaderboard name is lost when the settings dialog closes without a blur event (Android: Continue, backdrop, Back; web: Escape)

- **Finding ID**: CR-D-41
- **Status**: FIXED
- **Source**: Code Review
- **Confirmation**: Current confirmation.
- **Description**: Previous version: SettingsDialog calls setPlayerName only from the text field's onBlur and onSubmitEditing; onClose never saves the typed text, and removing the Modal does not deliver a blur event to React. Repaired in SettingsDialog.tsx:138-159.
- **Trigger scenario**: Type a leaderboard name and close the dialog while the field still has focus: Continue, backdrop or Back on Android, Escape on the web.
- **Impact**: No longer occurs on the new source: Closing saves the typed name.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/regression/new-source.log>), [evidence 3](<harness/regression/old-source.log>)

## Entry 36: A game screen left in the stack overwrites the newer draft of its mode

- **Finding ID**: MC-1
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: navigate() pushes menus over a mounted game screen, and useGame.saveDraft writes the old session's grid into the mode's single draft slot without checking what the slot holds. Repaired in GameScreen.tsx:431-453 popTo/popToTop; TutorialScreen.tsx:172-181.
- **Trigger scenario**: Leave a game through its result dialog or the replayed tutorial, play another game of the same mode, go back to the old screen and make one move (or Undo).
- **Impact**: No longer occurs on the new source: Going back to a menu closes the game, so no older game under way is left in the slot. A game already won can stay under the next one, but it saves nothing: CR-2 (MASKED; 11,901 navigation states searched in its confirmation, none with a second game under way).
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/archive_old_screen.ndjson>), [evidence 4](<traces/tutorial_over_level.ndjson>)

## Entry 37: Replaying an older daily from its summary erases today's daily draft

- **Finding ID**: MC-2
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: prepareDailySession clears the single dailyDraft slot whenever the stored draft has another date, without checking which date is newer, and the summary's Replay opens a past day in 'daily' mode. Repaired in DailySummaryScreen.tsx:551-560, ProgressProvider.tsx:387-392.
- **Trigger scenario**: Solve day 1's daily, press Menu, pass midnight, start day 2's daily, go Back twice to day 1's summary, press Replay.
- **Impact**: No longer occurs on the new source: A day that is over is replayed from the archive slot.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/replay_drops_today.ndjson>)

## Entry 38: Completing an older daily erases today's draft

- **Finding ID**: MC-3
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: completeDaily writes dailyDraft: null without comparing the stored draft's date and puzzle with the completed board. Repaired in ProgressProvider.tsx:398-410.
- **Trigger scenario**: Yesterday's daily stays mounted under a second menu (Help > replay tutorial > Menu); after midnight today's daily is started, the player goes back and finishes yesterday's board in one stroke.
- **Impact**: No longer occurs on the new source: Only the draft of the completed board is removed.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/old_daily_completes.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 39: Importing a save inside an open game leaves that game running, and its next move overwrites the imported draft

- **Finding ID**: MC-4
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: replaceProgress commits the imported document without ending mounted games. useGame's init effect returns early because the session key (mode and puzzle or date) is unchanged, so the grid, start time and hint flag of the replaced save stay in refs and are written into the imported document. Repaired in ProgressProvider.tsx:651, useGame.ts:114,193-254.
- **Trigger scenario**: Open a game, import a save code from the Settings dialog of that game, close the dialog, then make any move without leaving the game.
- **Impact**: No longer occurs on the new source: The open game is loaded again from the imported save. The board of MC-4, a game under way, no longer writes into it. New side effects: CR-3 (import from a board already won), CR-D-49, CR-D-50, CR-D-52.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/import_during_game.ndjson>), [evidence 4](<traces/import_then_solve.ndjson>), [evidence 5](<harness/regression/new-source.log>), [evidence 6](<harness/regression/old-source.log>)

## Entry 40: Undo and Redo on a won board bring its draft back

- **Finding ID**: MC-5
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: useGame.dispatch saves a draft for every unsolved grid even after the win, and recordCompletion returns early on the second solve because completionRequestedRef is still true, so nothing removes that draft. Repaired in useGame.ts:408-412.
- **Trigger scenario**: Win a board, then press Undo and Redo while the train runs or after closing the result dialog. Changing the won board and pressing Undo does the same.
- **Impact**: No longer occurs on the new source: A won session saves nothing more.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/won_board_redo.ndjson>), [evidence 4](<traces/free_resume_solved.ndjson>), [evidence 5](<harness/regression/new-source.log>), [evidence 6](<harness/regression/old-source.log>)

## Entry 41: A solved free play board is counted and paid again after another free board is solved

- **Finding ID**: MC-6
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: completeFree remembers only the last solved free board (freeLastSolvedId), so solving any other free board makes an earlier one count again. Repaired in ProgressProvider.tsx:475-493, freePlay.ts:168-174.
- **Trigger scenario**: Solve free board A, open the settings screen from its result card, solve board B, go back to A, reset it and solve it again.
- **Impact**: No longer occurs on the new source: Solved boards are remembered. Not remembered: the last board solved in the previous version, CR-1.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/free_counted_twice.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 42: A provider remount loses a waiting change and then erases it from storage

- **Finding ID**: MC-7
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: The write queue is module-level and survives a remount of ProgressProvider, but loadProgress reads storage without waiting for it. The new provider starts from an older document and bases every later write on it. Repaired in progressStorage.ts:646-653.
- **Trigger scenario**: A change waits behind a slow storage write while Android recreates the activity in the same JavaScript runtime; the player then makes any other change.
- **Impact**: No longer occurs on the new source: The new provider starts from the newest queued save. Double fault: MC-28.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/remount_loses_change.ndjson>), [evidence 4](<traces/remount_during_game.ndjson>), [evidence 5](<harness/regression/new-source.log>), [evidence 6](<harness/regression/old-source.log>)

## Entry 43: A write that never settles blocks every later save without a message

- **Finding ID**: MC-8
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: writeAfter awaits the previous AsyncStorage.setItem with no timeout, and commit reports an error only after saveProgress settles. Repaired in ProgressProvider.tsx:239-259.
- **Trigger scenario**: On Android, one setItem is never answered, for example because other jobs hold every thread of the shared AsyncTask pool that AsyncStorage 2.2.0 uses by default.
- **Impact**: No longer occurs on the new source: After 10 s the player is told that the change is not saved. Later saves still wait behind the hanging write; the missing message was the finding.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/write_never_answers.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 44: One failed read at launch means nothing is saved for the whole session

- **Finding ID**: MC-9
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: loadProgress runs once per launch. When getItem rejects, canPersistRef stays false for the life of the provider, so commit returns before saveProgress for every later change; callers discard the false result and nothing reads the save again. Repaired in ProgressProvider.tsx:266-314.
- **Trigger scenario**: The single getItem at launch rejects (storage error); storage works again right after; the player keeps playing and later closes the app.
- **Impact**: No longer occurs on the new source: The save is read again and the session's changes are stored with it. New side effects: MC-24, CR-5.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/read_fails_once.ndjson>), [evidence 4](<traces/read_fails_then_resume.ndjson>), [evidence 5](<harness/regression/new-source.log>), [evidence 6](<harness/regression/old-source.log>)

## Entry 45: A confirmed import is never stored after a load that failed

- **Finding ID**: MC-10
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: canPersistRef is set only by the load at mount. After a rejected read, an unparsable document or another version it stays false, and replaceProgress goes through the same commit check, so saveProgress is never called. Repaired in ProgressProvider.tsx:642-650.
- **Trigger scenario**: The stored progress cannot be loaded at launch; the player imports a save code in the settings and confirms Remplacer.
- **Impact**: No longer occurs on the new source: The confirmed import is stored; the unreadable text is copied first.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/unreadable_save_import.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 46: A setting changed while the save is loading is undone without a message

- **Finding ID**: MC-11
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: hydrateProgress replaces progressRef and the React state with the loaded document without looking at commits made before it. commit returns false during loading, sets no error, and the settings dialog ignores the result. Repaired in ProgressProvider.tsx:233-237,280-285.
- **Trigger scenario**: Android recreates the activity in a living process (font size, display size or language changed), the splash screen is no longer held, the storage read takes longer than two taps, and the player changes a setting in that time.
- **Impact**: No longer occurs on the new source: The change is applied to the loaded save.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/setting_while_loading.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 47: Tickets earned by the first change of a new day are missing from today's total

- **Finding ID**: MC-12
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: LeaderboardSync starts the ticket day in an effect that runs only after a document change, and uses getEarnedTickets of the document that already contains that change as the day's start value. Repaired in ProgressProvider.tsx:159-164, wallet.ts:65-80.
- **Trigger scenario**: The app stays open or in the background over midnight and the first document change of the new day earns tickets: a first purchase, a daily drawn in one stroke, or a board left one stroke from the end.
- **Impact**: No longer occurs on the new source: The day starts before the change. Other mechanism, after a failed read: CR-5.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/midnight_ticket_day.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 48: Today's leaderboard tickets start over when the local date goes back over midnight

- **Finding ID**: MC-13
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: The save keeps one ticketDay, and LeaderboardSync overwrites it whenever its date differs from the local date, also when the date goes back. Repaired in wallet.ts:65-80 (ticketHistory).
- **Trigger scenario**: Tickets are earned on a date, the app is opened or changed after midnight, then a time zone or clock change brings the first date back.
- **Impact**: No longer occurs on the new source: The day's count goes on from where it was.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/clock_goes_back.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 49: After midnight in the foreground, daily reminders are planned for the wrong day

- **Finding ID**: MC-14
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: DailyReminderSync keeps today in state and refreshes it only on AppState active, while syncDailyReminders applies todayDone to the current date. After midnight in the foreground the flag and the date belong to different days. Repaired in useToday.ts, DailyReminderSync.tsx:17-55.
- **Trigger scenario**: The app stays in the foreground over midnight, then the player either solves the new day's puzzle or finishes the puzzle of the day before, and does not reopen the app before the reminder hour.
- **Impact**: No longer occurs on the new source: One date for the flag and the plan.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/reminder_solved_after_midnight.ndjson>), [evidence 4](<traces/reminder_yesterday_after_midnight.ndjson>), [evidence 5](<harness/regression/new-source.log>), [evidence 6](<harness/regression/old-source.log>)

## Entry 50: Archive screen kept open over midnight opens the finished day as a daily and credits it to the streak

- **Finding ID**: MC-15
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: DailyArchiveScreen computes today only during render and openDay compares the tapped day with that stale value; completeDaily never checks the date. Repaired in DailyArchiveScreen.tsx:183,195-206.
- **Trigger scenario**: Leave the archive screen open over midnight, or resume the app on it the next day, then tap the day still marked as today and solve it.
- **Impact**: No longer occurs on the new source: The date is asked again at the tap: yesterday opens as an archive game.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/stale_archive.ndjson>)

## Entry 51: An older score submission can overwrite a newer one while the app believes the newest is stored

- **Finding ID**: MC-16
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: LeaderboardSync starts each submission without waiting for the one before and marks its key as sent at once; the request carries nothing that lets the server refuse an older one that arrives later. Repaired in LeaderboardSync.tsx:104-113, api.ts:188-213.
- **Trigger scenario**: Two ranked changes more than 2 s apart; the first request is delayed (short connection loss, or a slow hop beyond the 10 s client timeout) and reaches the server after the second.
- **Impact**: No longer occurs on the new source: One delivery at a time; a late update is refused by its revision and sent again. Other paths to an older record: MC-23, MC-26.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/submissions_swap.ndjson>), [evidence 4](<traces/submission_applied_late.ndjson>), [evidence 5](<traces/submission_conflict.ndjson>), [evidence 6](<harness/regression/new-source.log>), [evidence 7](<harness/regression/old-source.log>)

## Entry 52: A failed leaderboard submission is not sent again until a ranked value, the name or the day changes, or the app is launched again

- **Finding ID**: MC-17
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: The send effect of LeaderboardSync depends on the submission key alone. When submitScore rejects, the catch handler only resets lastSentRef; a ref write causes no render, the key is unchanged, so the effect does not run again and nothing else retries. Repaired in LeaderboardSync.tsx:94-121.
- **Trigger scenario**: A player with a name renames themselves or earns tickets, and the single request sent 2 seconds later fails (offline, dropped connection, 5xx, or the 10 s timeout). The network then works, and the player makes no other ranked change.
- **Impact**: No longer occurs on the new source: Retry by timer and on return to the app.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/submission_never_retried.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 53: Two overlapping first submissions leave the older name or totals on the leaderboard

- **Finding ID**: MC-18
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: submitScore creates the record with POST after a 404 and has no way back to PATCH when the create is refused because an earlier overlapping submission already created it. LeaderboardSync lets submissions overlap and does not resend a failed one. Repaired in LeaderboardSync.tsx:104-113.
- **Trigger scenario**: A new player's name or totals change again at least 2 s after the first change, while the first submission's PATCH and POST are still under way on a slow link.
- **Impact**: No longer occurs on the new source: First submissions no longer overlap. Remaining path after a timeout: MC-26.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/first_submission_race.ndjson>)

## Entry 54: Clearing the name leaves the old public record on the leaderboard

- **Finding ID**: MC-19
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: LeaderboardSync builds a submission only while a name is set, so emptying the name sends nothing, and the client has no other call that removes or blanks the record. Repaired in ProgressProvider.tsx:604-615, api.ts:267-285.
- **Trigger scenario**: A player whose record is on the server empties the name field in the settings.
- **Impact**: No longer occurs on the new source: The record is emptied and hidden. Remaining paths: MC-23, MC-26, CR-D-51.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/name_cleared.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 55: Overlapping reminder syncs leave outdated or duplicate notifications

- **Finding ID**: MC-20
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: syncDailyReminders cancels every reminder, awaits the permission and the Android channel, then schedules the plan it was called with. DailyReminderSync starts it on each plan change without waiting for the previous call, and nothing drops an outdated plan. Repaired in reminders.ts:74-92.
- **Trigger scenario**: Two plan changes within one native round trip: tap another hour then switch reminders off, double tap the switch, or tap two hours in a row.
- **Impact**: No longer occurs on the new source: Syncs take turns, replaced plans are skipped (also 300 random runs in the confirmation of CR-7).
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/reminder_syncs_overlap.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 56: Time away from the app counts as play time on a mounted campaign or weekly board

- **Finding ID**: MC-21
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: useGame measures play time as Date.now() minus a virtual start set when the session opens; nothing moves that start while the app is in the background or another screen covers the board. Repaired in useGame.ts:149-163,287-300, useScreenActivity.ts.
- **Trigger scenario**: Open a weekly or campaign board, lay some rails, send the app to the background (or replay the tutorial from Help), come back to the same mounted board and solve it.
- **Impact**: No longer occurs on the new source: The clock stands still while the game is covered or in the background.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/clock_runs_while_away.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Entry 57: Time since the last move is forgotten when a game is left

- **Finding ID**: MC-22
- **Status**: FIXED
- **Source**: MC
- **Confirmation**: Current confirmation.
- **Description**: Previous version: useGame stores elapsedMs/startedAtMs only in saveDraft, which runs on grid changes and campaign hints. Leaving the screen saves nothing, so session initialization restarts the clock from the last move, or from zero when there was none. Repaired in useGame.ts:250-284.
- **Trigger scenario**: Open a weekly, daily or campaign board, think without moving, go back or close the app, open it again and solve it.
- **Impact**: No longer occurs on the new source: The time is saved on leaving, and the daily start on opening. Remaining path with an occupied slot: MC-25.
- **Evidence**: [evidence 1](<spec/previous-findings.md>), [evidence 2](<harness/trace-coverage.md>), [evidence 3](<traces/clock_forgets_study_time.ndjson>), [evidence 4](<harness/regression/new-source.log>), [evidence 5](<harness/regression/old-source.log>)

## Validation limits

- Nine searches ended at their time limit without a violation and are not proofs: MC, MC_hunt_baseline, MC_hunt_s2_shared_slot, MC_hunt_s4_queue, MC_hunt_s8_clock, Update_full_rest, Update_focus, Update_discharge, Update_s5_late_read_rest.
- CR-1, CR-2, CR-7 and the CR-D findings lie outside the model; they were confirmed by tests of the app code only.
- Two browser tabs and two devices were read and tested, not modeled.
- No phone, emulator or production leaderboard was used. The app ran in Jest, partly in Chromium, against local stand-ins for storage and notifications, and a stub of the leaderboard server; only MC-26 was also tested on a local PocketBase.
- A re-created Android activity was simulated as an unmount and a mount in one JavaScript runtime.
