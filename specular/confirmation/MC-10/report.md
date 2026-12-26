# MC-10: A confirmed import is never stored after a load that failed

- **Source**: MC (`spec/output/MC_hunt_s4_load_bfs.out`)
- **Novelty**: NEW. On GitHub I checked PRs #1–#6 (all closed; there are no issues or comments), `main`, and the four unmerged branches. None of them reports or fixes this.
- **Severity**: Medium. The trigger is rare and the player is warned, but with an unreadable save there is no way out inside the game.
- **Location**: src/state/ProgressProvider.tsx:157

## Description
`canPersistRef` is set only once, by the load at launch (`ProgressProvider.tsx:141`). If that load fails, it stays false until the app restarts. `replaceProgress` (516-523) goes through the same check in `commit` (157-159), so an import the player confirmed with "Remplacer" is never written, even though storage accepts writes.

The imported save and everything played afterwards are lost at the next launch. If the stored text itself is unreadable, this happens at every launch.

## Trigger scenario
1. The game starts and the stored progress can't be loaded. Either the read is rejected, the text is unreadable, or it has another version number.
2. The player opens Configuration > Importer, pastes a valid code and confirms "Remplacer".
3. The game shows the imported progress, with the message "Partie chargée, mais elle n'a pas pu être enregistrée sur cet appareil."
4. The player continues, then restarts. The import and the new progress are gone.

**How reachable each case is:**
- **Rejected read:** this is the counterexample's own path. On Android, the storage library rejects the read on any database cursor error (`AsyncStorageModule.java:122-142`).
- **Unreadable text:** I found nothing in the app that produces it, so it needs outside damage. The code and design document do plan for it.
- **Other version:** no commit in the repository's history has used a version other than 2 under this storage key, so this can't happen today.

## Developer intent
- `ARCHITECTURE.md:226` says to report a failed load and not to overwrite data *silently* ("Ne pas ecraser silencieusement les donnees"). The check does that for ordinary saves.
- An import is not silent. Its dialog says the progress on this device "sera remplacée par celle du code" and that this can't be undone.
- The check dates from the initial commit, and import was added later in `6dad155`. Neither that commit, PR #1 nor any test mentions importing after a failed load.
- In the game's favour, it never claims the import was saved.

## Reproduction result
**PASS (bug triggered) at Level 2.** I drove the unmodified web build in Chromium through its own screens, using real `localStorage`. A second test runs the real provider and import component in Jest.

Command: `repro/test_bugMC-10_run.sh` (exit 0, about 48 s). Full output is in `repro/test_bugMC-10.log`.

| Level | What was tried | Result |
|---|---|---|
| 0 | Import with healthy storage | Stored, no bug |
| 1 | Read slowed by 300 ms | Stored, no bug |
| 2 | One rejected read, or a damaged stored document | Bug in every case |
| 3 | Source change | Not needed |

Excerpts from the output:
```
== CONTROL (level 0): normal load, then import
   message: "Partie importée !"; storage calls {"reads":1,"rejected":0,"writes":2}
   after a restart: map "1 / 250 stations visitées", stored ids ["campaign-01"]

== READ REJECTED ONCE, nothing stored yet (the counterexample)
   import confirmed with Remplacer: "Partie chargée, mais elle n’a pas pu être enregistrée sur cet appareil."
   then solved level 4: map "2 / 250 stations visitées"
   storage calls for the save: {"reads":1,"rejected":1,"writes":0}; storage takes a write of the same size: true
   launch 2, reads work again: warning null, map "0 / 250 stations visitées", stored ids []
   [ok]   BUG: no write was even tried after the confirmed import
   [ok]   BUG: imported level 1 and new level 4 are gone after a restart

== UNREADABLE STORED DOCUMENT, 3 launches, import confirmed each time
   launch 3: warning "La progression locale est illisible et n’a pas été remplacée.", map "0 / 250 stations visitées"; import: "Partie chargée, mais elle n’a pas pu être enregistrée sur cet appareil."; writes 0; stored text unchanged: true
   [ok]   BUG: refused at every launch (3/3), no write tried
   after clearing the site data: import "Partie importée !", restart, map "1 / 250 stations visitées"

RESULT: MC-10 reproduced (every check above holds)
```
- **Lines that show the bug:** `"writes":0` while storage accepts a write of the same size, then `0 / 250` after the restart. The correct result is the control's `1 / 250`.
- **Match with the counterexample:** the steps are the same: rejected read (state 2), load applied (3), import (9). The violated invariant, `ConfirmedImportCanBeStored`, and the `commit` check are also the same.
- **Device with its own save:** after a rejected read, the old save comes back at the next launch and the import is lost.

### Checklist
1. **Did Level 0 or 1 alone trigger it?** No.
2. **Is the injected condition admissible?** Yes.
   - The rejected read is state 2 (`MCHydrateReadFail`) of `MC_hunt_s4_load_bfs.out`.
   - The unreadable text is state 1 (`disk.kind = "bad"`) of `MC_var_s4_bad_save_bfs.out`.
   - Everything after the fault is done through the app's screens.
3. **Which real caller sees the wrong outcome?** `src/components/SaveTransfer.tsx:84` gets `false` for a confirmed replacement. After a restart, the campaign map shows the progress is missing.
4. **Is it permanent or masked?** Not masked; nothing retries the write.
   - **After a rejected read:** the import is lost for good, though importing again after a restart with a good load should work.
   - **With an unreadable document:** it repeats until the app's data is cleared outside the game.
   - **By contrast:** a failed *write* of an import is repaired by the next change.

## Recommendation
Let a confirmed import write again by setting `canPersistRef.current = true` in `replaceProgress` before it calls `commit`. In a scratch copy, this one line made the import get stored in both Jest failure cases (rejected read and unreadable text). I didn't run the full test suite or the browser test with it.

After a rejected read, an intact save may still be on the device. I'd retry the read first, or copy the old text to a backup key before replacing it.

---
