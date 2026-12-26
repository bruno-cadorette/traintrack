# MC-11: A setting changed while the save is loading is undone without a message

- **Source**: MC (`spec/output/MC_hunt_s4_early_ui_bfs.out`, `HydrationKeepsCommits` violated at state 4)
- **Novelty**: NEW. The repository has 0 issues and 6 merged PRs, with no PR or issue comments. I also compared every branch with `main`; nothing reports or fixes this.
- **Location**: `src/state/ProgressProvider.tsx:139` (also `:157-159` and `src/screens/HomeScreen.tsx:371-406`)
- **Severity**: I suggest **Low** instead of Medium. The window is rare, only settings are exposed, and the player can redo the change.
- **Reproduction test**: `repro/test_bugMC-11_change_while_loading.test.tsx`, level 1 (timing help only)

## Description
`hydrateProgress` replaces the shared document with the loaded one and ignores any change made before that. During loading, `commit` updates the screen, returns `false` and sets no error. The settings dialog drops that result.

The player sees the setting change and then change back. It is never stored, and no message appears.

**What can be lost:** I ran sound, vibration, theme, language and player name, and all were lost. The other settings use the same code.

**What is safe:**
- Game moves wait for loading to finish (`useGame.ts:105`).
- The shop shows 0 tickets during loading, so nothing can be bought.
- A save import does tell the player that it was not stored.

## Trigger scenario
1. The app is running on Android and the player changes the phone's font size, display size or language. Android recreates the activity, but the process stays alive.
2. The app starts loading again, and the splash screen is not held a second time. The menu is usable while the save loads.
3. The storage read is slow. The player opens the settings and flips a switch before it finishes.
4. The save arrives and the switch goes back.

| Case | Can a change be lost? | Basis |
|---|---|---|
| Cold start | No, the splash screen covers the menu | Tested with a simulated splash screen |
| Android activity recreated | **Yes**, if the read outlasts the taps | Simulated; the Android steps come from library source, **not from a device** |
| Web | No loss in 20 launches | Real Chrome, up to 20x slower CPU |

On the web, the loading menu was in the page for 16–26 ms at normal speed. Clicks did land in that window, but the read is synchronous, so loading ends before the next click.

## Developer intent
- `ARCHITECTURE.md` section 8 says to show a change at once and then save it. It also says to report a failed read or write without claiming that the game was saved.
- The splash screen commit (f4523e1) aims to avoid showing an empty menu; it doesn't mention protecting changes.
- The play buttons are disabled while loading, but the tiles are not.
- No existing test covers a change made during loading.

## Reproduction result
**PASS (bug triggered).** All 13 tests pass on unmodified source.

Command: `repro/test_bugMC-11_run.sh <checkout> <node_modules>`

```
### LEVEL 1 activity recreated, read takes 1500 ms: THE CHANGE IS LOST
    --- activity recreated in the living process ---
    t=  300 ms  tap "Configuration"
    t=  700 ms  tap "Effets sonores"
    t=  700 ms  switch on screen: OFF  (the player sees the change)
    t= 1700 ms  save loaded; switch on screen: ON, warning shown: false
    t=11700 ms  stored soundEnabled: true; writes that carried the change: 0
    t= 1000 ms  tap "Configuration"
    next launch: switch on screen: ON
    BUG: the change was shown, then undone; never written; no message
```

The lines at 1700 ms and 11700 ms show the bug. The expected result is that the switch stays OFF, or that a message appears.

- **Level 0:** nothing was lost with a normal read, either in the test or in Chrome.
- **Control:** a refused write does show the warning, so the test can detect one.
- **How slow the read must be:** with the switch tapped at 700 ms, a 699 ms read keeps the change and a 701 ms read loses it. The 700 ms pace is my assumption. A normal read should be much faster, but I had no device to measure one.
- **Match with the counterexample:** same order (`HydrateRead`, `SetPreference`, `HydrateApply`), same invariant and same code.

**Checklist**
1. **Level 0 or 1 alone?** Yes, level 1. Only the storage answer is delayed; the taps go through the app's own buttons.
2. **Injected state?** None. The recreated activity is simulated by unmounting and mounting the app in the same JavaScript runtime. React Native does the same in `ReactDelegate.kt:164-175`.
3. **Who sees the wrong result?** The player, in the settings dialog (`src/components/SettingsDialog.tsx:245`), and again at the next launch.
4. **Permanent or masked?** Permanent: still wrong 10 s later and after a relaunch. The splash screen masks it only on a cold start, because its flag is never set again in the same process (`SplashScreenManager.kt:17, 101`).

## Recommendation
I have not tested either fix.
- **Simplest:** disable the four tiles and the trophy button while `progress.isLoading`, like the play buttons. `MenuTile` needs a `disabled` prop for this.
- **More robust:** keep changes made during loading and reapply them to the loaded document. This also protects any screen added later.

The evidence is in `confirmation/MC-11/investigation.md`. `confirmation/MC-11/issue.json` passes `specular findings validate`.

---
