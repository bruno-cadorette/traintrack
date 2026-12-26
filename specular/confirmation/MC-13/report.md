# MC-13: Setting the date back and forth resets today's tickets

- **Source**: MC
- **Novelty**: NEW. I searched all 6 PRs in the repo (open and merged; there are no plain issues), their comments, recent `main` commits and the unmerged branches. Only PR 1 matches, and it introduces the feature.
- **Severity**: Low. The candidate said Medium, but only the daily ranking is wrong. Total tickets are unaffected, and the trigger needs a date change back over midnight.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:31`, `src/state/ProgressProvider.tsx:505`

## Description
The save keeps a single `ticketDay` (a date and the ticket total when that day began). `LeaderboardSync` overwrites it whenever its date differs from the local date, including when the date goes back. The first day's starting count is then lost, so everything earned earlier that day disappears from the "Today" total and from the server record.

## Trigger scenario
1. On Friday at 20:00 in Tokyo, the player solves the daily puzzle and has 105 tickets today.
2. On Saturday at 00:10 in Tokyo, the player opens the app once. The day restarts at 105.
3. The player lands in Los Angeles, where it is Friday 17:00 again, and opens the app. The day restarts at 105 again, so Friday shows 0.

Correcting a wrong clock back over midnight takes the same code path.

## Developer intent
- `ARCHITECTURE.md:206` accepts clock changes only for "une application hors ligne sans classement" (an offline app without a leaderboard). The leaderboard was added later, in 2cbbbd9.
- `docs/leaderboard-api.md` defines `dayTickets` as "tickets earned on `day`", which the result breaks.
- No comment or test covers a date that goes back.

## Reproduction result
**PASS at Level 0.** I drove the unmodified web export (source `cef8782`) in Chrome with real clicks and drags. Only the device clock, the time zone and a local stand-in for the leaderboard server were emulated. The final version ran twice with the same result, in under 30 s each.

Command: `repro/test_bugMC-13_run.sh` (output saved in `repro/test_bugMC-13.log`)

```
### Control: the app stays closed between midnight and landing
  Los Angeles, 21:00, restarted: device 2026-11-06 21:00, saved ticketDay {"date":"2026-11-06","startTickets":0}, server day 2026-11-06 dayTickets 105 tickets 105
  Bob's Today board (2026-11-06 21:05): ["1. Alice, 105","2. Bob (you), 0"]

### Bug, app restarted: it is opened once after midnight
  Tokyo, daily puzzle solved : device 2026-11-06 20:00, saved ticketDay {"date":"2026-11-06","startTickets":0}, server day 2026-11-06 dayTickets 105 tickets 105
  Tokyo, after midnight, app opened: device 2026-11-07 00:10, saved ticketDay {"date":"2026-11-07","startTickets":105}, server day 2026-11-07 dayTickets 0 tickets 105
  Los Angeles, same Friday    : device 2026-11-06 17:00, saved ticketDay {"date":"2026-11-06","startTickets":105}, server day 2026-11-06 dayTickets 0 tickets 105
  Today board: {"mine":0,"rows":["1. Alice (you), 0"]}
  Los Angeles, 21:00, restarted: device 2026-11-06 21:00, saved ticketDay {"date":"2026-11-06","startTickets":105}, server day 2026-11-06 dayTickets 0 tickets 105
  Bob's Today board (2026-11-06 21:05): ["1. Alice, 0","2. Bob (you), 0"]

MC-13 REPRODUCED
```

- **Expected:** 105 for the same Friday, as in the control.
- **Match with the counterexample:** a third run leaves the app open and follows the same order: earn, midnight, a change on day 2, date steps back. It ends with the same wrong 0. The day-2 change is a setting instead of the trace's undo; both are ordinary document changes that trigger the overwrite.

### Checklist
1. **Level 0 or 1 alone?** Yes, Level 0.
2. **Injected state?** Not applicable; nothing was injected into the app's state.
3. **Who sees the wrong outcome?**
   - The player, in `src/screens/LeaderboardScreen.tsx:222` and their own row at `:130`.
   - Other players, through the record sent at `src/leaderboard/LeaderboardSync.tsx:51`. Bob's board shows "Alice, 0".
4. **Permanent?** Yes. It survives a restart, another change and a resend, because the original starting count is no longer stored and nothing restores it.

**Not tested:** a native Android or iOS build. I also did not earn more tickets after landing; from the code, only those later tickets would count.

**Scope note:** I printed part of the hunt config `MC_hunt_s5_clock_back.cfg` and looked up a few definition line numbers in the spec files, which were off limits. The verdict does not rely on them, but `issue.json` lists that config as a dependency.

## Recommendation
Keep the tickets earned per date for the last few days. When the day changes, store `tickets - startTickets` for the old date. When a stored date comes back, set `startTickets` to the current total minus that stored amount. Add a test that moves the date forward and back.

`investigation.md` and `issue.json` are written, and `issue.json` passes validation.

---
