# CR-D-19 investigation (evidence only)

## Code audit
- `src/state/ProgressProvider.tsx:153-177` `commit` updates the ref and React state first, then awaits
  `saveProgress`. On a rejected write it sets `storageError` and returns `false`; the state is not rolled back.
- `src/screens/ShopScreen.tsx:222-239` `choose` calls `void progress.equipCosmetic(...)` and
  `void progress.buyCosmetic(...)`: the `false` is dropped. The file never reads `storageError`.
- `storageError` is rendered only at `HomeScreen.tsx:409`, `CampaignScreen.tsx:220`,
  `DailySummaryScreen.tsx:538` and `GameScreen.tsx:581` (through `useGame.ts:345`).
- Not rendered in: Shop, FreePlay, DailyArchive, Stats, Leaderboard, Achievements, StampBook, Tutorial.
  No app-wide component in `App.tsx` renders it either.
- Writes started by the player on those screens: Shop (buy, equip) and Tutorial (`markTutorialSeen`). Archive,
  Stats, Leaderboard and FreePlay start none; there the gap needs a write begun elsewhere (for example a
  slow draft save after leaving the game).

## Call chain and trigger
Home > "Boutique" > card > `showAlert` "Acheter" > `buyCosmetic` > `commit` > `saveProgress` > `AsyncStorage.setItem`
rejects (device storage full; browser quota full, shared by all pages of the origin) > app closed from the shop.

## Safeguards seen
- Going back to Home shows the generic failure text.
- Any later successful commit writes the whole document, including the unsaved purchase. After a FIRST purchase
  `AchievementToaster` commits at once ("New look" badge), so a single failed write heals. Later purchases have no
  such follow-up write.
- Tickets are derived from progress (`wallet.ts`), so a lost purchase gives its price back.

## Developer knowledge
- `ARCHITECTURE.md:226`: "En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre
  que la partie est sauvegardee."
- No comment, TODO or test about save failures on the shop. `tests/shop.test.tsx` only covers working storage.
- Shop added in 6009f5a; its commit message does not mention save failures.

## Known status
GitHub REST, read-only, 2026-12-26: issues (all states) contain no issue, only PRs 1-6, all merged. Titles of all six,
the body of PR 1 and their conversation comments do not report this. The latest 30 upstream commits do not address it; upstream
main is e2d8cde, the parent of the checkout's commit cef8782. Novelty: NEW.
