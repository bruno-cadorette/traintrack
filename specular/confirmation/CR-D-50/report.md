# CR-D-50: Leaving a campaign level after an import opens its locked zone in the imported save

- **Source**: Code Review
- **Novelty**: NEW. I searched the project's tracker through the REST API and found no issues, 8 merged PRs (the last is this update) and no later commits. None reports this mechanism. The closest is MC-4 from the previous run, where one *move* after an import opened the zone. Its "no move" control stayed locked, and that run noted that "leaving without a move is safe".
- **Status**: REPRODUCED (Level 0)
- **Severity**: Low (the finding proposed Medium). It needs an import from inside a level that the imported save has locked. The player loses nothing; they gain a zone early and 50 tickets.
- **Location**: `src/game/campaignProgress.ts:46-48` and `src/game/useGame.ts:256-273`

## Description
The update now saves the game when the player leaves it, to keep the time played. For a campaign level this writes a draft marked `untouched`, even when nothing was drawn. `getUnlockedZones` counts any draft as progress in its zone and never checks that mark.

After an import, the open game reloads from the imported save but stays on screen, even if that save has the zone locked. Leaving the level then writes the untouched draft into the imported save, and the zone opens.

## Trigger scenario
1. On a device with 40 finished levels, open level 51, the first level of zone 2.
2. In the game, choose Settings, Import, paste a code from a save with 5 finished levels, and confirm "Remplacer".
3. Close Settings and press the back button without drawing. Switching to another app does the same.

## Developer intent
- **Zone rule:** it exists so that "saves from before the lock existed keep everything they reached" (`campaignProgress.ts:38-42`). A board with nothing drawn doesn't fit that purpose.
- **Untouched drafts:** the update's own comment says such a draft "only keeps the time, so menus must not show the game as in progress" (`progressStorage.ts:28-32`). The campaign map uses `isUnderWay` for this, but the zone rule was not changed.
- **Tests:** none covers an untouched draft in a locked zone.

## Reproduction result
The test drives the real `<App />` with presses and a pasted code. The starting saves are ordinary stored documents, and the code comes from the app's own export field. Native modules use the project's mocks, and "restart" means unmounting the app and loading it again from storage.

```
TRAINTRACK_SRC=<worktree> NODE_MODULES=<installed node_modules> REV=ed7b97c repro/test_bugCR-D-50_run.sh
```

New version (`ed7b97c`), excerpt:
```
[CR-D-50] MAIN: banner before leaving = none, after leaving = SUCCÈS DÉBLOQUÉ : Nouveaux horizons
[CR-D-50] MAIN: import in level 51, back button, no move
  finished levels in zone 1 (40 needed)      : 5
  stored draft of level 51                   : untouched=true, elapsedMs=2000
  new-horizons in seenAchievements           : true
  after restart, map says                    : Niveau 52, grille 5 par 4, JOUER
  after restart, pressing level 52 opens it   : true
  after restart, shop balance                : 170 billets
  after restart, 150-ticket item can be bought: true
[CR-D-50] CONTROL: import in level 51, killed before leaving
  stored draft of level 51                   : none
  after restart, map says                    : Niveau 52, verrouillé
  after restart, pressing level 52 opens it   : false
  after restart, shop balance                : 120 billets
  after restart, 150-ticket item can be bought: false
Tests:       5 passed, 5 total
```

The deciding lines are the map label (`JOUER` instead of `verrouillé`) and the balance (170 instead of 120).

| Case | Old version `e2d8cde` | New version `ed7b97c` | New version + candidate fix |
|---|---|---|---|
| Import in level, back button, no move | locked, 120 | **open, 170** | locked, 120 |
| Import in level, switch to another app | locked, 120 | **open, 170** | locked, 120 |
| Import in level, app killed before leaving | locked, 120 | locked, 120 | locked, 120 |
| Import from the home screen | locked, 120 | locked, 120 | locked, 120 |
| Import in level, one hint, back button | open, 170 | open, 170 | open, 170 |

**Checklist**
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** Not applicable. No state was injected mid-run and no source was patched to cause the symptom.
3. **Which real consumer sees a wrong outcome?**
   - The campaign map opens the locked zone (`CampaignScreen.tsx:121-127`, `342-352`).
   - The shop balance includes the 50 tickets (`ShopScreen.tsx:219`, through `achievements.ts:104-112`).
4. **Is the bad state permanent?** Yes. It is in storage and survives a restart. Only winning that level removes the draft, and a win also counts as progress in the zone.

## Recommendation
- **Smallest fix:** use `isUnderWay(progress.campaignDrafts[id])` in `getUnlockedZones`. It is in `repro/test_bugCR-D-50_fix.patch` and corrects both failing cases.
- **Checks on that fix:** the type check and the project's tests pass. Four shop tests failed in the loaded full run, starting with a 5 s timeout. All 11 passed when I reran that file on both the patched and unpatched versions.
- **What it leaves open:** a real move or hint after the import still opens the zone, as in the old version. Closing the open game after an import, for example by returning to Home, should cover both; I have not tested that.

**Leaderboard address:** my first runs used temporary copies that pointed at the production leaderboard, because the local redirect is an uncommitted change that my script left out. From the code and mocks, nothing was sent: the app only submits when a save has a player name or a pending removal, and mine had neither. `fetch` was also mocked. The script now forces the local address, and I repeated the three version runs with a check that no request is attempted.

**Records:** `investigation.md` and the validated `issue.json` are in the CR-D-50 work directory. The test, script, patch and log are in `repro/`.
