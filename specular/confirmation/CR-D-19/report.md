# CR-D-19: A failed save is not shown on the shop, so an unsaved purchase looks successful

- **Source**: Code Review
- **Novelty**: NEW. The repository has no issues, only merged PRs 1–6. Their titles, their conversation comments, the body of PR 1 and the latest 30 upstream commits do not report this.
- **Severity**: Low to Medium. It needs a storage failure, and the tickets come back with the lost item.
- **Location**: `src/screens/ShopScreen.tsx:222-239` (with `src/state/ProgressProvider.tsx:153-177`)

## Description
`commit` shows a change on screen first and then saves it. If the save fails, it sets `storageError` and returns `false`, but the change stays on screen. `ShopScreen` ignores that `false` and never displays `storageError`. The player sees "✓ Équipé" and a reduced balance for a purchase that was not stored, and it is gone at the next start.

**Other screens:** Free play, archive, statistics and leaderboard don't show the error either, but the player starts no save from those screens. The gap matters there only when a save begun elsewhere fails late. I reproduced that for free play only.

## Trigger scenario
1. Storage is full, for example the browser quota that all pages of the same origin share.
2. The player opens the shop from Home, picks an item and confirms "Acheter".
3. The write fails. The shop shows the item as equipped, with no warning.
4. The player closes the app from the shop. At the next start the item is for sale again and the old balance is back.

**When the player is warned, or the save recovers:**
- Going back to Home shows the warning.
- Any later successful save also stores the purchase. After a first-ever purchase, the "New look" badge triggers such a save, so a single failed write repairs itself (case G). Later purchases have no such follow-up (case B).

## Developer intent
`ARCHITECTURE.md:226` asks for the opposite: "En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre que la partie est sauvegardee." I found no comment, TODO or test that accepts a silent failure on the shop.

## Reproduction result
**Level reached:** Level 0 for the shop, through the app's real UI. Only the free play case (F) uses Level 1, a slow write.

- **Jest:** runs the whole `App.tsx`, with `AsyncStorage.setItem` rejecting.
- **Chrome:** runs the exported web build with a genuinely full `localStorage`, and nothing in the app mocked. The starting save, with tickets already earned, was written directly to storage. The provider's own actions had generated it.

Command: `repro/test_bugCR-D-19_run.sh <worktree> <web export dir>` (11 s)

```
[CR-D-19] A shop before purchase       : ["730 billets","Cuivre, 120 billets"]
[CR-D-19] A failed writes              : 2
[CR-D-19] A shop after failed purchase : ["630 billets","Cuivre, équipé"]
[CR-D-19] A save warning on the shop   : {"visible":0,"anywhere":1}
[CR-D-19] A stored ownedCosmetics      : []
[CR-D-19] A shop after restart         : ["730 billets","Cuivre, 120 billets"]
[CR-D-19] A RESULT silent = true  lost = true
[CR-D-19] B RESULT silent = true  lost = true
[CR-D-19] C RESULT silent = true  lost = true
[CR-D-19] F RESULT silent = true  lost = true
[CR-D-19] D warning on shop / on home  : {"visible":0,"anywhere":1} / {"visible":1,"anywhere":1}
[CR-D-19] D warning on other screens   : {"DailyArchive":0,"Stats":0,"FreePlay":0,"Leaderboard":0} (-1 = button not found)
[CR-D-19] G stored after one failure   : ["rail-copper"]
[CR-D-19] E shop after restart         : ["630 billets","Cuivre, équipé"]
[CR-D-19 chrome] browser error at the quota : QuotaExceededError: Failed to execute 'setItem' on 'Storage': Setting the value of 'other-app-17' exceeded the quota.
[CR-D-19 chrome] shop after purchase        : ["630 billets","Cuivre, équipé"]
[CR-D-19 chrome] warning on screen (shop)   : false
[CR-D-19 chrome] stored ownedCosmetics      : []
[CR-D-19 chrome] shop after reopening       : ["730 billets","Cuivre, 120 billets"]
[CR-D-19 chrome] control, warning on home   : true
[CR-D-19 chrome] RESULT silent = true  lost = true => BUG REPRODUCED
OVERALL: bug present
```

- **Lines that show the bug:** "shop after failed purchase", "save warning on the shop" and "shop after restart". `anywhere: 1` is Home's copy of the warning, hidden under the shop.
- **Cases:** A is a purchase, B a single failed write on a later purchase, C an equip, and F a free play draft.
- **Expected:** a visible warning, as on Home. A, B, C and F fail on that check; controls D, E and G pass.
- **Fix check:** with the shop displaying the error in a separate copy, A, B and C pass and the typecheck is clean.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0 for the shop. The only fault is a rejected storage write, which the target guidance allows.
2. **Injected state?** No Level 2 or 3 was used for the fault. The starting save is an ordinary one, reachable by finishing 20 campaign levels with three stars.
3. **Who sees the wrong outcome?** The player, on the shop. `ShopScreen.tsx:227` and `:236` drop the failed result, and the item is shown as equipped.
4. **Is it permanent?** Yes, if the app is closed from the shop before another save succeeds. The change is lost and the player is never told, even after the restart. Going back to Home or a later successful save avoids this, but neither is guaranteed.

## Recommendation
- **Shop:** display `storageError` on `ShopScreen`, as `CampaignScreen.tsx:220` does. A tested patch is in `repro/test_bugCR-D-19_fix.patch`.
- **All screens:** a better fix is one app-wide banner in `App.tsx`, next to `AchievementToaster`. It would also cover free play, archive, statistics, leaderboard and any future screen.
- **Optional:** when `buyCosmetic` returns `false` after a confirmed purchase, tell the player that the purchase was not saved.

---
