# CR-D-31: A player outside the first 50 is always shown as number 51

- **Source**: Code Review
- **Novelty**: NEW. I checked all 6 upstream PRs (all merged; there are no issues), PR and issue comments, `main` up to `e2d8cde` and the side branches. None reports or fixes this. The branch `claude/youthful-dirac-8n4qj6` holds this Specular run's own output, so I did not count it as a prior report, and I did not open its contents.
- **Severity**: Low suggested (filed as Medium). The number shown is wrong, but no progress is lost, and it needs more than 51 named players on a board.
- **Location**: `src/screens/LeaderboardScreen.tsx:138-139` (rank from list position), `src/screens/LeaderboardScreen.tsx:49-55` (`withOwnEntry`)

## Description
The leaderboard fetches only the top 50 rows, with no rank and no total (`src/leaderboard/api.ts:180-181`, `perPage=50`, `skipTotal=1`). `withOwnEntry` adds the player's own row to that list, and the screen shows `index + 1` as the rank.

A player below the fetched rows is therefore always the 51st item and is shown as "51". Nothing marks that number as a placeholder: it sits directly under "50", and the accessibility label says the same.

The finding's title is slightly too broad: 51 is correct when the real rank is exactly 51. It is wrong from rank 52 down.

## Trigger scenario
1. More than 51 named players are on a board.
2. A new player opens the app, skips the tutorial, opens the leaderboard and picks a name.
3. Their row reads "51", whatever their real rank is.
4. It still reads "51" after the server has stored their record and the board is reopened. It stays there as they climb, until they really reach 51st.

## Developer intent
- **Purpose of the own row:** the comment at `LeaderboardScreen.tsx:45-48` and commit `2cbbbd9` say it is there so that "a score just won shows at once". That is about a fresh score, not the rank.
- **Docs and tests:** `docs/leaderboard-api.md` documents the 50-row request but says nothing about ranks beyond it. The existing `withOwnEntry` test uses only short boards.
- **Expected scale:** the docs say "Fine for playing among friends". That makes 52 or more players less likely, but does not make the number right.

## Reproduction result
**PASS (bug triggered) at Level 0.** No state was injected and no app source was changed. The server was a stock PocketBase v0.40.6 with the documented collection, in a network namespace that cannot reach production.

Command: `repro/test_bugCR-D-31_run.sh <worktree>` (23 s, exit 0). Full output is in `repro/test_bugCR-D-31.log`.

**Part A: the unmodified web build in Chrome.** Excerpt; the levels, tickets and today boards gave the same ranks as stars in every case.
```
30 other players. On first opening the row reads "31. Bruno (toi), 0" (31 rows)
  stars      shown "31. Bruno (toi), 0" badge 31  real rank 31  right
50 other players. On first opening the row reads "51. Bruno (toi), 0" (51 rows)
  stars      shown "51. Bruno (toi), 0" badge 51  real rank 51  right
60 other players. On first opening the row reads "51. Bruno (toi), 0" (51 rows)
  stars      shown "51. Bruno (toi), 0" badge 51  real rank 61  WRONG
120 other players. On first opening the row reads "51. Bruno (toi), 0" (51 rows)
  stars      shown "51. Bruno (toi), 0" badge 51  real rank 121  WRONG
200 other players. On first opening the row reads "51. Bruno (toi), 0" (51 rows)
  stars      shown "51. Bruno (toi), 0" badge 51  real rank 201  WRONG
```

**Part B: the real provider, sync, API client and screen in Jest.** The player climbs past 120 others through `completeCampaign`:
```
[CR-D-31]   0 stars  shown "51. Bruno (toi), 0"  real rank 121  WRONG
[CR-D-31]  63 stars  shown "51. Bruno (toi), 63"  real rank 90  WRONG
[CR-D-31] 135 stars  shown "51. Bruno (toi), 135"  real rank 54  WRONG
[CR-D-31] 139 stars  shown "51. Bruno (toi), 139"  real rank 52  WRONG
[CR-D-31] 141 stars  shown "51. Bruno (toi), 141"  real rank 51  right
[CR-D-31] 183 stars  shown "30. Bruno (toi), 183"  real rank 30  right
CR-D-31 PART B: BUG REPRODUCED
RESULT: CR-D-31 REPRODUCED in all jobs
```
The Jest test asserts the correct rank, so Jest itself reports one failed test on the current code, as intended.

The "real rank" is 1 plus the number of server records with a strictly higher value. The totals never tie, so it is unambiguous. Screenshots are in `confirmation/CR-D-31/shots/`.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Level 2 or 3 pre-condition:** not applicable, neither was used. The other players were created with the app's own PATCH-then-POST requests.
3. **Who observes the wrong outcome?** The player, in the rank badge (`src/screens/LeaderboardScreen.tsx:158`) and the accessibility label (`src/screens/LeaderboardScreen.tsx:143-147`).
4. **Permanent or masked?** It persists: it is still wrong after the score is stored and the board is reopened. No other code corrects it; it is right only once the player really reaches 51st or better.

## Recommendation
- **Full fix:** when the board comes back full and the player's row falls after the fetched rows, ask the server for the real rank. Request `filter=(stars>N)&perPage=1&fields=id` without `skipTotal`, and show `totalItems + 1`. For today's board, add the day to the filter. The reproduction uses this same query without logging in, so it works under the documented server rules.
- **Smaller fix:** show "50+" or "–" instead of a number in that case, with a gap above the row.
- **Test to add:** a full 50-row board with the player below it.

I have not written or tested either fix.

---
