# MC-24: after failed reads at launch, opening a board replaces the stored game of that board once the save can be read

- **Source**: MC (counterexample `spec/output/Update_s9_recover_bfs.out`, invariant `RecoveryKeepsStoredGames`; second path `Update_s9_left_open_bfs.out`)
- **Novelty**: NEW. The upstream tracker has no issues and 8 merged PRs. None reports this, and `main` is still `ed7b97c`. The replay code first appears in commit `352be9e`, part of this update. I did not open the registry of earlier findings, as the task forbids it.
- **Status**: REPRODUCED
- **Severity**: High (a started game is lost for good, but only when storage fails at launch)
- **Location**: `src/state/ProgressProvider.tsx:233-237` (replay), with `:385-396`, `:179-181`, `:358-365`, and `src/game/useGame.ts:216-230`, `:250-253`

## Description
When the save cannot be read, the game goes on and keeps the session's changes, then replays them over the save once it can be read. This loses a started game in two ways:

1. **Replay:** a draft change replaces whatever the slot holds.
   - Opening a daily or archive day counts as a change, because it saves an untouched board at once.
   - `saveDailyDraft` only checks for a newer date, and `keepsDraft` only protects a *different* board.
2. **Game left open:** a board opened before the late read is not loaded again. Leaving it, or making a move, saves its older grid over the recovered one.

## Trigger scenario
1. The player starts today's daily and closes the app.
2. At the next launch the storage rejects reads for a few seconds. The app takes them for a new player and opens the tutorial by itself.
3. The player skips the tutorial and taps the daily before a later read succeeds.
4. The read succeeds, the empty draft is replayed over the started game, and the result is written.

**The condition is narrower than the finding says.** One failed read is not enough: opening the tutorial starts a second read at once, and if that one succeeds the game is kept. At least two reads must fail.

## Developer intent
The loss contradicts what the project says it wants:
- `ARCHITECTURE.md:226`: "Ne pas ecraser silencieusement les donnees apres un echec de chargement."
- `ProgressProvider.tsx:261-265`: "a save must never be replaced because it could not be read once."
- `ProgressProvider.tsx:175-178`: a board that was only looked at does not take the place of one the player has worked on.
- The existing retry test (`tests/state/ProgressProvider.test.tsx:138`) covers a completion only, never a draft.

## Reproduction result
**PASS, bug triggered at Level 1.** The test drives the real `<App />` through its buttons, and the stored game is played in the app. The only injected fault is the storage mock rejecting calls for a few seconds.

- Test: `repro/test_bugMC-24_recovery_replaces_stored_game.test.tsx`
- New version: `repro/test_bugMC-24_run.sh <worktree> lost`
- Previous version: `repro/test_bugMC-24_run.sh <e2d8cde export> kept`

The checkout needs `node_modules`; I linked the installed ones for the runs and removed the links afterwards.

| Same steps | New `ed7b97c` | Old `e2d8cde` |
|---|---|---|
| Daily, only opened | **LOST** | KEPT |
| Archive day, only opened | **LOST** | KEPT |
| Weekly, opened then left | **LOST** | KEPT |
| Campaign level, one move | **LOST** | KEPT |
| Control: outage, no board opened | KEPT | KEPT |
| Control: a single failed read | KEPT | KEPT |
| Control: no outage | KEPT | KEPT |

All 7 tests pass on each version. Output for the daily on the new version:
```
### daily, only opened: stored game LOST
  12:01:07  STORED GAME: daily-2026-11-06: 3 cells laid, started 12:00:01, played 63 s
  13:01:07  app started again, storage out of order
  13:01:07    storage: read REJECTED
  13:01:08    storage: read REJECTED
  13:01:08  tap "Passer le tutoriel"
  13:01:09  menu shows the "unavailable" warning: true
  13:01:12    storage: read REJECTED
  13:01:13  storage works again
  13:01:13  tap "Puzzle du jour"
  13:01:13    storage: read ok
  13:01:14  board shows: Temps écoulé : 00:01
  13:02:14  "unavailable" warning after the recovery: false
  13:02:16  next start, the menu says of the daily: À jouer
  13:02:18  ON DISK AT THE END: daily-2026-11-06: 0 cells laid, started 13:01:13, played 0 s, UNTOUCHED
  13:02:18  backup copies on the phone: 0
```
For the weekly board, storage still holds 3 cells while the board is open, and 0 after the player leaves it.

**Match with the counterexample:** same replayed change, same `rebase`, same violated property. The one difference is that the model's retried read is already under way when the board opens, while here opening the board starts it.

**Not run:** free play and hell boards. From the code they behave the same way (free play after one move, hell when left).

### Checklist
1. **Level 0 or 1 alone?** Yes, Level 1. The only help is the storage fault, which is the counterexample's `HydrateReadFail` step.
2. **State injection or source patch?** None. The test only seeds a save with the tutorial and ground rules already seen; the lost game is played through the interface.
3. **Who sees the wrong outcome?** The player, on the next healthy start. `HomeScreen.tsx:75` shows the daily as "À jouer" instead of "En cours", and `useGame.ts:208` loads an empty board.
4. **Permanent?** Yes. The daily is still empty after a healthy restart, storage holds the empty board in all four cases, no backup exists, and the warning is gone. None of the existing checks prevents it.

## Recommendation
- **Replay:** when changes are replayed over a save that was read late, never let an untouched draft replace a started one, even for the same board. For a draft with moves, keep the stored game or ask the player.
- **Open game:** load the open board again after a late read, as an import already does through `importCount`, unless the player has made moves on it.
- **Tests:** add cases for a daily opened, and a weekly board left open, across a failed read.

The evidence is in `investigation.md`, `new.log` and `old.log`; `issue.json` passes validation.
