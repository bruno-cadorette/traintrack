# MC-1 investigation (evidence)

Checkout cef8782 (upstream main e2d8cde + localhost leaderboard URL). `src/` unmodified in every run.

## Code audit
- `navigate()` without `pop` pushes unless the target name is the current route: `@react-navigation/routers` 7.6.4,
  `StackRouter.tsx:385-396` (reuse only the current route) and `:456-467` (push).
- Screens that leave a Game mounted below a menu:
  - result dialog, `GameScreen.tsx:417-436`: `navigate('FreePlay' | 'Home' | 'DailyArchive' | 'Campaign')`;
  - Help > Replay the tutorial, `GameScreen.tsx:604-607`, then `TutorialScreen.tsx:178` `navigate('Home')`
    (also `:174` `replace('Campaign')`, which leaves the Game below).
- From that menu another Game of the same mode can be pushed (HomeScreen, DailyArchiveScreen:204, FreePlayScreen:249).
- `useGame.ts:104-107` loads the draft once per mounted session. Returning to the old screen does not load it again.
- `useGame.ts:161-181` `saveDraft` writes the session's grid after each move. `ProgressProvider.tsx:260-269` (archive),
  `:287-296` (weekly), `:318-324` (free) and `:345-351` (hell) replace the single slot without comparing.
  The complete* functions do compare the board before they clear the slot.
- Safeguards looked for: none on focus, on blur, in saveDraft, in the provider or in the storage layer.
  `freezeOnBlur` (navigation.tsx:60) only stops rendering; the session state survives.

## Counterexample (MC_hunt_s2_shared_slot_bfs.out, states 6-17)
OpenWeekly, InitSession, OpenMenu, OpenWeekly, InitSession, Move, (render, write), Back, Back, Move -> SlotKeepsNewestGame, viol = {"olderMove"}.

## Developer knowledge
- ARCHITECTURE.md:120: the next level replaces the game in navigation "afin de ne pas empiler les ecrans de jeu".
- ARCHITECTURE.md:208: one daily game is kept; opening a NEW date replaces the OLD draft. Here the old one replaces the new one.
- ProgressProvider.tsx:79: "Free play keeps one board under way, replaced by the next one started."
- ARCHITECTURE.md:238: Android Back "ne perd pas volontairement la partie".
- navigation.tsx:58-59 mentions only "home, campaign map" as screens left underneath.
- No test covers a game screen below another one. No TODO/FIXME at the sites.

## Known status
GitHub bruno-cadorette/traintrack, read-only, 2026-12-25: 0 open issues, PRs 1-6 (all merged) with bodies and comments,
main still at e2d8cde, 7 other branches (3 already merged, 4 compared with main). Nothing reports or fixes this. Novelty: NEW.

## Reproduction (Level 0)
- repro/test_bugMC-1_run.sh -> repro-jest.log: 4 overwrite tests fail, control passes; 2 runs, same result.
- repro/test_bugMC-1_browser.mjs on `expo export --platform web`, Chrome -> repro-browser.log, shots/.
