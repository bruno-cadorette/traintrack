# MC-3: Completing an older daily erases today's draft

- **Source**: MC (`spec/output/MC_hunt_s2_daily_complete_bfs.out`, invariant `NoCompletionDropsOtherDraft`, 20 states)
- **Novelty**: NEW. I searched the upstream tracker through the REST API: 0 issues and 6 PRs, all merged. No PR title, body or comment mentions this, and no later commit touches the file.
- **Severity**: High as filed. The loss is permanent and silent, but the route to it is narrow, so Medium is also defensible.
- **Location**: `src/state/ProgressProvider.tsx:244`

## Description
`completeDaily` always writes `dailyDraft: null`. The app keeps one daily draft slot for all dates, so finishing an older daily also deletes a draft that belongs to today. `completeArchive`, `completeWeekly`, `completeFree` and `completeHell` all compare the draft with the finished board first.

## Trigger scenario
1. At 23:50, open the daily of 2 November and draw half of it.
2. Choose Help > "Revoir le tutoriel", finish the tutorial, then tap "Retour au menu". This pushes a second Home (`TutorialScreen.tsx:178`), so the old board stays mounted.
3. After midnight, open the daily of 3 November from that menu and draw half of it.
4. Press Android's back button three times to return to the board of 2 November.
5. Finish that board in one stroke. The draft of 3 November is gone.

The last stroke must solve the old board. From the code, a partial move there would overwrite the slot through `saveDailyDraft` instead, which is a different mechanism.

## Developer intent
- `ARCHITECTURE.md:222` says to record the success and remove "le brouillon correspondant" (the corresponding draft). The code removes any draft.
- `ARCHITECTURE.md:208` lets a new date's daily replace the old draft. Here the opposite happens.
- Line 244 dates from the initial commit. The compare-first form arrived later, with the archives (`0f31d61`).
- I found no comment or test that defends the current behaviour.

## Reproduction result
**Bug triggered at Level 0, on the first attempt.** The test runs the real `<App />` from an empty device, using only taps, finger strokes, the back button and the clock. It injects no state and changes no source. Storage, sound and notifications use the project's own test mocks, and network calls are blocked.

Command: `bash repro/test_bugMC-3_old_daily_erases_today.sh` (exit 1 means the bug was seen)

```
checkout: cef8782, changed app files:
[after midnight, half of day 2 drawn]
   screens: Home > Game(2026-11-02) > Tutorial > Home > Game(2026-11-03)
   stored:  dailyDraft={date 2026-11-03, rails 9, startedAt 00:05:00} completedDaily=[]
   menu says about day 2: En cours
[day 1 finished in one stroke]
   screens: Home > Game(2026-11-02)
   stored:  dailyDraft=null completedDaily=["2026-11-02"]
[app restarted, day 2 opened again]
   screens: Home > Game(2026-11-03)
   stored:  dailyDraft=null completedDaily=["2026-11-02"]
   menu says about day 2: À jouer; board opens at "Temps écoulé : 00:00"
   expected dailyDraft: 2026-11-03, rails 9
  ✓ control: going back to the old board without finishing it keeps the draft of today
  ✕ MC-3: finishing the old board keeps the draft of today
```

- **Lines that show the bug:** `dailyDraft=null` right after day 1 is finished, then "À jouer" and `00:00` for a puzzle that was half drawn.
- **Expected:** the draft of 3 November stays stored, the menu says "En cours", and the timer continues.
- **Match with the counterexample:** same order of actions and same code site. The test adds a first partial stroke on day 1, as in `traces/old_daily_completes.ndjson`, and one more Back for the tutorial screen.
- **Fix control:** with the compare-first change in a scratch copy, the same test passes. The menu says "En cours" and the board reopens at `05:00`. The typecheck and 6 related test files (52 tests) also pass there; I did not run the full suite.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Injected pre-condition?** Not applicable, nothing was injected.
3. **Which real consumer sees the wrong outcome?** Two do:
   - The menu badge, at `src/screens/HomeScreen.tsx:117` and `:121`.
   - The game session start, at `src/game/useGame.ts:134` and `:137`, which opens an empty board with a new start time.
4. **Is the bad state permanent?** Yes. The null is written to storage and is still there after the app tree is unmounted and loaded again from storage. Nothing else holds the lost grid, because its screen was already closed.

## Recommendation
In `completeDaily`, clear the draft only when its date and puzzle match the finished board, as `completeArchive` does. The tested change is in `confirmation/MC-3/fix-control.patch`, and the reproduction can serve as a regression test.

This does not stop a partial move on the old board from overwriting today's draft. Making the tutorial's menu button return to the existing Home would close this route to both problems.

---
