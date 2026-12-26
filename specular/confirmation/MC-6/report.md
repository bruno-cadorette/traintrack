# MC-6: A free board is counted and paid again when boards alternate

- **Source**: MC (`spec/output/MC_hunt_s1_free_twice_bfs.out`, invariant `FreeBoardCountedOnce`)
- **Novelty**: NEW. I searched the upstream tracker and history read-only. It holds six merged PRs (#1 to #6) and no issues or comments, and nothing there mentions this. Three unmerged branches still have the same check.
- **Severity**: Medium
- **Location**: `src/state/ProgressProvider.tsx:331` (in `completeFree`, lines 326-343)

## Description
`completeFree` skips the count only when the board is `freeLastSolvedId`, the single last board solved. Solving any other free board overwrites that id, so an earlier board becomes payable again. Each extra count adds 1 to `freeSolves`, and 5 tickets if the board is 6×6 or larger.

## Trigger scenario
1. Solve free board A. On its result card, press "Changer les réglages" (change settings). React Navigation 7 pushes a new settings screen, so A's game stays open underneath.
2. Start and solve board B.
3. Go back to A with the on-screen back buttons.
4. Reset A from its settings and solve it again. It is counted and paid a second time.

This can be repeated, but each extra payment needs another free board solved in between. A 4×4 board is enough: it pays nothing itself. The game's hint button can solve every board, and hints cost nothing in free play.

The order of actions matches the counterexample. The test only adds one more settings screen, because B's result card covers its back button.

## Developer intent
The code and the game text both promise the opposite behavior:
- **`ProgressProvider.tsx:81`**: "Counts a solved free play board once, whatever the number of replays."
- **`GameScreen.tsx:174-175`**: "a free board solved again after a restart counts once."
- **`wallet.ts:29-33`**: "replaying a level never pays twice".
- **Text shown to players (`locale.ts:700`)**: "Trip already completed: it only counts once."

The existing test, "counts each solved board once", only covers an immediate replay.

## Reproduction result
**PASS at Level 0**: the bug was triggered with button presses only. The test runs the whole `<App/>` with real navigation, provider, storage queue and leaderboard sync. Only `fetch`, device modules and the safe-area insets are mocked. The starting save has the tutorial and ground introductions already seen and a player name set.

Command: `repro/test_bugMC-6_run.sh` (about 30 s). The tests assert the promised behavior, so they fail while the bug is present.

```
1. solved A=free-6x6-t-0vnkn0
    stored freeSolves={"6x6":1} last=free-6x6-t-0vnkn0 earnedTickets=5 leaderboard={... "tickets":5,"dayTickets":5}
2. solved B=free-6x6-t-r6o8ik
    stored freeSolves={"6x6":2} last=free-6x6-t-r6o8ik earnedTickets=10 leaderboard={... "tickets":10,"dayTickets":10}
   back three times, stack: Home > FreePlay > Game(free-6x6-t-0vnkn0)
3. reset A, solved A again
    stored freeSolves={"6x6":3} last=free-6x6-t-0vnkn0 earnedTickets=15 leaderboard={... "tickets":15,"dayTickets":15}
   card shown: Trajet terminé ! +5 tickets.
4. control: reset A, solved A a third time at once
    stored freeSolves={"6x6":3} last=free-6x6-t-0vnkn0 earnedTickets=15 leaderboard={... "tickets":15,"dayTickets":15}
RESULT: 2 boards solved, 3 counted, 5 extra tickets
    Expected: 2
    Received: 3
```

A second test alternates one 6×6 board with 4×4 boards for three rounds, then closes and reopens the app:

```
4. app reopened from storage
    stored freeSolves={"6x6":4,"4x4":3} last=free-6x6-t-6gbk09 earnedTickets=20 leaderboard={... "tickets":20,"dayTickets":20}
   numbers on the shop screen (balance first): 20
RESULT: 1 paying board solved, 4 paid, 20 tickets instead of 5
    Expected: 5
    Received: 20
```

The real web build in Chrome behaves the same way (`repro/test_bugMC-6_browser.mjs`, with a stubbed leaderboard):

```
1. solved A: freeSolves={"6x6":1} last=free-6x6-t-1p2tww
2. solved B: freeSolves={"6x6":2} last=free-6x6-t-zm6xz7
3. back to A, reset, solved again: freeSolves={"6x6":3} last=free-6x6-t-1p2tww
tickets sent to the leaderboard stub: 0, 5, 10, 15
RESULT: 2 boards solved, 3 counted
```

The bug shows at step 3: the total should stay at 2 boards and 10 tickets. Step 4 shows that an immediate replay is correctly not counted, so the cause is the board solved in between.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** None. Levels 2 and 3 were not used.
3. **Which real consumer sees a wrong result?**
   - The shop balance (`src/screens/ShopScreen.tsx:219`) showed 20 instead of 5.
   - The leaderboard submission (`src/leaderboard/LeaderboardSync.tsx:52`) sent the inflated total.
   - `buyCosmetic` (`ProgressProvider.tsx:409`) checks the same balance, but I did not run a purchase.
4. **Is it permanent?** Yes. The count is stored and survives an app restart, and nothing corrects it later.

## Recommendation
I have not tested a fix.
- **Store more than one solved id:** save a capped list of recently solved free board ids in the progress document, and skip the count when the board is in it. `freeLastSolvedId` can stay, since it also sets the default settings on the free play screen.
- **Do not keep the list only in memory:** resetting A also saves it as the current draft. From reading the code, A could then be resumed and paid again after an app restart.
- **Use the same list in `GameScreen.tsx:182`** (`freeAlreadySolved`), so the result card's message matches what was paid.
- **Add a test** for the order A, B, A.

---
