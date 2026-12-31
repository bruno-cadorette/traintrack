# CR-2: sessions that share a draft slot (e2d8cde → ed7b97c)

Evidence record. Line numbers are those of ed7b97c.

## Code audit

- One draft slot per mode: `dailyDraft`, `archiveDraft`, `weeklyDraft`, `hellDraft`, `freeDraft`; campaign keeps one per level.
- The update closes a game on the way to its menu: `popToTop`/`popTo` in `GameScreen.tsx:428-453`, `TutorialScreen.tsx:172-181`, `DailySummaryScreen.tsx:467,567`.
- Guards in `ProgressProvider.tsx`: an older daily does not replace today's (`:390`); an untouched board does not replace another started game (`keepsDraft`, `:179`; used by archive, weekly and hell). `saveFreeDraft` (`:469`) has no guard.
- Guards in `useGame.ts`: a board already won is not saved on a move (`:409`) or on leaving; on return, a board played elsewhere is loaded again (`:219-230`).
- Navigator (installed `@react-navigation/routers` 7.6.4, `core` 7.22.1): a screen's `navigation.replace/popTo/goBack` carries `source` but no `target`. `StackRouter` uses `source` only when `target` is set, so these calls act on the screen on top, not on the caller.
- `NativeStackView.native.tsx:552-556`: on the current architecture (Fabric) the screen just below the focused one is not frozen, so a covered game still finishes its train run, then navigates (`GameScreen.tsx:240`) or opens its result dialog.

## Reachability

1. Win a game. While the train runs, open Help, then the tutorial (or tap the achievement banner).
2. The train arrives under that screen. The daily calls `replace('DailySummary')`; the other modes show their dialog, whose buttons call `replace` or `popTo`.
3. The call replaces the covering screen. The solved game stays mounted below.
4. "Replay", "One more" or the menu then opens another game of the same slot above it.

Exhaustive search with the real `StackRouter` over all 47 navigation calls: 11,901 states (up to 7 screens), 26 kinds of shared slot, none over a game that is not won. A double touch during a transition adds pairs whose lower game is not won: two sessions of a daily, or two archive days.

## Developer knowledge

- `GameScreen.tsx` comment: "Going back closes this game: left open under the menu, it would come back later with an old board and save it over a newer one." The leftover game is therefore not intended.
- `useGame.ts:410`: "Moves on a board already won, such as an undo, are not a game under way."
- `ProgressProvider.tsx`: "Free play keeps one board under way, replaced by the next one started."
- Existing tests check that `popTo`/`popToTop` are called, with a mocked navigation; none covers a game that is covered.

## Known status

- GitHub (read-only REST): no issue on the repository; pull requests 1 to 8, titles read, none describes this mechanism.
- Prior records (`specular findings lookup`): MC-1, "A game screen left in the stack overwrites the newer draft of its mode", has the same symptom. Its cause, `navigate()` pushing a menu over a mounted game, is removed by this update. The cause here is `replace`/`popTo` acting on the top screen.
