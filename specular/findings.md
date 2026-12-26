# Findings

| ID | Finding | Status |
|---|---|---|
| MC-1 | [A game screen left in the stack overwrites the newer draft of its mode](confirmation/MC-1/report.md) | reproduced |
| MC-2 | [Replaying an older daily erases today's draft](confirmation/MC-2/report.md) | reproduced |
| MC-3 | [Completing an older daily erases today's draft](confirmation/MC-3/report.md) | reproduced |
| MC-4 | [An import does not end the running game, which writes old state into the imported save](confirmation/MC-4/report.md) | reproduced |
| MC-5 | [Undo and Redo on a won board bring its draft back](confirmation/MC-5/report.md) | reproduced |
| MC-6 | [A free board is counted and paid again when boards alternate](confirmation/MC-6/report.md) | reproduced |
| MC-7 | [A provider remount loses a waiting change and then erases it from storage](confirmation/MC-7/report.md) | reproduced |
| MC-8 | [A write that never settles blocks every later save without a message](confirmation/MC-8/report.md) | env limited |
| MC-9 | [One failed read at launch means nothing is saved for the whole session](confirmation/MC-9/report.md) | reproduced |
| MC-10 | [A confirmed import cannot be stored after an unreadable load](confirmation/MC-10/report.md) | reproduced |
| MC-11 | [A change made while the save is loading is lost](confirmation/MC-11/report.md) | reproduced |
| MC-12 | [Tickets earned by the first change of a new day are missing from today's total](confirmation/MC-12/report.md) | reproduced |
| MC-13 | [Setting the date back and forth resets today's tickets](confirmation/MC-13/report.md) | reproduced |
| MC-14 | [After midnight in the foreground, reminders are planned for the wrong day](confirmation/MC-14/report.md) | reproduced |
| MC-15 | [An archive screen drawn yesterday credits a past day to the streak](confirmation/MC-15/report.md) | reproduced |
| MC-16 | [An older score submission can win while the client believes the newest was sent](confirmation/MC-16/report.md) | reproduced |
| MC-17 | [A failed score submission is not sent again until something changes](confirmation/MC-17/report.md) | reproduced |
| MC-18 | [Two overlapping first submissions leave the older values on the server](confirmation/MC-18/report.md) | reproduced |
| MC-19 | [Clearing the name leaves the old public record on the leaderboard](confirmation/MC-19/report.md) | reproduced |
| MC-20 | [Overlapping reminder syncs leave outdated or duplicate notifications](confirmation/MC-20/report.md) | reproduced |
| MC-21 | Time away from the app counts as play time | not tested yet |
| MC-22 | [Time since the last move is forgotten when a game is left](confirmation/MC-22/report.md) | reproduced |
| CR-D-3 | [Confirming Reset after a daily is solved saves a new draft for the completed day](confirmation/CR-D-3/report.md) | reproduced |
| CR-D-8 | [The settings dialog writes the pre-import name over the imported one](confirmation/CR-D-8/report.md) | reproduced |
| CR-D-9 | An older copy of a transferred save overwrites the newer leaderboard record | not tested yet |
| CR-D-10 | Importing a save with reminders on schedules nothing without permission | not tested yet |
| CR-D-11 | An import drops unreadable entries and still reports success | not tested yet |
| CR-D-17 | The recovery warning disappears at start-up and the original save is overwritten | not tested yet |
| CR-D-18 | Invalid values in newer save fields are reset without a warning | not tested yet |
| CR-D-19 | A failed save is not shown on the shop and several other screens | not tested yet |
| CR-D-20 | On the web, a second tab overwrites the progress of the first | not tested yet |
| CR-D-25 | Setting the clock back during a game records a best time of zero | not tested yet |
| CR-D-30 | A failed load creates an extra public leaderboard record | not tested yet |
| CR-D-31 | A player outside the first 50 is always shown as number 51 | not tested yet |
| CR-D-32 | A stalled response body leaves the leaderboard loading without end | not tested yet |
| CR-D-34 | The streak reminder promises a streak that is already lost | not tested yet |
| CR-D-35 | Reminders ring at the wrong local hour after a time zone change | not tested yet |
| CR-D-38 | A solved daily pays again when replayed from the archive | not tested yet |
| CR-D-39 | Replaying a beaten weekly or hell board announces tickets that are not paid | not tested yet |
| CR-D-40 | Replaying a level after a hint gives different stars depending on how it is reopened | not tested yet |
| CR-D-41 | On Android, a typed leaderboard name is lost when the dialog is closed | not tested yet |
