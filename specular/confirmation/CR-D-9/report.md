# CR-D-9: An older copy of a transferred save overwrites the newer leaderboard record

- **Source**: Code Review
- **Novelty**: NEW. A read-only search of upstream issues, PRs #1–#6, comments, `main` commits and unmerged branches on 2026-12-26 found no report or fix. The branch `claude/youthful-dirac-8n4qj6` holds this same Specular run's output, so I did not count it as an earlier report and did not open its findings.
- **Location**: `src/leaderboard/LeaderboardSync.tsx:46` (also `src/state/ProgressProvider.tsx:520` and `src/leaderboard/api.ts:127`)

## Description

Importing a save also imports its `playerId`, so the exporting and importing copies of the game share one leaderboard record. `LeaderboardSync` forgets what it sent each time the game starts, so it sends its totals 2 s after launch even if nothing changed. `submitScore` overwrites the record without comparing totals. Opening the older copy is therefore enough to replace the newer record with lower totals.

The importing copy's former record also stays on the board as a duplicate. The game never writes to that id again, and only the server admin can delete records.

## Trigger scenario

1. Alex plays on copy A with a leaderboard name set, then exports the save.
2. Alex imports the code on copy B and wins more levels. The record now shows the newer totals.
3. Alex opens copy A and touches nothing. About 2 s later, copy A sends its old totals.

**Condition:** this needs two copies of the game with separate saves, such as phone and website. Each copy runs only once, so it does not need two instances on one device.

## Developer intent

- **Two copies are the purpose of the feature.** The settings text says "Move your game to another copy of it (artifact, website, phone) with a code." Nothing tells the player to stop using the first copy.
- **The behaviour contradicts the docs.** `docs/leaderboard-api.md:4-5` says the record is "replaced whenever the player's totals or name change". Here copy A's totals did not change. `api.ts:7-8` says the record holds "the player's latest name and totals".
- **The shared record is never discussed.** Commit `6dad155` covers only imports from before the leaderboard existed, and no test covers two copies sharing an id.

## Reproduction result

**PASS at Level 0.** The unmodified web build ran in Chromium against a real local PocketBase set up as the docs describe. Three separate browser profiles stood for copy A, copy B and another player, Sam. Everything was done with clicks, drags and typing. The network was loopback-only, so the live leaderboard could not be reached.

Command: `repro/test_bugCR-D-9_run.sh bug control fixed` (58 s; full output in `repro/test_bugCR-D-9.log`)

```
source: cef8782, changes to src: 0
[  21.7s]      shared record kgdt8iejr0jwges: {"name":"Alex","stars":18,"levels":6,"tickets":200,"dayTickets":200}
[  21.8s]      Sam's leaderboard screen: ["1. Alex, 18","2. Sam (you), 12","3. Alex, 6"]
[  21.8s] --- Alex opens copy A and touches nothing
[  24.0s]      copy A sends PATCH kgdt8iejr0jwges {"stars":3,"levels":1,"tickets":50,"dayTickets":50} (2.2 s after launch)
[  26.9s]      shared record kgdt8iejr0jwges: {"name":"Alex","stars":3,"levels":1,"tickets":50,"dayTickets":50}
[  27.0s]      Sam's leaderboard screen: ["1. Sam (you), 12","2. Alex, 6","3. Alex, 3"]
[  27.0s] --- Copy B stays open for 20 s; Alex reads the leaderboard there
[  47.1s]      copy B's leaderboard screen: ["1. Alex (you), 18","2. Sam, 12","3. Alex, 6"]
[  47.1s]      shared record kgdt8iejr0jwges: {"name":"Alex","stars":3,"levels":1,"tickets":50,"dayTickets":50}; copy B sent 0 update(s) since
[  52.2s]      after copy B restarts: {"name":"Alex","stars":18,"levels":6,"tickets":200,"dayTickets":200}
[  57.4s]      after copy A opens again: {"name":"Alex","stars":3,"levels":1,"tickets":50,"dayTickets":50}
[  57.4s] BUG TRIGGERED
```

- **Failure shown:** the lines at 24.0 s to 27.0 s. Alex drops from 18 stars and rank 1 to 3 stars and rank 3 on Sam's screen.
- **Expected:** the record stays at 18 stars.
- **Control:** with the same steps but copy A left closed, the record stayed at 18 stars.
- **Duplicate record:** the "Alex, 6" row is copy B's former record, still listed at the end of all runs.

### Checklist

1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected state?** None.
3. **Who sees the wrong result?** Any other player, on the leaderboard screen (`src/screens/LeaderboardScreen.tsx:109`, `fetchLeaderboard`).
4. **Is it permanent or masked?**
   - Nothing repairs it on its own: copy B sent nothing while it stayed open.
   - The record recovers only when the player restarts copy B or changes its totals or name. Opening copy A then lowers it again.
   - Copy B still shows 18 to its owner, which hides the problem from them.
   - The duplicate record is permanent for the game.

## Recommendation

- **Never lower the totals.** They only grow within one game, so `submitScore` can read the record first and keep the higher value for each total. `repro/test_bugCR-D-9_fix.patch` does this. With it, the same steps kept the record at 18 stars and the typecheck passed.
- **Limits of the patch:**
  - The unit test "updates the player record under its fixed id" fails with it, because it expects exactly one request per save. That test needs updating.
  - Two copies sending at the same moment could still collide.
  - An older copy can still restore an old name.
  - Deliberately going back to an older save would no longer lower the record.
- **Duplicate record:** the patch does not fix this. On import, the game could hide the old record, for example by blanking its name, since the board skips rows without one. The server must accept an empty name for that; I did not test it.
- **Severity:** Medium is reasonable, at the low end. Only the online leaderboard is wrong, and both local saves stay intact.

`investigation.md` and `issue.json` are in the finding's work folder, and `issue.json` passed validation.

---
