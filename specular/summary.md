# Specular Summary

## Result

- Run status: **Complete**

Reproduced bugs: 17; other unresolved findings: 1; other dispositions: 39.

## Findings

- **MC-23 — A message equal to the last settled one is not sent while another is under way, so the leaderboard keeps the other name or totals** — Status: `REPRODUCED`. Impact: The server keeps B and nothing is sent again: other players see the wrong name, do not see the player, or still see a player who left, until another message or a new launch..
- **MC-24 — After failed reads at launch, opening a board replaces the stored game of that board once the save can be read** — Status: `REPRODUCED`. Impact: The started game is gone for good: storage holds an empty or almost empty board, no copy is kept and no message is shown. The previous version kept the stored game with the same steps..
- **MC-25 — Study time is lost on leaving when the mode's draft slot holds another started board, such as last week's challenge** — Status: `REPRODUCED`. Impact: The clock restarts at zero at each opening, and the best time is stored too short for good: 109 s instead of 711 s after two five-minute visits, shown as 01:49 on the Home screen..
- **MC-26 — A first submission carried out late by the server publishes a removed name again, or makes the server refuse the newer name and totals** — Status: `REPRODUCED`. Impact: (b) The name the player gave up is public on every other player's board and nothing removes it, not even reopening the app. (a) The board keeps the older name or totals until the next change of name, totals or day, or until the app is reopened. The player's own screen hides both..
- **MC-27 — A removal answered after the activity was recreated lets the old provider overwrite newer progress** — Status: `REPRODUCED`. Impact: The stored save goes back to the state before the activity was recreated: a won level, a setting or an imported save already reported as saved is gone at the next start, with no message..
- **MC-28 — After the activity was recreated, the failure of a write that was still pending is not shown** — Status: `REPRODUCED`. Impact: The app shows the change as saved (for example today's puzzle won) with no message, while storage holds the older save. The change is lost if the app closes before another change..
- **MC-29 — An older slow write that lands clears the message that a newer change is not saved** — Status: `REPRODUCED`. Impact: The 'last change could not be saved' message disappears from the screen while the last change is not stored. If the second write never answers, or the app is closed before it lands, the change is lost and the player was last told nothing was wrong..
- **MC-30 — A delivery that outlives its component overwrites the newer leaderboard record with an older name** — Status: `REPRODUCED`. Impact: Other players see the older name until the player's next launch, ranked change or day. A player who cleared the name is back on the boards with name and totals, and no later launch sends anything..
- **CR-1 — The last free board solved before the update can be counted and paid a second time** — Status: `REPRODUCED`. Impact: A counts as a second trip and pays 5 more tickets if it is 6x6 or larger; the result card and the shop balance show the extra tickets, and they stay after a restart..
- **CR-2 — A solved game covered while its train runs stays mounted under another game of the same draft slot** — Status: `MASKED`. Impact: Two games of one draft slot are mounted and Back leads to the old solved board. Its moves and undo would replace the newer draft, but useGame does not save a board already won..
- **CR-3 — Importing a save from a won board records that win in the imported save, with a time of 0 and without its draft** — Status: `REPRODUCED`. Impact: The imported save gains a win it never had (campaign level with 3 stars, weekly or archive best time of 0 ms, Inferno level, free board, and their tickets), loses its own draft of that board, does not save the next moves of the restarted game, and wrong totals go to the leaderboard..
- **CR-5 — Tickets won while the save cannot be read count on the day it is read again, not the day they were won** — Status: `REPRODUCED`. Impact: Day D is closed without the tickets, and day D+1 starts with them: the public board of D+1 ranks the player on tickets not won that day..
- **CR-7 — Returning to the app cancels today's reminder when Android has not delivered it yet** — Status: `REPRODUCED`. Impact: No reminder is shown that day. The previous version delivered it in the same sequence..
- **CR-D-49 — An import made inside a game never shows its result message** — Status: `REPRODUCED`. Impact: The dialog comes back scrolled to the top without any result: neither 'Game imported!', nor that it could not be saved, nor that reminders were turned off because the phone refused them. The version before the update showed the message..
- **CR-D-50 — Leaving a campaign level after an import, without drawing, opens its locked zone in the imported save** — Status: `REPRODUCED`. Impact: The zone stays open in the imported save after a restart, and if it is the second open zone the new-horizons achievement adds 50 spendable tickets..
- **CR-D-51 — A name cleared in the previous version stays public after the app is updated** — Status: `REPRODUCED`. Impact: Other players still see the old name and totals on the leaderboard, while the player's own screen hides the row..
- **CR-D-52 — On the web, a game left open in one tab writes its old grid into a save imported in another tab** — Status: `REPRODUCED`. Impact: The old board is stored in the imported save and its solve is credited there for good (level completed, stars from the old time and hint). With two windows side by side, an imported draft of the same board is replaced by the old grid..
- **CR-D-53 — Imports and older copies leave or bring back an old name on the leaderboard** — Status: `REPRODUCED`. Impact: (a) The former record stays listed under its old name, and no copy holds its id any more to empty it. (b) The older name replaces the new one until the new copy is opened again; a player who had left the boards is listed again and stays listed, while the new copy hides that row from them..
- Other dispositions: 39.

## Validation limits

- Nine searches ended at their time limit without a violation and are not proofs: MC, MC_hunt_baseline, MC_hunt_s2_shared_slot, MC_hunt_s4_queue, MC_hunt_s8_clock, Update_full_rest, Update_focus, Update_discharge, Update_s5_late_read_rest.
- CR-1, CR-2, CR-7 and the CR-D findings lie outside the model; they were confirmed by tests of the app code only.
- Two browser tabs and two devices were read and tested, not modeled.
- No phone, emulator or production leaderboard was used. The app ran in Jest, partly in Chromium, against local stand-ins for storage and notifications, and a stub of the leaderboard server; only MC-26 was also tested on a local PocketBase.
- A re-created Android activity was simulated as an unmount and a mount in one JavaScript runtime.


## Run details

| Item | Value |
|---|---|
| Target | traintrack |
| Original source commit | ed7b97c79cb03d7c05ead45881c703051616fd4e |
| Current attempt source commit | ed7b97c79cb03d7c05ead45881c703051616fd4e |

## Detailed reports

- CI verdict: **FAIL** ([finding dispositions](ci-verdict.json))
- [Incremental CI report](ci-report.md)
- [Confirmation report](findings.md)
- [Severity report](severity.md)

## Resource usage

| Step | Estimated cost |
|---|---:|
| Analysis, model and searches | $33.39 |
| Confirmation of the 18 findings | $56.81 |
| Follow-up searches and report | $13.89 |
| **Total** | **$104.09** |

Added up from the usage record of every agent run. The table Specular wrote said $63.33: after the last resume it no longer counted the earlier part of the confirmation.

- Configured maximum parallelism: 1 workflow Agent; up to 4 confirmation tasks
- Configured TLC limits: 8G memory; unbounded (report only) workers
