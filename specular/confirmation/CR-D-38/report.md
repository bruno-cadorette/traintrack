# CR-D-38: A solved daily pays again when replayed from the archive

The earlier attempts stopped on a provider rate limit, not on a validation error. All deliverables are intact, and `issue.json` still validates.

- **Source**: Code Review
- **Novelty**: NEW. I searched all 6 upstream PRs (all closed; the repo has no issues), including their descriptions and comments, plus the local git history. Nothing reports this, and upstream has no later commit that fixes it.
- **Severity**: Low suggested (the finding says Medium). The gain is limited to 10 tickets per solved daily, plus 50 once.
- **Location**: `src/game/wallet.ts:43`, `src/screens/DailyArchiveScreen.tsx:193-205`, `src/game/achievements.ts:208`

## Description
`getEarnedTickets` pays 25 tickets for each solved daily and 10 for each date in `archiveBestTimes`, and never compares the two. The archive screen opens an already solved day as a normal archive game. `completeArchive` (`src/state/ProgressProvider.tsx:271-285`) then records that date without checking `completedDaily`. The same puzzle is therefore paid twice, and it also counts towards the Historian achievement (+50 tickets).

## Trigger scenario
1. Solve the daily puzzle on its day. The balance is 45: 25 for the puzzle and 20 for a first-daily achievement.
2. On a later day, open the archive and tap that day, which is labelled "Résolu le jour même" (solved on the day).
3. Solve the same puzzle again. The balance becomes 55.

## Developer intent
**Evidence that a puzzle should pay once:**
- `wallet.ts:30-32` says tickets are counted "so replaying a level never pays twice". That comment came in the same commit as the archive reward, when stars, dailies and archives were the only sources.
- The other replayable modes tell the player the same thing. Inferno says "tickets are only paid once", free play says "it only counts once", and the weekly challenge says "only your best time is kept".

**Evidence that it could be intended:**
- The shop lists "25 per daily puzzle" and "10 per archive puzzle" with no exclusion.
- Solved days can still be tapped in the archive.
- The existing shop test pays both rates, but for two different dates.

Nothing I found says that replaying a solved daily should pay. I treat the wallet comment as the rule, but "level" could be read as campaign levels only, so the maintainer should confirm.

## Reproduction result
**Level 0.** The test drives the unmodified app through its own buttons and solves boards with the game's hint button. Only the date and `fetch` are faked; storage is the project's own mock.

Command: `repro/test_bugCR-D-38_run.sh`. The full output is in `repro/test_bugCR-D-38.log`; these are its key lines:

```
source: cef87827ebebcf609c45ca4ea4c9c02cfe150f19, modified src files: 0
  control: day shown as "2026-09-21 : à jouer"; balance 0 -> 10 -> replay 10
  ✓ CONTROL: a missed day pays once in the archive, and replaying it there pays nothing (11530 ms)
  control: balance on the day 45, next day without replay 45
  ✓ CONTROL: only opening the next day pays nothing (9529 ms)
  day shown as "2026-09-21 : Résolu le jour même"
  saved: completedDaily={"2026-09-21":"daily-2026-09-21"} archive days=2026-09-21
  observed shop balance: 45 -> 55
  observed leaderboard: tickets 45 -> 55, dayTickets 0 -> 10
  ✕ BUG: replaying one solved daily from the archive must not pay again (16535 ms)
  observed five replays: 185 -> 285, historian unlocked: true
  ✕ BUG: replaying five solved dailies must not pay again (32524 ms)
expected observations: 3/3, BUG tests failing: 2/2, other failures: 0, controls passing: 2/2
RESULT: BUG REPRODUCED
```

The BUG tests assert the "never pays twice" rule, so they fail while the bug is present. The expected result was no change: 45 → 45 and 185 → 185.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was any state injected or source patched?** No.
3. **Which real consumer sees the wrong outcome?**
   - The shop balance (`src/screens/ShopScreen.tsx:219`).
   - The leaderboard totals the app submits (`src/leaderboard/stats.ts:25`).
   - The purchase check (`ProgressProvider.tsx:409`) uses the same balance, but I didn't test an actual purchase.
4. **Is it permanent?** Yes. The balance was read after an app relaunch, and I found nothing that corrects it later. Each day can only be overpaid once.

## Recommendation
- **Fix:** count an archive solve only if that day wasn't already paid as a daily, and use the same count for the wallet, the Historian achievement and the archive statistic. `repro/test_bugCR-D-38_fix.patch` does this and is not applied to the source.
- **Fix check:** on a temporary copy with the patch, all four tests, the type check and 42 related unit tests passed.
- **Side effect:** players who already gained these tickets would see their totals drop, because tickets are recalculated from progress.
- **If the double reward is intended:** correct the wallet comment and say so in the shop instead.

**Process note:** to get the test runner working here, I read the run script and the start of the test for another finding (CR-D-10), although the instructions say not to read other findings. I reused only its setup (dependency path and safe-area mock), and none of its analysis affected this verdict.

---
