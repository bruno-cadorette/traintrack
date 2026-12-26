# CR-D-38 investigation (evidence only)

## Code audit
- `src/game/wallet.ts:40-47` `getEarnedTickets`: dailies = days in `completedDaily` with a `dailyBestTimes` entry (x25);
  archives = every key of `archiveBestTimes` (x10). The two sets are never compared.
- `src/screens/DailyArchiveScreen.tsx:193-205` `openDay`: today's completed daily opens the summary; every past day,
  including one with status `solved`, opens `Game` in `archive` mode. `DayCell` (:125-175) is pressable for `solved`.
- Same board both times: `getDailyPuzzleId(date)` is the puzzle id in both modes.
- Call chain: DailyArchive -> Game(archive) -> `useGame.recordCompletion` (useGame.ts:182-208) -> `completeArchive`
  (ProgressProvider.tsx:271-285) writes `archiveBestTimes[date]` without looking at `completedDaily`.
- Consumers of the total: shop balance (ShopScreen.tsx:219), purchase guard (`buyCosmetic`, ProgressProvider.tsx),
  leaderboard `tickets` and `dayTickets` (leaderboard/stats.ts:25-33).
- `archiveBestTimes` size also drives the "Historian" achievement (+50, achievements.ts:201-209) and the
  "Archive puzzles solved" statistic (stats.ts:80).
- Safeguards looked for: none in completeArchive, the wallet, the parser or the screen. Once per day only: a second
  archive replay of the same day keeps the same key.
- Reachability: normal play, no timing or fault needed.

## Developer evidence
For "a board pays once":
- wallet.ts:28-32: "counted from the progress itself rather than stored, so replaying a level never pays twice".
  Written in 6009f5a, the commit that introduced TICKETS_PER_ARCHIVE; stars, dailies and archives were then the only sources.
- locale.ts:706 Inferno: "Level already beaten: tickets are only paid once."
- locale.ts:700 free play: "Trip already completed: it only counts once."
- locale.ts:682 weekly: "Challenge already beaten this week: only your best time is kept."
- GameScreen.tsx (above weeklyAlreadyBeaten): "a replay only keeps the better time".
- archive.ts:47-52: a day solved as a daily stays `solved`, never `solvedLater`, whatever `archiveBestTimes` says.
For "intended":
- The shop lists "25 per daily puzzle" and "10 per archive puzzle" as separate lines, without an exclusion.
- useGame.ts:13 / progressStorage.ts:48: archive replays are "kept apart so they never touch the streak" (streak only).
- The archive subtitle is "Replay past puzzles", and solved days are deliberately tappable.
- tests/shop.test.tsx:58-72 pays both rates, but for two different dates. No test covers the same date in both maps.
No comment, doc, commit or test says that replaying a solved daily should pay.

## Known status
- GitHub bruno-cadorette/traintrack, read-only REST query, state=all: 6 PRs, all closed, no issues. Titles, bodies and
  comments searched for ticket/billet/archive/twice/replay: no report of this. Upstream head e2d8cde is the parent of
  the revision under test, so there is no later fix.
- Local history searched: no fix or report. Not known; no pre-filter drop.

## Reproduction (Phase 2)
- Level 0 only: `repro/test_bugCR-D-38_run.sh` drives the unmodified <App /> through its buttons; log in
  `repro/test_bugCR-D-38.log`.
- One solved daily replayed from the archive: shop 45 -> 55, submitted leaderboard total 45 -> 55, dayTickets 0 -> 10.
- Five replayed: shop 185 -> 285 (5 x 10, plus the 50-ticket Historian achievement).
- Controls: a missed day pays 10 once, and 0 when replayed; opening the next day without a replay pays 0.
- The balance is read after a relaunch, so the gain is stored and permanent. Nothing later corrects it.
- Harness only: the runner recipe (node_modules path, safe-area mock) was taken from the repro/ script of CR-D-10.
