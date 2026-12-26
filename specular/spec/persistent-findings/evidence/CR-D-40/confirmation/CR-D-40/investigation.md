# CR-D-40 investigation (evidence only)

Source: code review, no counterexample. Commit cef8782 (upstream e2d8cde plus a localhost leaderboard URL).

## Step 1: code audit

- `src/game/useGame.ts:263-272`: `restart` clears `completionRequestedRef`, the start time, the duration and
  `campaignResult`. It does not touch `hintUsedRef`.
- `src/game/useGame.ts:281-285`: the reset grid is not solved, so `saveDraft` runs and writes a new draft with
  `hintUsed: true` (`:164-167`).
- `src/game/useGame.ts:194-196`: the next solve calls `computeCampaignStars(..., hintUsedRef.current)`.
- `src/state/ProgressProvider.tsx:194-209`: `completeCampaign` deletes the draft, the only stored copy of the flag.
- `src/game/useGame.ts:113-117,145`: opening the level reads the flag from the draft; no draft means no hint.

Call chain: hint button (`src/screens/GameScreen.tsx:568-577`) -> `markHintUsed` -> win -> `recordCompletion` ->
Settings > Reset level > confirm (`GameScreen.tsx:307-320,611-620`) -> `dispatch({type:'restart'})` -> new solve.

Reachability: the campaign result card has no "Replay" button (`GameScreen.tsx:629`). Resetting in place after a win
needs the card closed with `onRequestClose` (`GameDialogs.tsx`, Android back; Escape on the web), or, by code reading
only, Settings opened while the train still runs, before the card appears. Otherwise ordinary UI.

Safeguards: `bestStars` keeps the best result, so an earlier 3 is never lowered. Nothing corrects a missed star.

Consumers of the stars: result card (`GameDialogs.tsx:113`), map, tickets (`src/game/wallet.ts:34`, 10 per star),
leaderboard (`src/leaderboard/stats.ts:16`), gold stamp (`src/game/stampBook.ts:67`), achievements.

## Step 2: developer knowledge

- `useGame.ts:299` (commit 0f31d61): "A hint costs the campaign's no-hint star, even if the level is restarted."
  Read literally it covers any restart; it does not mention a level that was already won.
- `src/storage/progressStorage.ts:22`: "Campaign only: play time so far and whether a hint was shown, for the stars",
  so the flag is stored per game under way, next to its time.
- `src/game/stars.ts:18`: "one for doing it without a hint".
- `ARCHITECTURE.md:186`: "Recommencer ou rejouer remet la grille dans son etat initial, mais ne supprime pas une
  reussite deja enregistree." It treats restarting and replaying alike.
- Target guidance, question 3: "each solve is recorded once with its own values".
- Reset dialog text (`src/app/locale.ts:83,86`) only speaks of the grid. `GameScreen` never shows `hintUsed`.
- Tests: `tests/game/useGame.test.tsx:348` covers a hint in one game; no test restarts after a hint.

## Step 3: known status

GitHub REST, read-only: the repository has 6 issues/PRs in total, all merged PRs (#1 to #6, latest 2026-11-08), and
no PR text about hint stars after a restart. Upstream main is e2d8cde, with no later fix. `git log` shows no change to
this logic since 0f31d61. `specular findings lookup` returned no record. Not reported: proceed to Phase 2.
