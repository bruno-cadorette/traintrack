# CR-D-18: Invalid values in newer save fields are reset without a warning

- **Source**: Code Review
- **Novelty**: NEW (the upstream repo's 6 PRs, all states, and issue list show no report of this; there are no separate issues)
- **Location**: `src/storage/progressStorage.ts:521-555`
- **Severity**: Low, as optional hardening (the finding said Medium)
- **Reproduction test**: `repro/test_bugCR-D-18_newer_fields_silent_reset.test.tsx`, run with `repro/test_bugCR-D-18_run.sh`; output in `repro/test_bugCR-D-18.log`

## Description
The code reads as the finding says. `parseProgress` sets `recovered` for the original fields only. An invalid value in any of the 11 newer fields becomes its default with no warning, and the next change stores that default.

The trigger is what fails: I found no realistic way for the app to store such a value. The finding's own probe (`hellCleared: '12'`) was a hand-edited save.

## Trigger scenario
The stored save must be valid JSON, version 2, with a wrong value in a newer field. These are the ways it could get there:

| Way in | Result |
|---|---|
| Normal play | The only writer is `saveProgress` (`progressStorage.ts:633`), called only from `commit` (`ProgressProvider.tsx:162`). The values it receives are already valid. |
| Clock set back | `elapsedNow` never goes below 0 (`useGame.ts`), so times stay valid. |
| Saves from earlier builds | The current loader kept everything that 8 earlier builds stored. |
| Write cut short | The JSON is unreadable, so the player gets a warning. |
| Save code import | The import stores the already cleaned document (`saveCode.ts:110-116`). |

What remains is outside the app:
- editing browser storage by hand;
- storage damage that still leaves valid JSON;
- returning to this build after a future build changes a field without a version bump.

One theoretical exception is clearing Inferno level 9999: it stores 9999, and the loader caps it at 9998. That takes 9,999 solved boards of 10×10 or larger.

## Developer intent
- `ARCHITECTURE.md:226` says to ignore only the invalid part of a corrupt draft and keep the valid progress. It asks for a message on read or write failures, not for an ignored part.
- `progressStorage.ts:520` says older saves start the newer fields empty.
- Existing tests check that invalid stars, weekly, free play and ticket-day values are dropped. They don't check `recovered` for them.

## Reproduction result
Command: `repro/test_bugCR-D-18_run.sh` (exit 0, 4 tests passed). The tests assert the behavior described here, so passing does not mean the bug was triggered.

```
[L0-a] writer = current build, 72 random sessions over 6 modes
  stored texts checked: 1359, solved: 55, app restarts: 25, load warnings: 0
  newer fields stored with a real value: archiveBestTimes, archiveDraft, campaignStars, freeDraft, freeSolves, hellCleared, hellDraft, playerId, ticketDay, weeklyBestTimes, weeklyDraft
  stored texts holding a value the loader drops: 0
[L0-b] writer = earlier builds of the app, reader = current loader
  0f31d61: checked 298, solved 10, newer fields written 3, dropped values: 0
  2cbbbd9: checked 300, solved 13, newer fields written 11, dropped values: 0
  (6 other builds: dropped values: 0 each, see the log)
[L0-c] cut-short stored text: 1357 prefixes, loaded without a warning: 0
[L0-c] save codes with one altered character: accepted 1930 (content differs in 1327); stored text the loader would drop from afterwards: 0
[control] L0 check applied to 11 hand-edited saves: reports 11; to the unedited save: reports 0
[L2] stored text edited by hand, then app start and one ordinary change
  hellCleared: "12" -> stored after next change 0; warning: none
  (10 other newer fields: same, see the log)
  controls (original fields):
  dailyBestTimes: {"2026-12-02":"5000"} -> stored after next change {}; warning: Certaines données locales invalides ont été ignorées.
```

- **Level 0 (normal use):** not triggered. The run used the real provider, game hook and leaderboard sync on mocked storage, with clock jumps across New Year. For the earlier builds, wins were recorded by calling the provider directly.
- **Level 1 (timing) and Level 3 (source delay):** not run. Timing only changes which valid document is stored last, never the values inside it.
- **Level 2 (hand-edited storage):** the silent reset happens for all 11 fields, but nothing in the app produces that state.

**Checklist**
1. Did Level 0 or 1 alone trigger it? **No.**
2. Is the injected state reachable through real calls? **No sequence found**, apart from the level 9999 case.
3. Which consumer sees a wrong outcome? With hand-edited storage only: the `storageError` text at `HomeScreen.tsx:409` stays hidden, and the reset values feed the wallet and leaderboard totals. In real use, **none**.
4. Is the bad state permanent? With hand-edited storage, **yes**, after the next change. No later step hides it, so `MASKED` does not apply.

**Not covered:** real device storage and future builds.

## Recommendation
- **No bug fix is needed.** As cheap hardening, have the newer-field parsers report dropped values the way `parseDailyBestTimes` does. Treat `undefined` as valid so older saves don't trigger the warning.
- **Bump `PROGRESS_VERSION`** if a future build changes what an existing field may contain.
- **Separate observation:** the import box accepted 1,327 save codes whose content had changed after one altered character. A checksum in the code would catch that. It is not this finding's mechanism, because import never shows `recovered` for any field.

The skill does not keep records for false positives, so I wrote no `issue.json`. The evidence is in `investigation.md`.

---
