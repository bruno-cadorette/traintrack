# Specular Summary

## Result

- Run status: **Complete**

Of 41 entries, 38 are `REPRODUCED`, 1 is `ENV_LIMITED`, none are `MASKED`, and 2 have other dispositions. The main practical conclusion is that ordinary play can silently lose or alter saved progress, especially around older screens left open, midnight, imports and storage failures, and that the public leaderboard, play times, tickets and reminders can stop matching what the player actually did.

## Findings

- **MC-1 — A game screen left in the stack overwrites the newer draft of its mode** — Status: `REPRODUCED`. Impact: The player permanently loses a newer unfinished board, while completions, stars and tickets are untouched. Evidence: Exercised through the app's own controls, and confirmed in Chrome on the web build.
- **MC-2 — Replaying an older daily erases today's draft** — Status: `REPRODUCED`. Impact: Today's unfinished board and its start time are permanently lost. Evidence: Exercised through the app's own buttons and the Android back key, with a simulated clock.
- **MC-3 — Completing an older daily erases today's draft** — Status: `REPRODUCED`. Impact: Today's half-finished daily is permanently deleted and reopens empty. Evidence: Exercised through taps, board strokes and the back button, with a controlled clock.
- **MC-4 — An import does not end the running game, which writes old state into the imported save** — Status: `REPRODUCED`. Impact: The imported save can lose its draft, open a locked zone or record the wrong stars. Evidence: Exercised through the app's own controls with a pasted save code; native modules were mocked.
- **MC-5 — Undo and Redo on a won board bring its draft back** — Status: `REPRODUCED`. Impact: A finished board reopens almost solved, which can distort a daily replay time or pay a free board twice. Evidence: Exercised through the app's own buttons and board strokes in all six modes.
- **MC-6 — A free board is counted and paid again when boards alternate** — Status: `REPRODUCED`. Impact: The player's free play count, ticket balance and leaderboard total are permanently inflated. Evidence: Exercised with button presses in the app and in the web build in Chrome, with a stubbed leaderboard.
- **MC-7 — A provider remount loses a waiting change and then erases it from storage** — Status: `REPRODUCED`. Impact: A win, its best time and its tickets disappear from the save without a message. Evidence: Required controlled storage delay and remount timing; the Android activity recreation behind it was read from library sources, not run on a device.
- **MC-8 — A write that never settles blocks every later save without a message** — Status: `ENV_LIMITED`. Impact: Everything played after the unanswered write is lost when the app closes, and the player is never told. Evidence: Could not be exercised on a real Android device because no Android SDK or virtualization was available; the effect was shown only by injecting an unanswered write.
- **MC-9 — One failed read at launch means nothing is saved for the whole session** — Status: `REPRODUCED`. Impact: Every win of that session is gone at the next launch, although the earlier save survives. Evidence: Exercised through the app's own buttons with one real database-locked error, then a relaunch in a new process.
- **MC-10 — A confirmed import cannot be stored after an unreadable load** — Status: `REPRODUCED`. Impact: The imported save and everything played afterwards are lost at the next launch, although the player is warned that the import was not stored. Evidence: Required a controlled precondition, either one rejected read or a damaged stored save, and was then exercised through the web build's own screens.
- **MC-11 — A change made while the save is loading is lost** — Status: `REPRODUCED`. Impact: A changed setting or player name reverts without a message and is never stored. Evidence: Required a delayed storage read after a simulated Android activity recreation.
- **MC-12 — Tickets earned by the first change of a new day are missing from today's total** — Status: `REPRODUCED`. Impact: The player's score on the Today board is too small for that day, while the all-time total stays correct. Evidence: Exercised through the app's own screens and board gestures, with a simulated clock and score server.
- **MC-13 — Setting the date back and forth resets today's tickets** — Status: `REPRODUCED`. Impact: Tickets already earned that day vanish from the Today board for every player, while total tickets are unaffected. Evidence: Exercised in Chrome on the web build, with an emulated clock and time zone.
- **MC-14 — After midnight in the foreground, reminders are planned for the wrong day** — Status: `REPRODUCED`. Impact: A reminder rings for a puzzle already solved, or an unsolved day gets none and the streak can be lost. Evidence: Exercised through the app's own controls with a simulated clock and notification scheduler; reopening the app before the reminder hour repairs the queue.
- **MC-15 — An archive screen drawn yesterday credits a past day to the streak** — Status: `REPRODUCED`. Impact: The player permanently receives a streak and extra tickets for a day that was missed. Evidence: Exercised in the whole app and in Chrome on the web build, with a controlled clock.
- **MC-16 — An older score submission can win while the client believes the newest was sent** — Status: `REPRODUCED`. Impact: Other players see an outdated name or totals until the player's next ranked change or launch. Evidence: Required controlled network interruptions, using the web build and a local leaderboard server.
- **MC-17 — A failed score submission is not sent again until something changes** — Status: `REPRODUCED`. Impact: Other players keep seeing the old record, and that day's score may never reach the Today board. Evidence: Exercised in Chrome with two players and a few seconds offline, against a local stand-in server.
- **MC-18 — Two overlapping first submissions leave the older values on the server** — Status: `REPRODUCED`. Impact: A new player's public record keeps an outdated name or total until another change or a relaunch. Evidence: Required added network delay, using the web build and a local leaderboard server.
- **MC-19 — Clearing the name leaves the old public record on the leaderboard** — Status: `REPRODUCED`. Impact: The player's old name and totals stay public after the player opts out, and the app has no way to remove them. Evidence: Exercised through the app's own settings against an in-memory leaderboard stub.
- **MC-20 — Overlapping reminder syncs leave outdated or duplicate notifications** — Status: `REPRODUCED`. Impact: The phone can keep showing reminders after they were switched off, or show two a day. Evidence: Exercised by tapping the real settings buttons with a stubbed notification module; a later sync clears the queue.
- **MC-21 — Time away from the app counts as play time** — Status: `REPRODUCED`. Impact: Weekly times can be hours too long, and a quickly solved campaign board can lose a star. Evidence: Exercised in Chrome on the web build with a real clock; the eight-hour absence was simulated.
- **MC-22 — Time since the last move is forgotten when a game is left** — Status: `REPRODUCED`. Impact: Best times are recorded far too short and can wrongly grant a star or an achievement with tickets. Evidence: Exercised in Chrome on the web build using only normal input and real elapsed time.
- **CR-D-3 — Confirming Reset after a daily is solved saves a new draft for the completed day** — Status: `REPRODUCED`. Impact: The next replay of that daily starts with time already on its clock, so a faster result may not be recorded. Evidence: Exercised in Chromium on the web build using only normal input.
- **CR-D-8 — The settings dialog writes the pre-import name over the imported one** — Status: `REPRODUCED`. Impact: The imported player is renamed on the public leaderboard, or drops off it if the old name was empty. Evidence: Exercised through the web build's own interface with a leaderboard stub.
- **CR-D-9 — An older copy of a transferred save overwrites the newer leaderboard record** — Status: `REPRODUCED`. Impact: The player's public totals and rank fall back to outdated values each time the older copy is opened. Evidence: Exercised in Chromium with separate browser profiles and a local leaderboard server.
- **CR-D-10 — Importing a save with reminders on schedules nothing without permission** — Status: `REPRODUCED`. Impact: Settings show the daily reminder as on, but the player never receives one and is not told. Evidence: Exercised through the app's own buttons on Android and iOS test presets with simulated notifications; switching the reminder off and on repairs it.
- **CR-D-11 — An import drops unreadable entries and still reports success** — Status: `REPRODUCED`. Impact: The importing device can lose completed boards and tickets while the player is told that the import succeeded. Evidence: Exercised through the settings screen after changing one character of an exported code.
- **CR-D-19 — A failed save is not shown on the shop and several other screens** — Status: `REPRODUCED`. Impact: A purchase looks successful but is gone at the next start, with the tickets returned. Evidence: Exercised in Chrome on the web build with browser storage actually full; a later successful save stores the purchase.
- **CR-D-20 — On the web, a second tab overwrites the progress of the first** — Status: `REPRODUCED`. Impact: Completed boards, stars and tickets won in one tab are permanently erased without a warning. Evidence: Exercised in Chromium on the web build with two real tabs sharing the same storage.
- **CR-D-25 — Setting the clock back during a game records a best time of zero** — Status: `REPRODUCED`. Impact: The player keeps a best time that can never be beaten, and a daily can also grant an unearned achievement and its tickets. Evidence: Exercised through the app's own buttons with a simulated device clock.
- **CR-D-30 — A failed load creates an extra public leaderboard record** — Status: `REPRODUCED`. Impact: The public board lists the same player several times, and the app cannot remove the extra rows. Evidence: Exercised in Chrome with browser storage blocked, against a local leaderboard stub.
- **CR-D-31 — A player outside the first 50 is always shown as number 51** — Status: `REPRODUCED`. Impact: Players ranked 52nd or worse see a wrong rank until they really reach 51st. Evidence: Exercised in Chrome on the web build with up to 200 other players on a local server.
- **CR-D-32 — A stalled response body leaves the leaderboard loading without end** — Status: `REPRODUCED`. Impact: The leaderboard keeps loading with no error and no Retry button. Evidence: Exercised in Chrome with a relay that withheld the rest of the response; changing tabs loads the board.
- **CR-D-34 — The streak reminder promises a streak that is already lost** — Status: `REPRODUCED`. Impact: The phone tells the player that a streak can still be saved when it has already been reset. Evidence: Exercised through the app with a simulated phone for notifications; opening the app before the reminder hour replaces the wrong text.
- **CR-D-35 — Reminders ring at the wrong local hour after a time zone change** — Status: `REPRODUCED`. Impact: A travelling player gets reminders at the wrong hour, sometimes after the day has already ended. Evidence: Exercised through the app's own settings with a simulated clock, time zone and alarm queue.
- **CR-D-38 — A solved daily pays again when replayed from the archive** — Status: `REPRODUCED`. Impact: The ticket balance and leaderboard total are permanently inflated by paying for the same puzzle twice. Evidence: Exercised through the app's own buttons with a simulated date.
- **CR-D-39 — Replaying a beaten weekly or hell board announces tickets that are not paid** — Status: `REPRODUCED`. Impact: The player is told that tickets were earned when the balance has not changed. Evidence: Exercised in the whole app from empty storage using only normal player actions.
- **CR-D-40 — Replaying a level after a hint gives different stars depending on how it is reopened** — Status: `REPRODUCED`. Impact: A win without hints can be stored with one star too few, along with fewer tickets and leaderboard stars. Evidence: Exercised through the app's own buttons, board touches and dialogs from empty storage.
- **CR-D-41 — On Android, a typed leaderboard name is lost when the dialog is closed** — Status: `REPRODUCED`. Impact: The player's name is not stored, so the player does not appear on the leaderboard and must type it again. Evidence: Exercised in Chrome with the Escape key; the Android case ran the app's production bundle on a modelled native host.
- Other dispositions: 2.

