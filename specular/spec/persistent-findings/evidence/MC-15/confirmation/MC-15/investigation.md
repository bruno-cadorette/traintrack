# MC-15 investigation (evidence only)

Checkout `cef8782`. Line numbers refer to it.

## Code audit
- `src/screens/DailyArchiveScreen.tsx:182`: `today` is computed during render only. The file has no timer and no AppState listener.
- `:186` builds the calendar from that `today`; `:195` compares the tapped day with the same captured value. A match opens `Game` with `mode: 'daily'` (`:200`), otherwise `mode: 'archive'` (`:204`).
- `src/game/useGame.ts:197-198`: a solved daily game calls `completeDaily(date, ...)`; `:199-200`: an archive game calls `completeArchive`.
- `src/state/ProgressProvider.tsx:239-258`: `completeDaily` writes `completedDaily[date]` and `dailyBestTimes[date]` without comparing `date` with the current day.
- Readers: `src/game/dailyProgress.ts:83-88` (streak), `src/game/wallet.ts:40-47` (25 tickets per daily, 10 per archive), `src/game/archive.ts:47` ("solved on the day").

## Reachability
Home > Archives > leave the screen open over midnight, or put the device to sleep and come back the next day > tap the day still marked as today > solve. Normal use only.

## Safeguards looked for
- `HomeScreen.tsx:39-79` has a midnight timer and an AppState listener, but only for its own state; it does not redraw the archive above it.
- `DailyReminderSync.tsx:26-28` listens to AppState, but only sets its own state.
- `LeaderboardSync.tsx:23-34` commits a new ticket day only when the document changes, so nothing is committed at midnight.
- Any redraw of the archive refreshes `today`: a theme switch (phone's automatic dark mode), a window width change, or the month arrows. These are incidental. A process killed in the background also restarts on Home.

## Developer knowledge
- `0f31d61` (2026-09-26), which added the archive: "Archives des puzzles du jour en calendrier, sauvegardees a part et sans effet sur la serie."
- On-screen note `archiveStreakNote` (`src/app/locale.ts:716`): "Puzzles replayed here do not count toward your daily streak." Legend: "Solved on the day" / "Solved later" (`:719-720`).
- `useGame.ts:13`: "Archive games replay a past daily puzzle without touching the streak."
- `ARCHITECTURE.md:204`: the date is re-evaluated on return to the menu, on return to the foreground, and at midnight if the menu stays open. `:205`: a game *started before* midnight keeps its date. Neither covers a game opened after midnight; the document predates the archive screen.
- `tests/ProgressScreens.test.tsx` covers today and past days, never a date change while the screen is open.

## Known status
Read-only search on 2026-12-26: the repository has no issues and 6 PRs, all merged. Titles, bodies and comments do not mention it. The two commits on this file (`0f31d61`, `a0b76bd`) and the unmerged branches do not change this behaviour. Commit `91acbf7` ("Add the Specular TLA+ model and its findings", 2026-12-26) appears to be this pipeline's own export, judging by its file names; its contents were not read, so it is not counted as a prior report.
