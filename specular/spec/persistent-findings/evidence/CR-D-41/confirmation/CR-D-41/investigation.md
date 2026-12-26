# CR-D-41 investigation (evidence)

Source: code review. Checked at cef8782, React Native 0.86.3, react-native-web 0.21.

## Code
- `src/components/SettingsDialog.tsx:138-140` `saveName` is the only caller of `setPlayerName`. It is wired only to `onBlur` (203) and `onSubmitEditing` (205); `onChangeText` (204) only sets component state.
- Three ways out call `onClose` and nothing else: `onRequestClose` (173), the backdrop (179), Continue (319-323). None of them is inside the ScrollView.
- `SettingsDialog.tsx:142-149`: reopening resets the field to the saved name, so the typed text is gone.
- Callers: `HomeScreen.tsx:417`, `LeaderboardScreen.tsx:229` (opened by the "pick my name" banner, 210-218), `GameScreen.tsx:611`. In all three `onClose` only hides the dialog, and no ancestor is a ScrollView that could blur the field first.
- Consumers of the name: `src/leaderboard/LeaderboardSync.tsx:36-46` (no name, nothing sent) and `src/screens/LeaderboardScreen.tsx:129, 210`.

## Does the platform blur first? (possible masks)
- Android tap: `ReactViewGroup.kt:281-292` returns true without calling super, so a tap outside the field never moves native focus.
- Android Back: the first press closes the keyboard (system IME; React Native has no hook that blurs). The next press only sends `onRequestClose` (`ReactModalHostView.kt:288-319`).
- `Modal.js` `_shouldShowModal`: on Android the content is unmounted in the commit where `visible` becomes false.
- A blur sent while the view is being removed comes too late: the commit disables its event target (`updateMountedFlag.cpp:94-107`, `EventTarget.cpp:27-30`), and React drops events for a detached fiber (tested).
- Taps INSIDE the ScrollView while the keyboard is open do blur the field first (`ScrollView.js:1378-1386, 1511-1518`), so those save.
- Web: a click on Continue or the backdrop blurs the field first, so those save. Escape calls `onRequestClose` with the field still focused, and React ignores the blur caused by its own DOM removal: that loses the name.

## Developer knowledge
- `2cbbbd9` (2026-11-06) added the field; its message says players pick their name in the settings. No comment, TODO, document or test covers closing without a blur.
- `docs/leaderboard-api.md:15,60`: the name is chosen in the settings and a record is sent only while there is one.
- The comment at `SettingsDialog.tsx:147` is about not resetting the field while typing, not about closing.

## Known status
- GitHub (read-only, 2026-12-26): issues and PRs #1 to #6, all merged; none mentions this. Upstream main ends at e2d8cde, the parent of this checkout. No later fix. Novelty: NEW.

## Environment
- No Android run was possible: no SDK or emulator installed, `dl.google.com` refused by the network policy (403), no /dev/kvm. Part B therefore runs the real Android production bundle on a modelled native host.
