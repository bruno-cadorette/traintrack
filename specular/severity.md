# Severity Classification

## Summary

- Total entries: 57
- Critical: 0
- High: 2
- Medium: 10
- Low: 6
- Unassessed unresolved findings: 0

## Per-entry classification

| Entry | Finding | Status | Severity | Reasoning |
|---|---|---|---|---|
| 1 | MC-23 | REPRODUCED | High | The server keeps B and nothing is sent again: other players see the wrong name, do not see the player, or still see a player who left, until another message or a new launch. |
| 2 | MC-24 | REPRODUCED | High | The started game is gone for good: storage holds an empty or almost empty board, no copy is kept and no message is shown. The previous version kept the stored game with the same steps. |
| 3 | MC-25 | REPRODUCED | Medium | The clock restarts at zero at each opening, and the best time is stored too short for good: 109 s instead of 711 s after two five-minute visits, shown as 01:49 on the Home screen. |
| 4 | MC-26 | REPRODUCED | Medium | (b) The name the player gave up is public on every other player's board and nothing removes it, not even reopening the app. (a) The board keeps the older name or totals until the next change of name, totals or day, or until the app is reopened. The player's own screen hides both. |
| 5 | MC-27 | REPRODUCED | Medium | The stored save goes back to the state before the activity was recreated: a won level, a setting or an imported save already reported as saved is gone at the next start, with no message. |
| 6 | MC-28 | REPRODUCED | Medium | The app shows the change as saved (for example today's puzzle won) with no message, while storage holds the older save. The change is lost if the app closes before another change. |
| 7 | MC-29 | REPRODUCED | Medium | The 'last change could not be saved' message disappears from the screen while the last change is not stored. If the second write never answers, or the app is closed before it lands, the change is lost and the player was last told nothing was wrong. |
| 8 | MC-30 | REPRODUCED | Medium | Other players see the older name until the player's next launch, ranked change or day. A player who cleared the name is back on the boards with name and totals, and no later launch sends anything. |
| 9 | CR-1 | REPRODUCED | Low | A counts as a second trip and pays 5 more tickets if it is 6x6 or larger; the result card and the shop balance show the extra tickets, and they stay after a restart. |
| 10 | CR-2 | MASKED | Low | Two games of one draft slot are mounted and Back leads to the old solved board. Its moves and undo would replace the newer draft, but useGame does not save a board already won. |
| 11 | CR-3 | REPRODUCED | Medium | The imported save gains a win it never had (campaign level with 3 stars, weekly or archive best time of 0 ms, Inferno level, free board, and their tickets), loses its own draft of that board, does not save the next moves of the restarted game, and wrong totals go to the leaderboard. |
| 12 | CR-5 | REPRODUCED | Low | Day D is closed without the tickets, and day D+1 starts with them: the public board of D+1 ranks the player on tickets not won that day. |
| 13 | CR-7 | REPRODUCED | Low | No reminder is shown that day. The previous version delivered it in the same sequence. |
| 14 | CR-D-49 | REPRODUCED | Low | The dialog comes back scrolled to the top without any result: neither 'Game imported!', nor that it could not be saved, nor that reminders were turned off because the phone refused them. The version before the update showed the message. |
| 15 | CR-D-50 | REPRODUCED | Low | The zone stays open in the imported save after a restart, and if it is the second open zone the new-horizons achievement adds 50 spendable tickets. |
| 16 | CR-D-51 | REPRODUCED | Medium | Other players still see the old name and totals on the leaderboard, while the player's own screen hides the row. |
| 17 | CR-D-52 | REPRODUCED | Medium | The old board is stored in the imported save and its solve is credited there for good (level completed, stars from the old time and hint). With two windows side by side, an imported draft of the same board is replaced by the old grid. |
| 18 | CR-D-53 | REPRODUCED | Medium | (a) The former record stays listed under its old name, and no copy holds its id any more to empty it. (b) The older name replaces the new one until the new copy is opened again; a player who had left the boards is listed again and stays listed, while the new copy hides that row from them. |
| 19 | CR-D-3 | FIXED | — | No longer occurs on the new source: A closed game ignores the late confirmation. |
| 20 | CR-D-8 | FIXED | — | No longer occurs on the new source: The field follows the imported name; an untouched field saves nothing. |
| 21 | CR-D-9 | FIXED | — | No longer occurs on the new source: The higher totals are kept. The name of the older copy and the former record of the device: CR-D-53. |
| 22 | CR-D-10 | FIXED | — | No longer occurs on the new source: The permission is asked before the import; refused means off. |
| 23 | CR-D-11 | FIXED | — | No longer occurs on the new source: The question says that part of the save will be lost. |
| 24 | CR-D-19 | FIXED | — | No longer occurs on the new source: The shop shows the message. |
| 25 | CR-D-20 | FIXED | — | No longer occurs on the new source: Each change is applied to what the other tab saved. A game left open across an import: CR-D-52. |
| 26 | CR-D-25 | FIXED | — | No longer occurs on the new source: Play time is measured on a clock that only moves forward; an old 0 is no record. |
| 27 | CR-D-30 | FIXED | — | No longer occurs on the new source: Nothing is sent without a save. |
| 28 | CR-D-31 | FIXED | — | No longer occurs on the new source: The rank comes from the server. |
| 29 | CR-D-32 | FIXED | — | No longer occurs on the new source: The limit covers the body. |
| 30 | CR-D-34 | FIXED | — | No longer occurs on the new source: The streak text stands only on the last day that can save it. |
| 31 | CR-D-35 | FIXED | — | No longer occurs on the new source: Every return plans again. New side effect on Android 12 and later: CR-7. |
| 32 | CR-D-38 | FIXED | — | No longer occurs on the new source: Paid once; lower totals of some players are intended (project owner). |
| 33 | CR-D-39 | FIXED | — | No longer occurs on the new source: The flags are read again for each replay. |
| 34 | CR-D-40 | FIXED | — | No longer occurs on the new source: A won game ends with its hint (intended, project owner). |
| 35 | CR-D-41 | FIXED | — | No longer occurs on the new source: Closing saves the typed name. |
| 36 | MC-1 | FIXED | — | No longer occurs on the new source: Going back to a menu closes the game, so no older game under way is left in the slot. A game already won can stay under the next one, but it saves nothing: CR-2 (MASKED; 11,901 navigation states searched in its confirmation, none with a second game under way). |
| 37 | MC-2 | FIXED | — | No longer occurs on the new source: A day that is over is replayed from the archive slot. |
| 38 | MC-3 | FIXED | — | No longer occurs on the new source: Only the draft of the completed board is removed. |
| 39 | MC-4 | FIXED | — | No longer occurs on the new source: The open game is loaded again from the imported save. The board of MC-4, a game under way, no longer writes into it. New side effects: CR-3 (import from a board already won), CR-D-49, CR-D-50, CR-D-52. |
| 40 | MC-5 | FIXED | — | No longer occurs on the new source: A won session saves nothing more. |
| 41 | MC-6 | FIXED | — | No longer occurs on the new source: Solved boards are remembered. Not remembered: the last board solved in the previous version, CR-1. |
| 42 | MC-7 | FIXED | — | No longer occurs on the new source: The new provider starts from the newest queued save. Double fault: MC-28. |
| 43 | MC-8 | FIXED | — | No longer occurs on the new source: After 10 s the player is told that the change is not saved. Later saves still wait behind the hanging write; the missing message was the finding. |
| 44 | MC-9 | FIXED | — | No longer occurs on the new source: The save is read again and the session's changes are stored with it. New side effects: MC-24, CR-5. |
| 45 | MC-10 | FIXED | — | No longer occurs on the new source: The confirmed import is stored; the unreadable text is copied first. |
| 46 | MC-11 | FIXED | — | No longer occurs on the new source: The change is applied to the loaded save. |
| 47 | MC-12 | FIXED | — | No longer occurs on the new source: The day starts before the change. Other mechanism, after a failed read: CR-5. |
| 48 | MC-13 | FIXED | — | No longer occurs on the new source: The day's count goes on from where it was. |
| 49 | MC-14 | FIXED | — | No longer occurs on the new source: One date for the flag and the plan. |
| 50 | MC-15 | FIXED | — | No longer occurs on the new source: The date is asked again at the tap: yesterday opens as an archive game. |
| 51 | MC-16 | FIXED | — | No longer occurs on the new source: One delivery at a time; a late update is refused by its revision and sent again. Other paths to an older record: MC-23, MC-26. |
| 52 | MC-17 | FIXED | — | No longer occurs on the new source: Retry by timer and on return to the app. |
| 53 | MC-18 | FIXED | — | No longer occurs on the new source: First submissions no longer overlap. Remaining path after a timeout: MC-26. |
| 54 | MC-19 | FIXED | — | No longer occurs on the new source: The record is emptied and hidden. Remaining paths: MC-23, MC-26, CR-D-51. |
| 55 | MC-20 | FIXED | — | No longer occurs on the new source: Syncs take turns, replaced plans are skipped (also 300 random runs in the confirmation of CR-7). |
| 56 | MC-21 | FIXED | — | No longer occurs on the new source: The clock stands still while the game is covered or in the background. |
| 57 | MC-22 | FIXED | — | No longer occurs on the new source: The time is saved on leaving, and the daily start on opening. Remaining path with an occupied slot: MC-25. |
