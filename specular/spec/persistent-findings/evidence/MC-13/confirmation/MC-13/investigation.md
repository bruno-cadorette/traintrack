# MC-13 investigation (evidence only)

## Code audit
- `src/leaderboard/LeaderboardSync.tsx:30-33`: on every document change, and on the first render after loading, compares `ticketDay.date` with the local date. Any difference, earlier or later, calls `setTicketDay(today, getEarnedTickets(document))`.
- `src/state/ProgressProvider.tsx:505-514`: `setTicketDay` returns early only for the same date; otherwise it overwrites the single `ticketDay`. The old date's start count is not kept anywhere.
- `src/leaderboard/stats.ts:25-32`: `dayTickets = tickets - startTickets` when the dates match, otherwise 0.
- Readers of the value: `src/screens/LeaderboardScreen.tsx:76,130,222` (own total and own row) and `LeaderboardSync.tsx:41-59` -> `submitScore` (`src/leaderboard/api.ts`), which replaces the player's server record.
- Reachability: `LeaderboardSync` is always mounted (`App.tsx`). Opening the app once on the other date is enough.
- Safeguards looked for: none. `parseTicketDay` (`src/storage/progressStorage.ts:329`) only checks the format; the server record is replaced, never merged.

## Trigger scenario
Friday 20:00 in Tokyo: solve the daily puzzle. Saturday 00:10 in Tokyo: open the app. Land in Los Angeles, Friday 17:00: open the app.

## Developer knowledge
- `ARCHITECTURE.md:206` (2026-09-21): changing the phone's clock may change the available challenge; "accepte pour une application hors ligne sans classement". The leaderboard came later (2cbbbd9, 2026-11-06), so this does not cover it.
- `docs/leaderboard-api.md`: `dayTickets` = "tickets earned on `day`". `stats.ts:12`: "Tickets earned since the local day began."
- 2cbbbd9: "Today's tickets are counted from the total at the start of the local day, kept in the save." Nothing about a date that goes back.
- `tests/leaderboard.test.ts:36` asserts 0 for a day without a start count yet; no test moves the date back.

## Known status
REST search of bruno-cadorette/traintrack (all states): 6 pull requests, no plain issues. Titles, bodies and comments searched for ticket, leaderboard, clock, time zone and midnight terms: only PR 1, which introduces the feature. Recent commits on main and the unmerged branches: no fix or report. Novelty: NEW.
