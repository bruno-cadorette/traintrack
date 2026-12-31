# CR-D-11: An import drops unreadable entries and still reports success

- **Source**: Code Review
- **Novelty**: NEW
- **Severity**: Low suggested (filed as Medium), because today's triggers are either minor or uncommon
- **Location**: `src/storage/saveCode.ts:110-116`; message at `src/components/SaveTransfer.tsx:83-88`

For novelty, I read all 6 upstream issues/PRs (all merged PRs) with their comments and reviews, plus the `main` commit log. None reports this. The upstream branch `claude/youthful-dirac-8n4qj6` holds Specular's own output; I saw its file list but did not open its findings.

The previous attempt ended on a rate limit (`error.txt`), not a validation failure. `issue.json` now validates.

## Description
- **Flag ignored:** `importSaveCode` uses `parsed.recovered` only to refuse codes from another version. When entries were dropped, it returns `ok: true` and says nothing about it.
- **Unknown fields:** `parseProgress` leaves out fields it doesn't know without setting `recovered` at all.
- **Result for the player:** `SaveTransfer` replaces the device's save and shows "Partie importée !" ("Game imported!"). The same data read at start-up shows a warning.

## Trigger scenario
In both cases the player uses Settings > Importer, pastes a code and confirms.

- **A. A build with different saved fields.** The developer's unmerged branch `ccr-85c2254f-lb8htw` (`c077a6316`) drops the saved setting `board3d` but keeps `PROGRESS_VERSION = 2`. Its import code is identical to `main`'s. Moving a game from `main` to that build and back resets the setting.
- **B. A damaged code, on `main` alone.** Codes have no checksum, so one misread character can turn a field name into an unknown one while the JSON stays valid.

**Limits**
- No two builds on `main` that have save codes differ in saved fields, so no cross-build loss of actual progress exists today.
- In case A the only loss is a display setting, which that branch ignores on purpose.
- Case B needs a code that was retyped or read from a screenshot; normal copy and paste is exact.
- The cross-build risk grows with the next added field: `ProgressDocument` went from 7 to 27 fields under version 2.

## Developer intent
- **Dropping bad entries is intended.** The comment at `saveCode.ts:111-112` says they are dropped "as when the game loads its own save".
- **Dropping them silently does not match that.** Start-up tells the player (`progressStorage.ts:557-559`, shown at `HomeScreen.tsx:409`).
- **Damaged codes are meant to be caught.** The app has a message for them: "Ce code est incomplet ou abîmé. Recopie-le en entier."
- **No existing test** imports a code with bad entries or unknown fields.

## Reproduction result
**PASS at Level 0**, with the same outcome in two full runs. The test renders each build's real `App`, builds the save with the provider's own actions, and exports and imports through Settings. `fetch` is stubbed, and the other build's live leaderboard URL is rewritten to localhost.

Command: `repro/test_bugCR-D-11_run.sh`. Output from `repro/test_bugCR-D-11.log`, with the repeated dialog and jest lines left out:

```
A. MAIN -> OTHER (c077a6316) -> MAIN, exported and imported in Settings
  MAIN  before          : campaign=12 stars=12 daily=3 weekly=1 inferno=1 tickets=595 board3d=true
  OTHER import says     : ["Partie importée !"]
  OTHER stores board3d  : false
  MAIN  import says     : ["Partie importée !"]
  MAIN  after           : campaign=12 stars=12 daily=3 weekly=1 inferno=1 tickets=595 board3d=false
B. MAIN -> MAIN, code of 1832 characters, one look-alike character changed
  every such change     : {"total":412,"refused":236,"harmless":65,"changed":83,"dropped":28}
  of the dropped ones   : recovered=true 20, recovered=false 8
  used below            : character 295, l read as 1, recovered=true
  device before         : campaign=12 stars=12 daily=3 weekly=1 inferno=1 tickets=595 board3d=true
  import says           : ["Partie importée !"]
  device after          : campaign=0 stars=12 daily=3 weekly=1 inferno=1 tickets=285 board3d=true
  next start says       : []
  same bytes at start-up: ["Certaines données locales invalides ont été ignorées."]   <- control
C. undamaged MAIN -> MAIN: ["Partie importée !"] campaign=12 stars=12 daily=3 weekly=1 inferno=1 tickets=595 board3d=true
```

- **What shows the bug:** in B, `import says` against `device after`. All 12 completed levels and 310 tickets are gone, yet the app reports success.
- **Expected:** a warning like the one in the start-up control line.
- **How typical B is:** I used the most costly of the 28 changes that dropped entries. Of 412 possible changes, 236 were refused, 28 dropped entries and 83 altered other content; all 111 of those last two groups were accepted.

**Checklist**
1. **Did Level 0 or 1 alone trigger it?** Yes, Level 0.
2. **Was state injected or source patched?** No. In B, one character of a really exported code is changed before pasting, which stands for a misread code.
3. **Which real consumer sees a wrong outcome?** `SaveTransfer.tsx:87` tells the player the import succeeded, and `getEarnedTickets` (`src/game/wallet.ts:43`) then counts 285 tickets instead of 595.
4. **Is it permanent?** Yes on the importing device: the stored save is overwritten, and the next start shows no warning. The source copy keeps its save, so the player can export again if they notice.

## Recommendation
I have not tested these fixes.
1. Return `recovered` from `importSaveCode`, and warn in the confirmation dialog, before the current save is replaced.
2. Make `parseProgress` report unknown fields, or keep them so a round trip preserves them.
3. Add a checksum to the save code so damaged codes get the existing "damaged" message.
4. Raise `PROGRESS_VERSION`, or add a minor version, whenever saved fields change.

---
