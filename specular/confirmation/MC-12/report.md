# MC-12: Tickets earned by the first change of a new day are missing from today's total

- **Source**: MC (`spec/output/MC_hunt_s5_tickets_bfs.out`, `DayTicketsExact` violated at state 10)
- **Novelty**: NEW. On 2026-12-25 I checked all upstream issues (none), PRs #1–#6 (all merged), the commits touching `src/leaderboard` and the other branches. None reports this.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:23` (effect at lines 23–34), used at `src/leaderboard/stats.ts:26`
- **Severity**: Medium
- **Reproduction test**: `repro/test_bugMC-12_first_change_of_day.test.tsx`, run with `repro/test_bugMC-12_run.sh`. It triggers at Level 0.

## Description
`LeaderboardSync` starts the ticket day in an effect that runs only after the progress document changes, never because the date changed. It takes the day's starting total from the document that already contains that change. If the first change of the day earns tickets, they become part of the starting total and are subtracted from today's count.

`setTicketDay` (`ProgressProvider.tsx:505`) then ignores further calls that day, so the loss stays.

## Trigger scenario
The app stays open or in the background over midnight, and the first change of the new day earns tickets. I reproduced three ordinary ways:
1. **First purchase:** the "New look" achievement pays 20 tickets.
2. **Daily drawn in one stroke:** a drag is sent as one action, and a solving action saves no draft first.
3. **Unfinished board:** a campaign level left one stroke from the end is finished after midnight.

The bug does not appear if the app is restarted after midnight, or if a change that earns nothing comes first.

## Developer intent
The code and docs say these tickets should count:
- **Save format:** `progressStorage.ts:79-80` says "Tickets already earned when the local day began, so the daily leaderboard counts only what was won since."
- **Server docs:** `docs/leaderboard-api.md:20` defines `dayTickets` as "tickets earned on `day`".
- **Tests:** `tests/leaderboard.test.ts:37` expects 0 "until the day has a starting count". It does not cover which total becomes that count, and nothing tests `LeaderboardSync`.

## Reproduction result
**PASS (bug triggered)** in all four complete runs, on unmodified source. The test drives the real `<App />` through its own screens and board gestures. Only the clock, AsyncStorage, the native alert and the score server are simulated. I did not run it on a phone or in a browser.

Command: `repro/test_bugMC-12_run.sh` (excerpt from `repro/test_bugMC-12.log`)
```
[MC-12] purchase after midnight
        total at midnight 200, total now 220 => really earned today: 20
        app "Today" board: 0   server record: day=2026-12-16 tickets=220 dayTickets=0
        stored ticketDay: {"date":"2026-12-16","startTickets":220}
        board rows: ["1. Lou, 10","2. Ann (toi), 0"]
[MC-12] daily (4×4) in one stroke
        total at midnight 200, total now 305 => really earned today: 105
        app "Today" board: 0   server record: day=2026-12-16 tickets=305 dayTickets=0
[MC-12] same day, app restarted
        total at midnight 200, total now 325 => really earned today: 125
        app "Today" board: 20   server record: day=2026-12-16 tickets=325 dayTickets=20
[MC-12] campaign level finished at 00:03
        really earned today: 20   server record: day=2026-12-16 tickets=220 dayTickets=0
[MC-12] control: neutral change first
        app "Today" board: 20   server record: day=2026-12-16 tickets=220 dayTickets=20
[MC-12] control: daily in two strokes
        app "Today" board: 105   server record: day=2026-12-16 tickets=305 dayTickets=105
Tests:       6 passed, 6 total
```
- **Bug lines:** each `dayTickets=0` next to "really earned today: 20" or "105". The correct values are 20 and 105, which the controls give for the same play.
- **Match with the counterexample:** test 1 follows the same steps: midnight, purchase, then the ticket-day effect. The model stores start 50 = 30 + 20; the app stores 220 = 200 + 20.

### Checklist
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** None after launch. The test writes an ordinary earlier save (six levels won, a player name), and the app records the evening's ticket day itself.
3. **Who observes the wrong outcome?**
   - The player, on the "Today" board (`LeaderboardScreen.tsx:76`, `:130`, `:222`).
   - Other players, through the `dayTickets` value sent from `LeaderboardSync.tsx:52`. In test 1, a player who earned 10 ranks above the one who earned 20.
4. **Is it permanent?** Yes, for that day's total. More play and an app restart on the same day did not restore the lost 105 tickets. The all-time total and the shop balance are not affected.

## Recommendation
Start the day inside `ProgressProvider.commit`: when the stored ticket day is not today, use the earned total from **before** the change. For an imported save, use the imported total.

I tried this in a scratch copy (`confirmation/MC-12/proposed-fix.patch`):
- All three paths then counted correctly (20, 105 and 20), and the controls still passed.
- The project's own 283 tests and the type check passed.
- The import case has no test of its own yet.

`investigation.md` and `issue.json` are in the finding directory, and `specular findings validate` accepts `issue.json`.

---
