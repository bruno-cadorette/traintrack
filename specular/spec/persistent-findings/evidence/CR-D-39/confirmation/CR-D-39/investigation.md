# CR-D-39: investigation (evidence)

Source: commit cef8782 (upstream e2d8cde plus the localhost leaderboard URL).

## 1. Code audit

- `src/screens/GameScreen.tsx:176-184`: `weeklyAlreadyBeaten`, `hellAlreadyCleared` and
  `freeAlreadySolved` are `useState` initializers without a setter. They are read once, when
  `GameContent` mounts.
- `src/screens/GameScreen.tsx:307-313` (`restartPuzzle`) clears the dialog and the timer and sends
  `restart`. It neither refreshes these flags nor remounts the screen.
- `src/screens/GameScreen.tsx:330-354` picks the result message from the flags.
- `src/screens/GameScreen.tsx:629` offers "Rejouer" (`onReplay`) for every timed mode except free play.
  Free play can still restart with Configuration > Réinitialiser le niveau (`:611-619`).
- `src/game/useGame.ts:183-208, 263-272`: `restart` re-arms completion, so the second win calls
  `completeWeekly` / `completeHell` / `completeFree` again.
- These pay once: `src/state/ProgressProvider.tsx:298-363` keeps one entry per week, moves `hellCleared`
  only to the next level, and skips `freeLastSolvedId`. `src/game/wallet.ts:35-54` counts tickets from
  that state. The balance therefore stays right; only the message is wrong.

Call chain: Home > weekly ticket or ENFER > `GameScreen` > win > `ResultDialog` > "Rejouer" >
`restartPuzzle` > win > `resultMessage` with the flags of the first mount.

Safeguards looked for: none refreshes the flags. Leaving and reopening the screen does (new mount).
For hell, reopening does not help: the only ways in are `HomeScreen.tsx:360` (level `hellCleared + 1`) and
`GameScreen.tsx:409` (next level). By reading, `hellResultRepeat` ("Niveau déjà vaincu : les billets
ne se gagnent qu'une fois") is thus not shown in ordinary play, although it was written for a replay.

## 2. Developer knowledge

- Comment at `GameScreen.tsx:174-175` (commit 4069137): "What was already won before this game: a replay only
  keeps the better time, and a free board solved again after a restart counts once."
- `wallet.ts:30-34`: "replaying a level never pays twice".
- `hell.ts:14`: "Tickets paid the first time a level is cleared."
- Locale strings exist for the repeated win in all three modes (`locale.ts:252, 270, 276`).
- Commits 7ce2e30 (weekly), 4069137 (free play) and c87ac83 (hell) added the flags; no message mentions replay
  from the dialog or accepts the repeated announcement.
- `tests/game/GameScreen.test.tsx:365` checks the first weekly win only. No test replays after a win.

## 3. Known status

GitHub REST, read-only, 2026-12-26: 0 issues; 6 pull requests, all merged, none about this (bodies read, no
comments). No commit on main after e2d8cde. The unmerged branch `ccr-85c2254f-lb8htw` changes `GameScreen.tsx`
but not these flags. The branch `claude/youthful-dirac-8n4qj6` holds output of this same Specular run, so it is
not an independent report; its findings were not opened. `specular findings lookup` returned nothing.
Result: NEW.

## 4. Reproduction

Level 0. `repro/test_bugCR-D-39_run.sh` runs the whole `<App/>` from an empty storage with button presses
only. Results: `repro/test_bugCR-D-39.log` (original) and `repro/test_bugCR-D-39_fixed.log` (with
`repro/test_bugCR-D-39_fix.patch`). On the patched copy, `tsc --noEmit` passes and so do the 77 tests in the
11 existing test files related to `GameScreen.tsx`. The full suite was not run.
