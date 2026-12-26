# MC-21: Time away from the app counts as play time

- **Source**: MC (`spec/output/MC_hunt_s8_time_long_bfs.out`, invariant `NoTimeTooLong`)
- **Novelty**: NEW. The upstream repository has no issues, and none of its six merged pull requests is about the timer. No later commit or unmerged branch adds a pause. One branch, `claude/youthful-dirac-8n4qj6`, holds this run's own exported output, so I did not count it as a prior report or open its findings.
- **Severity**: Medium
- **Location**: `src/game/useGame.ts:109` (virtual start) and `src/game/useGame.ts:156` (`elapsedNow`)
- **Reproduction test**: `repro/test_bugMC-21_away_counts_as_play.mjs` (Level 0) and `repro/test_bugMC-21_away_counts_as_play.test.tsx` (Level 1)

## Description

`useGame` measures play time as `Date.now()` minus a virtual start. That start is set when the board opens and changes only on restart. Nothing pauses it while the app is in the background or another screen covers the board.

If the player comes back to the same mounted board and solves it, the whole absence is recorded as play time. A weekly best time can be hours too long, and a campaign level solved quickly loses its under-target star.

## Trigger scenario

1. Open the weekly challenge or a campaign level and lay some rails.
2. Send the app to the background or switch browser tab. Choosing Help, then "Revoir le tutoriel", also works, because it opens the tutorial over the mounted board.
3. Come back and finish the board.

This matches counterexample states 6–11: `OpenWeekly`, `InitSession`, `GoAway`, `Tick`, `Resume`, `Move`. The app process must survive the absence. After a kill, or after leaving with the game's Back button, the time away is not counted.

## Developer intent

The code says only play time should count:
- **`useGame.ts:119`:** "Left for days, a weekly board counts only the time actually spent on it."
- **`useGame.ts:84`:** the campaign start is "now minus the play time already saved".
- **Existing tests:** two are named "awards campaign stars from the play time and hint use" and "times the weekly challenge by play time…". Neither covers an absence on a mounted board.

Daily and archive games count wall time on purpose and are not part of this finding.

## Reproduction result

**PASS (bug triggered) at Level 0.** The command was `bash repro/test_bugMC-21_run.sh <checkout>`, and the full output is in `repro/test_bugMC-21.log`.

**Real browser, real clock.** This is the unmodified web export in Chrome with 50 s away:

```
checkout cef8782, modified source files: 0
[campaign / back] on the board 4.4 s, away 50.0 s
  result dialog: 3 étoiles sur 3 | ✓ En moins de 00:47 | Temps : 1 s
  stored after a reload: campaignStars["campaign-01"] = 3
[campaign / tab] on the board 2.7 s, away 50.0 s
  game timer before / after the absence: Temps écoulé : 00:01 / Temps écoulé : 00:51
  result dialog: 2 étoiles sur 3 | ✗ En moins de 00:47 | Temps : 51 s
  stored after a reload: campaignStars["campaign-01"] = 2
[weekly / back] on the board 7.6 s, away 50.0 s
  stored after a reload: weeklyBestTimes = 4694 ms; home screen: "Temps : 00:04"
[weekly / tab] on the board 5.8 s, away 50.0 s
  stored after a reload: weeklyBestTimes = 54887 ms; home screen: "Temps : 00:54"
[weekly / tutorial] on the board 7.6 s, away 51.0 s
  stored after a reload: weeklyBestTimes = 57657 ms; home screen: "Temps : 00:57"
MC-21 TRIGGERED: time away was recorded as play time
```

The `back` rows are controls: the same absence, taken through the game's Back button, is not counted.

**Native code path.** This runs the whole `App.tsx` with 30 s of play around a simulated 8 h absence:

```
[weekly   / killed] weeklyBestTimes["2026-W45"] = 30200 ms
[weekly   / background] weeklyBestTimes["2026-W45"] = 28830160 ms
[campaign / killed] campaignStars["campaign-01"] = 3
[campaign / background] campaignStars["campaign-01"] = 2
Tests:       2 failed, 3 passed, 5 total
```

The jest assertions state the correct behaviour, so the two failures are the bug. This part simulates the clock and the background events, and calls the board's drag callback directly. I did not run it on a physical phone.

### Checklist

1. **Did Level 0 or Level 1 alone trigger it?** Yes, Level 0: mouse input, tab switching and a real clock.
2. **Was state injected or source patched?** No.
3. **Which real consumer sees a wrong outcome?**
   - The home screen shows the inflated weekly time (`src/screens/HomeScreen.tsx:139`).
   - The result dialog marks the target as missed (`src/game/components/GameDialogs.tsx:115`).
   - From reading the code only, the lost star also means 10 fewer tickets (`src/game/wallet.ts:45`) and one fewer leaderboard star (`src/leaderboard/stats.ts:22`).
4. **Is the bad state permanent?** Yes, unless the player acts. It is stored and survives a reload, and no mechanism corrects it. Only solving the same board again in a shorter time replaces it.

## Recommendation

Pause the clock while the board is not in front of the player, for campaign, weekly, free and hell games.

`repro/test_bugMC-21_fix.patch` does this for the background case by moving the virtual start forward by the length of the absence. In a separate copy, all four 8 h cases passed with it, as did the existing `useGame` and `GameScreen` tests and the type check. I did not try the patch in the browser.

The patch does not cover the tutorial opened over a board. That case also needs a pause when the game screen loses navigation focus.

The evidence record is in `confirmation/MC-21/investigation.md`. `issue.json` passed `specular findings validate`.

---
