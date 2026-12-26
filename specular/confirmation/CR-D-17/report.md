# CR-D-17: The recovery warning disappears at start-up and the original save is overwritten

- **Source**: Code Review
- **Novelty**: NEW. I searched GitHub on 2026-12-26: there are no issues, and none of the 6 merged pull requests or the commit messages mention this.
- **Severity**: none today; the fix below is optional hardening
- **Location**: `src/state/ProgressProvider.tsx:163-167`, `src/leaderboard/LeaderboardSync.tsx:30-33`

## Description
The code does what the finding says, but only if storage holds a partly invalid save. I found no way for the app to create one: neither the current version nor any earlier version that used this storage key writes such a save.

- **Clearing:** after each successful write, `commit` removes any message that doesn't contain "indisponible".
- **Automatic write:** `LeaderboardSync` writes a new ticket day as soon as loading ends on a new day.

## Trigger scenario
1. Storage holds a partly invalid save, for example a draft with an unknown cell kind.
2. The player launches the app on a new local day.
3. The warning appears, then the ticket-day write replaces the save and clears the warning.

**Step 1 is not reachable through the app:**
- `saveProgress` is the only writer, and it stores the whole document as one string.
- Imported save codes are cleaned before they are stored.
- Every condition that marks a save partly invalid is ruled out by the code that writes that field (table in `investigation.md`).
- The loader hasn't changed since `LeaderboardSync` was added. No newer version exists upstream that could write an unknown format.

## Developer intent
- **Dropping the invalid part is intended.** `ARCHITECTURE.md` section 8 says to ignore only the invalid part and keep the valid progress. A comment in `saveCode.ts:111-112` and an existing test say the same.
- **Failed loads are already protected.** Unreadable saves and saves from another version are never overwritten.
- **Clearing the warning looks unplanned.** It dates from the first commit, before `LeaderboardSync` existed. I found no comment or test about how long the warning should stay.

## Reproduction result
Command: `repro/test_bugCR-D-17_run.sh` (exit 0, took 6 minutes). Full output is in `repro/test_bugCR-D-17.log`.

| Level | What I tried | Result |
|---|---|---|
| 0: normal use | Played games through the real code of 19 app versions, then loaded every save with the current loader | No partly invalid save |
| 1: timing | Moved the clock during games; slowed writes to 60 ms in the launch test | No partly invalid save; an intact save launches with no warning and keeps its draft |
| 2: state injection | Damaged a save by hand, then launched the real `App` | Symptom appears, but from a state the app can't reach |
| 3: source change | Not done | It would mean making the app write bad data, which creates the symptom |

Reachability, from the final run and from an earlier, larger run with another seed:
```
TOTAL 3731 saves: 0 partly invalid, 0 refused, 0 invalid after export+import
TOTAL 12094 saves: 0 partly invalid, 0 refused, 0 invalid after export+import
positive control (hand-damaged save): warning="Certaines données locales invalides ont été ignorées."
```

Symptom with the hand-damaged save (`W` = warning visible, sampled about every 20 ms):
```
A first launch : {"drawnAtLeastOnce":true,"warningSampledEvery20ms":"WWWW........","writesAtStartup":1,"storedDrafts":[],...}
A second launch: {"drawnAtLeastOnce":false,"warningSampledEvery20ms":"............","writesAtStartup":0,"storedDrafts":[],...}
B: {"drawnAtLeastOnce":true,"warningSampledEvery20ms":"WWWWWWWWWWWW","writesAtStartup":0,"storedDrafts":["campaign-001"],...}
```
A is the first launch of a new day; B is the same save on a day already opened.

**Limits:**
- Inferno boards were played but never solved, and shop purchases were not exercised. Neither can mark a save partly invalid.
- I did not test damage from outside the app, such as a disk fault or edits in browser developer tools.

**Checklist**
1. Did Level 0 or 1 alone trigger it? **No.**
2. Is the injected state reachable through real calls? **No.** I found no call sequence that produces it, which decides the verdict.
3. Who would see the wrong outcome? `HomeScreen.tsx:409`, and only with the hand-damaged save.
4. Would it be permanent? Yes: the second launch shows no warning and the draft is gone. This doesn't change the verdict, because the starting state is unreachable.

The skill's Phase 2 rule for a code-review finding that needs an unreachable injected state is `FALSE POSITIVE`. I wrote no `issue.json`, since that file is for unresolved real defects.

## Recommendation
No fix is needed now. The risk becomes real if a future release adds a cell kind or setting value without raising `PROGRESS_VERSION`, and a player then opens an older copy of the game. Commit `3a75e0a` already added the `crossing` cell that way.

Two small changes would prevent it:
- Clear only the "last change could not be saved" message after a successful write, and keep the recovery warning until the player dismisses it.
- Copy the original text to a backup key before the first write that follows a recovery.

---
