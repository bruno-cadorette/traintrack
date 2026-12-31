# MC-24 — investigation (Phase 1, evidence only)

## Step 1: code audit
Source `ed7b97c` (update e2d8cde -> ed7b97c). All cited code but the drafts' shape is new in commit 352be9e.

- `src/storage/progressStorage.ts:655-666` — a rejected `getItem` gives an empty document, `canPersist: false`, `retryable: true`.
- `src/state/ProgressProvider.tsx:286` — `isLoading` becomes false after the failed read, so the menu and the boards open on the empty document.
- `src/state/ProgressProvider.tsx:344-352` — a change made meanwhile is pushed to `unsavedRef` and starts a read at once.
- `src/state/ProgressProvider.tsx:233-237, 280-285` — the read that succeeds replays every pushed change over the loaded save, then writes the result.
- `src/state/ProgressProvider.tsx:385-396` — `saveDailyDraft` replays as "replace the slot", except when the slot holds a newer date. It never looks at `untouched`.
- `src/state/ProgressProvider.tsx:179-181` — `keepsDraft` (archive, weekly, hell) protects a started game only when `!sameGame`; the same board is not protected. `saveCampaignDraft` (358-365) and `saveFreeDraft` (469-473) have no check.
- `src/game/useGame.ts:250-253` — opening a daily or archive board without a draft saves an untouched one at once, with a new `startedAtMs`.
- `src/game/useGame.ts:110, 216-230` — an open session is loaded again only when `importCount` changes or the player comes back to the screen (`returnCount`). A late read changes neither.
- `src/game/useGame.ts:257-284, 294-296` — leaving a weekly, hell or campaign board saves the grid of the session.

Call chain (daily): Home button `HomeScreen.tsx:209-222` -> `GameScreen` -> `useGame` init effect -> `saveDraft` -> `saveDailyDraft` -> `update` -> `read` -> `rebase` -> `write` -> `saveProgress` -> `AsyncStorage.setItem`.

Reachability: the buttons are only disabled while `isLoading` (`HomeScreen.tsx:205`), not while `canPersist` is false.

Safeguards seen (Phase 2 checks them): newer-date check in `saveDailyDraft`; `keepsDraft`; the "played elsewhere" check of `useGame.ts:222-230`; the backup key (written only by an import, `ProgressProvider.tsx:646`).

Trigger: a daily is half played and stored; the app is started again and the phone's storage rejects reads for some seconds; the player skips the tutorial that opens by itself and taps the daily puzzle; a later read succeeds.

Counterexample: `spec/output/Update_s9_recover_bfs.out` — HydrateReadFail, HydrateApply, Render, EffReminder, RetryRead, OpenDaily, HydrateRead, InitSession, HydrateApply (violation in state 10). Second path: `Update_s9_left_open_bfs.out`.

## Step 2: developer knowledge
- `ARCHITECTURE.md:226`: "En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre que la partie est sauvegardee. Ne pas ecraser silencieusement les donnees apres un echec de chargement."
- `ProgressProvider.tsx:261-265`: "After a failed one the game is played without saving, and the read is tried again: a save must never be replaced because it could not be read once."
- `ProgressProvider.tsx:175-178`: "A board that was only looked at does not take the place of another one the player has worked on."
- `useGame.ts:222-223`: "This session must not write its older grid over it."
- Message shown meanwhile (`locale.ts:640`): "Local progress is temporarily unavailable: nothing is saved until it is back."
- `tests/state/ProgressProvider.test.tsx:138-158` covers the retry with a completion only (`completeCampaign`), no draft. No test asserts the behaviour of this finding.
- No comment or commit message accepts this loss.

## Step 3: known status
Upstream tracker read over REST on 2026-12-27: no issues, 8 pull requests (#1-#8), all merged; #8 (this update) is the newest and introduces the code. `main` is `ed7b97c`: nothing landed after it. None reports this mechanism. The registry of earlier findings was not opened (task rule); the replay code does not exist before 352be9e, so an earlier run cannot have reported it.
Result: no prior report. MC-sourced with a real counterexample, so it goes on to Phase 2.

# Phase 2 — reproduction record
Test: `repro/test_bugMC-24_recovery_replaces_stored_game.test.tsx`, run by `repro/test_bugMC-24_run.sh CHECKOUT lost|kept`.
Real `<App />`, driven through its buttons; the stored game is played in the app. The only injected fault: the AsyncStorage mock rejects calls for some seconds (HydrateReadFail). No state injection, no source change (Level 1).
Outputs: `new.log` (ed7b97c), `old.log` (e2d8cde exported to `old-source/`, its leaderboard address set to 127.0.0.1).

- New version: daily only opened, archive only opened, weekly opened then left, campaign one move: stored game LOST. Old version, same steps: KEPT in all four.
- Controls, both versions: outage without opening a board, one single failed read, no outage: KEPT.
- Safeguards: none fires. The newer-date check and `keepsDraft` do not cover the same board; the "played elsewhere" check does not run without a return to the screen; no backup key is written. A healthy third start still shows the empty board.
- Narrowing: one failed read is not enough in the app. The menu opens the tutorial by itself (the empty document has `tutorialSeen: false`), which commits a change and reads again at once. The reads must fail at least until the tutorial opens, and the board must be opened before the next successful read.
- Difference from the counterexample: there the retried read is under way when the board opens; here opening the board starts it. Same change replayed by the same `rebase`.
