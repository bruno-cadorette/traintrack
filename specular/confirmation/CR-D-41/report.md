# CR-D-41: a typed leaderboard name is lost when the settings dialog closes

- **Source**: Code Review
- **Novelty**: NEW. I searched the GitHub issues, pull requests and commits. Only merged PRs #1–#6 exist, none describes this, and there is no later fix upstream.
- **Severity**: Medium
- **Location**: `src/components/SettingsDialog.tsx:138-140` and `203-205` (the only saves); `173`, `179` and `319-323` (the ways to close)

## Description
The settings dialog saves the name only when the text field loses focus or the player presses Done. Continue, the backdrop and Back only call `onClose`, which saves nothing.

If the dialog closes while the field still has focus, the name is dropped without a message. Reopening the dialog resets the field to the old saved name (lines 142-149), so the typed text is gone.

**Correction to the finding:** the web is affected too. Clicking Continue or the backdrop there does save the name, but pressing Escape loses it.

## Trigger scenario
1. Open the leaderboard, tap "Choisir mon nom" and type `Zoe`.
2. Close the dialog without pressing Done: Continue, backdrop or Back on Android, or Escape on the web.
3. The name isn't stored, the "Choisir mon nom" banner is still there, and nothing is sent to the leaderboard. After a restart it is still missing.

## Developer intent
- Commit `2cbbbd9` added the field so that "players pick their leaderboard name in the settings".
- `docs/leaderboard-api.md:60` says a record is sent only while the player has a name.
- No comment, document or test covers closing without losing focus. The comment at line 147 is about not resetting the field while typing.

## Reproduction result
**Level 0**: no code changes, no injected state, normal user input only.

Command: `repro/test_bugCR-D-41_run.sh <worktree>` (exit 0, about 12 s). Excerpt from `repro/test_bugCR-D-41.log`:

```
--- A. web build in real Chrome (exit 0)
[saved] Continue button (click): typed="Zoe" stored="Zoe" after restart="Zoe" "Choisir mon nom" banner still shown=false field on reopening=(banner gone) names sent to leaderboard=["Zoe"]
[LOST ] Escape key -> onRequestClose: typed="Zoe" stored="" after restart="" "Choisir mon nom" banner still shown=true field on reopening="" names sent to leaderboard=[]
[saved] Enter, then Escape (control): typed="Zoe" stored="Zoe" after restart="Zoe" "Choisir mon nom" banner still shown=false field on reopening=(banner gone) names sent to leaderboard=["Zoe"]
--- B. Android production bundle on a modelled native host (exit 0)
[LOST ] Continue, keyboard open
        typed="Zoe" dialog closed=true stored="" after restart="" "Choisir mon nom" still shown=true field on reopening="" names sent=[]
        Modal view removed, dialog dismissed
        keyboard closes
        topBlur -> JS (view already unmounted, target is null)
[LOST ] Back (keyboard), Back (dialog)
        typed="Zoe" dialog closed=true stored="" after restart="" "Choisir mon nom" still shown=true field on reopening="" names sent=[]
[saved] control: Done key, Continue
        typed="Zoe" dialog closed=true stored="Zoe" after restart="Zoe" "Choisir mon nom" still shown=false field on reopening=(banner gone) names sent=["Zoe"]
all 8 cases as expected
```

The `[LOST ]` lines show the bug; the expected result is `stored="Zoe"`. In part B, the backdrop and "Back, then Continue" also lose the name.

**What each part proves**
- **Part A** is fully end to end: the real web build in real Chrome.
- **Part B** runs the app's real Android JavaScript bundle, including React Native's own code, but the native Android side is a model I wrote from React Native's source. I did not run it on a device or emulator: there is no SDK or KVM here, and `dl.google.com` is blocked.
- **Late focus-loss event:** Android may still send one after the dialog is removed. React drops it, even when my model delivers it on purpose.

**Checklist**
1. **Level 0 or 1 alone?** Yes. Level 0, in Chrome with the Escape key.
2. **Injected state?** Not applicable; nothing was injected.
3. **Who sees the wrong result?** `LeaderboardSync` (`src/leaderboard/LeaderboardSync.tsx:36-46`) never sends the player's record, and `LeaderboardScreen.tsx:210` keeps asking for a name.
4. **Permanent or masked?** Permanent. The name is still missing after reopening the dialog and after a restart, and nothing recovers it. The player has to type it again.

## Recommendation
Save the pending name whenever the dialog closes, not only when the field loses focus. `repro/test_bugCR-D-41_fix.patch` does this in the cleanup of the existing `[visible]` effect, so it covers every way out. It saves only text the player actually typed, so closing the dialog can't overwrite a name that came from an imported save.

With the patch, all 12 cases save the name (`repro/test_bugCR-D-41_fixed.log`), the typecheck passes, and so do all 283 existing tests. The patch is not applied to the worktree. A quick check on a real Android phone is still worthwhile before release.

---
