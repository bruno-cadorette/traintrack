# MC-12 investigation (evidence record)

Source: `cef8782` (upstream `main` e2d8cde plus the localhost leaderboard URL). Paths are relative to the checkout.

## 1. Code audit

- `src/leaderboard/LeaderboardSync.tsx:23-34`: the effect that starts the ticket day depends on `[document, isLoading, setPlayerId, setTicketDay]`. It therefore runs only after a document change, never because the date changed. When `document.ticketDay?.date !== today` it stores `setTicketDay(today, getEarnedTickets(document))` (`:31-32`), and `document` already contains the change that woke it.
- `src/state/ProgressProvider.tsx:505`: `setTicketDay` returns early once the stored date is today, so the start value is fixed for the rest of the day.
- `src/leaderboard/stats.ts:26-32`: `dayTickets = max(0, tickets - startTickets)`. Before the effect runs, the start falls back to the current total, which also gives 0.
- Consumers of the wrong value:
  - `src/screens/LeaderboardScreen.tsx:76`, `:130`, `:222`: the player's own line ("Toi : N") and own row on the "Today" board.
  - `src/leaderboard/LeaderboardSync.tsx:39-52`, then `src/leaderboard/api.ts` `submitScore`: the `dayTickets` field sent to the server, which other players' "Today" boards rank on.

### Call chains that reach it (all ordinary play)

| First change of the day | Chain | Why no earlier change starts the day |
|---|---|---|
| First purchase | ShopScreen, `buyCosmetic` (`ProgressProvider.tsx:402`) | "New look" gives 20 tickets as soon as an item is owned (`achievements.ts:211-218`) |
| Daily drawn in one stroke | `PuzzleBoard.tsx:562` sends the whole drag as one `drawPath` on release, `GameScreen.tsx:547`, `useGame.ts:281-282` | A solving action calls `recordCompletion`, not `saveDraft`. Opening a daily commits nothing unless an older daily draft exists (`prepareDailySession`, `ProgressProvider.tsx:213`) |
| Board left one stroke from the end the evening before | same as above, `completeCampaign` | the draft was saved on the previous day |

### Safeguards checked

- App restart after midnight: hydration changes `document`, so the day starts before any play. This avoids the bug (control test).
- A first change that earns nothing (setting, partial draft): the day starts with the right total. This avoids the bug (control tests).
- Resume from background: `HomeScreen.tsx:67` and `DailyReminderSync.tsx:26` listen to `AppState`; `LeaderboardSync` does not, and neither listener changes the document. No protection.
- After the fact: nothing corrects a wrong start. Later play and a restart on the same day keep the loss (test 2).

## 2. Developer knowledge

- `src/storage/progressStorage.ts:78-82`: "Tickets already earned when the local day began, so the daily leaderboard counts only what was won since."
- `docs/leaderboard-api.md:20`: `dayTickets` = "tickets earned on `day`".
- `src/leaderboard/stats.ts:12`: "Tickets earned since the local day began."
- Commit 2cbbbd9: "Today's tickets are counted from the total at the start of the local day, kept in the save."
- `tests/leaderboard.test.ts:37-44` asserts 0 "until the day has a starting count". It covers the pure function with an old ticket day, not which total becomes the starting count. No test covers `LeaderboardSync`.
- No TODO, FIXME or known-limitation note about it.

All stated intent says these tickets should count.

## 3. Known status

Searched on 2026-12-25 through the GitHub REST API (read-only), `bruno-cadorette/traintrack`:

- Issues and PRs, state=all: no issues; PRs #1 to #6, all merged. None describes this. #1 introduces the leaderboard, and #1 to #6 have no comments.
- Commits touching `src/leaderboard`: 2cbbbd9, 6bd742d, e6e2fc3. None changes the ticket-day logic after its introduction.
- Other branches: `LeaderboardSync.tsx` is either absent or the same blob (340c361).
- `specular findings lookup` for `LeaderboardSync` and `DayTicketsExact`: no historical record.

Result: NEW.

## 4. Counterexample mapping (`spec/output/MC_hunt_s5_tickets_bfs.out`)

| State (line) | Action | Reproduction (test 1) |
|---|---|---|
| 1-5 (61-847) | hydrate, render, reminder effect; ticket day = day 1, start 30 | app launched at 23:58, day recorded with start 200 |
| 6 (1032) | `MCMidnight` | fake clock advanced 5 minutes, to 00:03 |
| 7 (1217) | `MCBuyCosmetic`, earned +20 | first purchase in the shop, earned +20 |
| 8 (1402) | `MCRender` | render |
| 9 (1587) | `MCEffTicketDay`: day 2, start 50 = 30 + 20 | stored `{date: 2026-12-16, startTickets: 220}` = 200 + 20 |
| 10 (1772) | `MCRender`, `DayTicketsExact` violated | Today = 0 in the app and on the server, 20 expected |

## 5. Reproduction

Level 0. `repro/test_bugMC-12_run.sh` runs `repro/test_bugMC-12_first_change_of_day.test.tsx`; output in `repro/test_bugMC-12.log`. Four complete runs on unmodified source, each 6 of 6 passed.

Simulated edges: clock (jest fake timers), AsyncStorage (the package's mock), PocketBase (in-memory `fetch` stub following `docs/leaderboard-api.md`), `Alert.alert` (the test presses the app's own "Acheter" button callback). The save loaded at launch is written by the test through `serializeProgress`: six levels at three stars, a player name, and no ticket day, so the app records the evening's day itself.

Not run on a phone or in a browser.

## 6. Fix check

`proposed-fix.patch`, applied to a scratch copy only; results in `proposed-fix-check.log`. All three bug paths then give the right total (20, 105, 20), so the tests that assert the wrong values fail as intended, and the controls still pass. The project's own suite passed on that copy (42 suites, 283 tests) and `tsc --noEmit` was clean. The patch's import branch has no dedicated test.
