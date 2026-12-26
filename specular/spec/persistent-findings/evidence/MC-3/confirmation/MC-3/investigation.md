# MC-3 investigation (evidence only)

## Code audit
- `src/state/ProgressProvider.tsx:239-258` `completeDaily(date, puzzleId, durationMs)` writes `dailyDraft: null` (line 244) without looking at `current.dailyDraft`.
- Siblings compare first: `completeArchive` :271-285, `completeWeekly` :298-317, `completeFree` :327-345, `completeHell` :355-365. `completeCampaign` deletes only its own key.
- `dailyDraft` is a single slot shared by all dates.
- Only caller: `useGame.recordCompletion` (`src/game/useGame.ts`), from `dispatch` when the grid is solved. It passes the `date` the game was opened with.
- Consumers of the slot: `HomeScreen.tsx` (`getDailyDraft` -> "En cours"/"À jouer" badge) and the `useGame.ts` session effect (`draft?.grid`, `draft?.startedAtMs ?? now`).

## Reachability
Two daily boards of different dates must be mounted at once.
- React Navigation 7.4 / routers 7.6.4 `NAVIGATE` without `pop` pushes a new route when the current route has another name.
- `GameScreen` Help > "Revoir le tutoriel" -> `navigate('Tutorial')` (:606); the tutorial's last dialog -> `navigate('Home')` (TutorialScreen.tsx:178).
  Stack: Home, Game(day 1), Tutorial, Home', and Home' opens Game(day 2).
- System back x3 returns to Game(day 1), which kept its grid in memory.
- `HomeScreen.useCurrentDailySelection` refreshes at midnight, so Home' offers day 2.

## Safeguards looked at
- `prepareDailySession` runs at session start only (`initializedSessionRef`); it is not run again when the old screen comes back.
- `saveDailyDraft` on the old board would overwrite the slot with day 1 (separate mechanism, single slot). So the unconditional null is what matters when the first change after going back is the solving one.
- No later write restores the draft: nothing else holds day 2's grid once its screen was popped.

## Trigger scenario
23:50 play part of day 1 -> Help > replay tutorial > Menu -> midnight -> play part of day 2 -> back x3 -> finish day 1 in one stroke.

## Developer knowledge
- ARCHITECTURE.md:222 "Enregistrer la reussite et retirer le brouillon correspondant dans la meme mise a jour" (remove the CORRESPONDING draft).
- ARCHITECTURE.md:208 one unfinished daily is kept; opening a new date's challenge replaces the old draft. That is new replacing old; here completing the old removes the new.
- ARCHITECTURE.md (section 7) a game begun before midnight keeps its puzzle and date, its success goes to the start date.
- blame: line 244 dates from the initial commit 4be3dc0 (2026-09-21), before archives (0f31d61, 2026-09-26), which introduced the compare-first form in completeArchive.
- No comment, TODO or test asserts the unconditional null.

## Known status
REST search of bruno-cadorette/traintrack on 2026-12-25: 6 PRs (all merged, 2026-11-06..08), 0 issues; no PR body or comment mentions draft/brouillon; upstream head e2d8cde = parent of this checkout; no later commit to ProgressProvider.tsx. Not reported.

## Reproduction (Phase 2)
- Level 0, first attempt. `repro/test_bugMC-3_old_daily_erases_today.sh` (test: same name, `.test.tsx`); output `repro-original.log`, exit 1.
- Same actions as the counterexample: OpenDaily(1), OpenMenu, Midnight, OpenDaily(2), Move, Back, Back, solving Move. Day 1 also gets a first partial stroke, as in traces/old_daily_completes.ndjson; "Menu" goes through the tutorial, so one more Back.
- Control test: going back without finishing day 1 keeps the draft.
- Fix control: `fix-control.patch` in a scratch copy, `repro-fixed.log`, exit 0; typecheck and 6 related test files (52 tests) pass there.
