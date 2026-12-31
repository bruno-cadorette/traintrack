# MC-25: investigation (evidence)

Source: ed7b97c (unmodified except the leaderboard address, which is part of the private copy).

## Code
- `src/state/ProgressProvider.tsx:179-181` `keepsDraft(kept, next, sameGame)`: refuses `next` when it is
  `untouched`, the slot holds another game, and that game was started.
- Used by `saveArchiveDraft` (:412-421), `saveWeeklyDraft` (:436-451), `saveHellDraft` (:495-509). On refusal
  the change returns `current`, so `update` (:340-343) returns `true` and nothing is written or reported.
- `src/game/useGame.ts:165-191` `saveDraft` marks a board with nothing drawn `untouched`. Callers that save
  only the time: `saveOnLeaveRef` (:257-274, weekly/Inferno, through `setActive(false)` or unmount) and the
  first opening of an archive day (:250-253).
- `useGame.ts:198-212, 238`: on the next opening no draft matches this board, so the clock is set to 0
  (weekly, Inferno) or its start to `now` (archive).
- `recordCompletion` (:304-330) stores that clock; `betterTime` keeps the smallest value, so it stays.

## Call chain and reachability
Home "Défi de la semaine" (`HomeScreen.tsx:247-253`) -> `GameScreen` -> `useGame` -> back button ->
`useScreenActivity` blur -> `setActive(false)` -> `saveDraft` -> `saveWeeklyDraft` -> `keepsDraft` refuses.
Ordinary use: one move on last week's challenge, not finished, then this week's one opened twice.
- Last week's board: `mode: 'weekly'` is only navigated to from `HomeScreen.tsx:249`, always with the current
  week. The kept draft can therefore not be opened again (unless the phone's date goes back).
- Archive: any two days from the calendar. Inferno: a replay of the level just cleared, left after one move.

## Safeguards looked for
- The first move on the new board replaces the old draft, but with the time of the current visit only.
- Each further visit without a move is refused again. Nothing else records the time.

## Developer knowledge
- Comment, `ProgressProvider.tsx:175-178`: "One draft is kept per mode. A board that was only looked at does
  not take the place of another one the player has worked on."
- Test, `tests/state/ProgressProvider.test.tsx:89-105`, "keeps a game under way when another board is only
  looked at": asserts that the started archive day / Inferno level stays. It says nothing about the lost time
  and has no weekly case.
- Opposite promises: `useGame.ts:256` "Leaving keeps the time spent since the last move."; `:251` "Its time
  runs from now on, even if the player leaves before the first move."; `progressStorage.ts:32-35` "the draft
  only keeps the time".
- `keepsDraft` first appears in 352be9e (2026-12-27, PR #8 "Fix the bugs found by the Specular run").

## Known status
Searched through the REST API: all 8 pull requests (all merged, the last on 2026-12-27) and all issues (there
are none besides the pull requests), and the 20 latest commits; PR #8 has no comments. No report of this.
The guard did not exist before 352be9e, so no earlier report can describe it. The related MC-22 is the older
cause of the same symptom (time never saved before the first move), which this guard leaves open.
In e2d8cde (`useGame.ts`, read only, not run) time was saved only with a move: this is an incomplete repair,
not a new loss.
