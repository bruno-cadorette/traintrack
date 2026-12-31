# CR-D-50 investigation (evidence only)

## Code audit (source ed7b97c)
- `src/game/useGame.ts:109-110`: the session key contains `importCount`, so an import makes the open
  game load again from the imported save (repair of MC-4). The game screen stays open, also when the
  imported save has not unlocked its zone.
- `src/game/useGame.ts:256-273`: on leaving, the game is saved to keep the time played (repair of
  MC-22). An untouched grid is skipped only for `mode === 'free'` or `wonRef.current`. After the
  import `wonRef` comes from the imported save (`:240`), so it is false for a level not won there.
- `src/game/useGame.ts:165-175`: `saveDraft` writes the draft with `untouched: true`.
- `src/state/ProgressProvider.tsx:358-365`: `saveCampaignDraft` stores it without looking at the zone
  or at `untouched`. Weekly, archive and Inferno drafts go through `keepsDraft`; campaign ones do not.
- `src/game/campaignProgress.ts:46-52`: `getUnlockedZones` opens a zone if any of its levels has a
  draft: `Boolean(progress.campaignDrafts[id])`, not `isUnderWay`.
- `src/storage/progressStorage.ts:28-39`: `untouched` means "opened but nothing is drawn on it", and
  `isUnderWay` is the helper for it. The map (`CampaignScreen.tsx:127`), home and archive use it.

## Reachability
`GameScreen` settings button -> `SettingsDialog` (`GameScreen.tsx:626`) -> `SaveTransfer.applyImport`
-> `replaceProgress`. Then the header's back button unmounts `useGame` (`:277-284`), or the screen or
app loses focus (`useScreenActivity` -> `setActive(false)`, `:287-302`): both call `saveOnLeaveRef`.

## Consumers of the wrong value
- `CampaignScreen.tsx:121-127, 342-352`: the map shows the level as playable and opens it.
- `achievements.ts:104-112` -> `wallet.ts` `getEarnedTickets` -> shop balance and purchases.

## Safeguards looked for
- None closes the game on import or checks the zone on leaving.
- Nothing removes the draft: only winning that level does, which also counts as zone progress.
- `seenAchievements` only silences the banner, not the tickets.

## Previous version (e2d8cde)
`useGame` had no save on leaving; drafts were written only by `dispatch` and `markHintUsed`.
`campaignProgress.ts` is identical in both versions.

## Developer knowledge
- `campaignProgress.ts:38-42` (0f31d61): "a zone the player already has progress in stays open, so
  saves from before the lock existed keep everything they reached."
- `progressStorage.ts:28-32` (352be9e): "the draft only keeps the time, so menus must not show the
  game as in progress."
- `tests/game/progression.test.ts:58-65` asserts that a draft opens its zone; that draft has no
  `untouched` flag. `tests/game/gameSession.test.tsx` ("starts again from the imported save, and
  writes nothing old into it") covers leaving after an import only for a level the import has won.
- No comment, commit message or test covers an untouched draft in a locked zone.

## Known status
- REST search of github.com/bruno-cadorette/traintrack: 0 issues, PRs 1 to 8 (all merged, last one
  2026-12-27, which is this update). None reports this mechanism. No commit after ed7b97c.
- Nearest: MC-4 of the previous run (`specular/confirmation/MC-4/report.md` in the git history). There
  one *move* after an import opened the zone, because the old session was written back. Its control
  "no move" stayed locked, and row D-7 of that run says "Leaving without a move is safe". Different
  trigger and cause (save on leaving, new in 352be9e): not the same defect.
