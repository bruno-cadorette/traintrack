# CR-3: Importing a save from a board that is already won records that win in the imported save

- **Source**: Code Review. Model checking of the import scenario found no violation.
- **Novelty**: NEW. I searched all 8 PRs, their comments, the two branches whose names suggested related work, the git history and the previous published results. The closest report is the previous run's MC-4, which is the opposite mechanism: there, the game did not restart after an import. This defect comes from the import counter that fixed MC-4.
- **Status**: REPRODUCED
- **Severity**: Medium. The damage is permanent, but it takes an import from inside a board that has just been won.
- **Location**: `src/game/useGame.ts:454-463`, reached through `src/game/useGame.ts:193-254` and `src/state/ProgressProvider.tsx:637-668`

## Description

An import raises `importCount`, which changes the session key and restarts the open game. The restart effect marks the new session as ready and clears the "already recorded" flag. The new board is only drawn in the next render.

The completion effect runs in the same commit and still sees the old, solved board. It therefore calls `recordCompletion()` on the imported save, using the clock and hint flag that were just reset.

- **False win:** the imported save gains a win it never had, with its tickets. Weekly and archive best times become 0 ms.
- **Lost draft:** the imported save's own draft of that board is deleted, and the next move in the restarted game is not saved.

## Trigger scenario

1. Win a board, then dismiss the result with Android back, or Escape on the web. The won board stays open.
2. In that game, open the settings, choose "Importer", paste a code and confirm "Remplacer".

## Developer intent

- The comment at `useGame.ts:109` says "An imported save starts the open game again, from what that save holds."
- The project's own test, "starts again from the imported save, and writes nothing old into it", only imports from a board with one rail placed, never from a won one.

## Reproduction result

**Level 0**, on unmodified source, in two ways:

- **Whole app in jest:** `repro/test_bugCR-3_run.sh`, using the app's own buttons and an exported code. The test opens the game through the app's navigation object and answers the system alert itself.
- **Real web build in Chromium:** `repro/test_bugCR-3_web_run.sh`, using real clicks, keys and `localStorage`, with a local leaderboard stub.

App test, new version (excerpt):
```
[CR-3] campaign level 1, import from the won board
[CR-3]     imported save          : completed=[] stars={} tickets=0
[CR-3]     stored after the import: completed=["campaign-01"] stars={"campaign-01":3} tickets=50
[CR-3] weekly challenge, import from the won board
[CR-3]     save before the import : weeklyBestTimes={"2026-W45":41000}
[CR-3]     stored after the import: weeklyBestTimes={"2026-W45":0} tickets=100
[CR-3] archive daily, import from the won board
[CR-3]     stored after the import: archiveBestTimes={"2026-10-20":0} tickets=10
[CR-3] Inferno level 1, import from the won board
[CR-3]     stored after the import: hellCleared=1 tickets=50
[CR-3] free board, import from the won board
[CR-3]     stored after the import: freeSolves={"6x6":1} tickets=5
[CR-3] campaign level 1, imported save has it under way (30 min, hint used)
[CR-3]     draft in the imported save     : true
[CR-3]     draft stored after the import  : false
[CR-3]     draft stored after one more move: false
[CR-3]     after an app restart           : completed=["campaign-01"] stars={"campaign-01":1} draft=false
```

Chromium, new version:
```
[CR-3 web] import from the won board of level 1
[CR-3 web]     before the import      : completed=["campaign-01"] stars={"campaign-01":2} name=
[CR-3 web]     stored after the import: completed=["campaign-01"] stars={"campaign-01":3} name=Zoe
[CR-3 web]     after reloading the page: completed=["campaign-01"] stars={"campaign-01":3} name=Zoe
[CR-3 web]     sent to the leaderboard: name=Zoe stars=3 levels=1 tickets=50
[CR-3 web] CONTROL: same win, import from outside the game
[CR-3 web]     stored after the import: completed=[] stars={} name=Zoe
[CR-3 web]     sent to the leaderboard: name=Zoe stars=0 levels=0 tickets=0
```

The decisive lines are "stored after the import". The imported save was empty, so they should show no win.

| Version | Import from a won board | Controls |
|---|---|---|
| New (`ed7b97c`) | imported save changed in all 5 modes tested | kept |
| Old (`e2d8cde`) | kept | kept |
| New + `repro/test_bugCR-3_fix.patch` | kept | kept |

The old version keeps the save in the same steps, so this update introduced the defect. Daily mode was not tested. It is only exposed while the train is running, because the screen then moves on to the summary.

**Checklist**
1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** Not applicable. No state was injected and no source was patched. The starting save is an ordinary stored document.
3. **Which real consumer sees a wrong outcome?**
   - The stored save, which the app loads again after a restart (`ProgressProvider.tsx`, `read`).
   - `LeaderboardSync.tsx`, which sent 3 stars, 1 level and 50 tickets for a save with no win.
   - The restarted game, which no longer saves its moves (`useGame.ts:409`).
4. **Is the bad state permanent?** Yes. It survives an app restart and a page reload, and nothing removes it. Importing the code again from the home screen repairs the local save. From reading the code, the leaderboard would still keep the wrong totals, because `submitScore` keeps the higher value.

## Recommendation

In the completion effect, ignore a board that is not the current session's: return early when `stateRef.current.grid !== state.grid`, and add `state.grid` to the dependencies. With this patch, all the reproduction cases pass, as do 98 related project tests and the typecheck. A regression test should import from a won board, since the current one doesn't.

**Separate observation, not part of this verdict:** if a player name is typed after the code is pasted and the field never loses focus, an import from inside a game keeps the typed name instead of the imported one. In Chromium the next click takes the focus away, so the imported name is kept. I did not show that a phone can skip that step.

**Records:** `investigation.md` and `issue.json` (validated) are in the CR-3 work directory, and the scripts and logs are in `repro/test_bugCR-3*`.