## Validation limits

- No finding was confirmed on a physical phone: Android and iOS behavior relied on test presets, mocked or modelled native modules, or library sources.
- MC-8 could not be tested on a real Android device, its unanswered write was injected, and nothing in the app was found to cause one.
- MC-7, MC-11, MC-16 and MC-18 needed controlled storage or network timing. How often MC-7, MC-9 and MC-20 occur on real phones was not measured.
- MC-10 needed a rejected read or a damaged stored save, and nothing in the app was found to produce a damaged save.
- Findings about midnight, clock changes, time zones and reminders used simulated or controlled clocks, and the reminder findings also used simulated notification scheduling.
- Leaderboard findings used local servers or stubs. The production server was not contacted, so its exact configuration is unconfirmed.
- For MC-16, MC-17, MC-18 and CR-D-9, the player's own screen shows local values, which hides the outdated public record without correcting it.
- CR-D-20 needs two tabs of the web build on the same origin, which is outside the one-instance assumption.
- For CR-D-32, the real wait was 45 seconds and the 30-minute wait was simulated.
- The intended behavior is not fully settled for CR-D-38 and CR-D-40, so the maintainer should confirm it.


## Run coverage

- Stage coverage details are unavailable because this run resumed after an interruption.
- Independent reviews were not run.

## Run details

| Item | Value |
|---|---|
| Target | traintrack |
| Source commit | e2d8cde97d72c4a336ef45d3c6dce811078fbf1e, with the leaderboard pointed at localhost |

## Detailed reports

- [Confirmation report](findings.md)
- [Severity report](severity.md)
