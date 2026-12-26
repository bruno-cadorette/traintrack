# MC-11 investigation: a change made while the save is loading is lost

Source: cef8782 (upstream main e2d8cde plus the local leaderboard URL). `src/` unmodified in every run.

## Code audit
- `src/state/ProgressProvider.tsx:134-144` `hydrateProgress` awaits `loadProgress()`, then assigns `progressRef.current = result.document` and `setProgress(result.document)`. It never looks at what the ref holds.
- `:153-159` `commit` changes the ref and the state first, then returns `false` when `canPersistRef` is false. That ref is false until line 141. No error is set on that path.
- Callers drop the result: `src/components/SettingsDialog.tsx:139, 218, 230, 245, 265, 276` (`void progress.set...`).
- `src/screens/HomeScreen.tsx:224, 246, 284, 321, 357` disable the five play buttons while loading. The tiles at `:372-406` and the trophy at `:184-203` are not disabled; `MenuTile` (`src/components/GameMenu.tsx:265`) has no `disabled` prop.

Call chain: Settings tile -> SettingsDialog switch -> `setSoundEnabled` -> `commit` (ref + UI, returns false) -> `hydrateProgress` resumes -> ref + UI replaced.

## What can be lost
Settings only: sound, vibration, language, theme, 3D board, reverse drag, player name (reminders use the same path, not run).
- Games: `useGame.ts:105` waits for `isLoading`, so no move, draft or completion happens in the window.
- Shop: the empty document has 0 tickets, so nothing can be bought.
- Import: `SaveTransfer.tsx:84-87` reads the result and tells the player the save was not stored.

## Reachability per platform
| Case | Menu usable while loading? | Basis |
|---|---|---|
| Android / iOS cold start | No. `SplashGate.tsx:20-22` lifts the splash screen only after loading | Test, plus library source |
| Android, activity recreated in a living process | Yes, for as long as the read takes | Library source and simulation; NOT run on a device |
| Web | Visible for a moment, but no change can be lost | Real Chrome |

Android chain (versions installed for this checkout):
- The Expo template manifest (`expo/template.tgz`) handles `keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths`. Font size, display size (density) and language are not in the list, so changing them recreates the activity. "Don't keep activities" does too. `app.json` does not change this.
- `ReactActivityDelegate.java:206` -> `ReactDelegate.kt:164-175` `unloadApp()` stops the surface. `ReactHostImpl.kt:314, 904` only moves the lifecycle state; the JavaScript instance stays.
- The new activity starts a new surface: a new `ProgressProvider` with `isLoading = true`. `App.tsx:13 holdSplashScreen()` is module code and does not run again.
- `SplashScreenManager.kt` is a process singleton: `keepSplashScreenOnScreen` starts true (`:17`), `hide()` sets it false (`:101`), nothing sets it back. `registerOnActivity` (`:56-72`) then lets the first frame draw at once.

Web: `expo-splash-screen` does nothing there. AsyncStorage 2.2.0 reads `localStorage` synchronously. A click makes React flush the pending load effect, and loading then ends in microtasks, before the next input event.

## Developer knowledge
- `ARCHITECTURE.md:217-218`: load and validate before allowing a game to be resumed; never write an empty initial state before loading ends. The second is respected.
- `ARCHITECTURE.md:219` onwards and `:226`: update the display at once, then save; when a read or write fails, say so, without claiming that the game is saved.
- Commit f4523e1 (splash screen): "L'ecran reste affiche jusqu'a la lecture de la progression [...] plus de menu vide". The stated goal is looks, not protecting changes. The hydration code dates from the first commit 4be3dc0.
- No test covers a change during loading.

## Prior reports
GitHub REST, read-only: 0 issues; 6 PRs, all merged, last on 2026-11-08; no PR or issue comments; every branch compared with main. None reports or fixes this. `ccr-85c2254f-lb8htw` changes ProgressProvider only to remove `setBoard3d`. Novelty: NEW.
