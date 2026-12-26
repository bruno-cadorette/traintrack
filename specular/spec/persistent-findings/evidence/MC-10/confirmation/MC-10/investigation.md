# MC-10 investigation (evidence)

Source: cef8782 (detached worktree, `src/` unmodified).

## 1. Code audit
- `src/state/ProgressProvider.tsx:129` `canPersistRef = useRef(false)`; written in one place only, line 141, from the result of the load that runs once when the provider mounts (132-151).
- `src/storage/progressStorage.ts:563-602` `loadProgress` returns `canPersist: false` when `getItem` rejects (566-576), when the stored version is not 2 (454-463, 591) and when the text does not parse (594-600).
- `ProgressProvider.tsx:153-177` `commit` updates the ref and the React state, then returns `false` at 157-159 without calling `saveProgress`.
- `ProgressProvider.tsx:516-523` `replaceProgress` goes through the same `commit`. It does not know that the player has just agreed to replace what is stored.
- Caller: Settings > `src/components/SaveTransfer.tsx:63-92` (`runImport` → dialog → "Remplacer" → `replaceProgress`), shown by `SettingsDialog.tsx:306` from the home and game screens.
- No other write path: `saveProgress` is only called by `commit`; no code removes the stored key or offers a reset.
- Safeguards seen: the player is told. Home, campaign, daily and game screens show the load warning; the import shows `saveImportNotSaved` ("Partie chargée, mais elle n'a pas pu être enregistrée sur cet appareil."). Nothing retries.

Reachability of the failed load:
- Rejected read: counterexample `spec/output/MC_hunt_s4_load_bfs.out`, state 2 (MCHydrateReadFail), import at state 9. On Android, `AsyncStorageModule.java:122-142` (library 2.2.0) turns any exception of the SQLite cursor into a rejected `getItem`.
- Unreadable text: `spec/output/MC_var_s4_bad_save_bfs.out`, state 1 (`disk.kind = "bad"`). No sequence of actions in the app was found that writes such a text; it needs damage from outside. The code and ARCHITECTURE.md section 8 plan for it.
- Incompatible version: no released version writes this key with a version other than 2 (version 1 used the key `progress-v1`), so today it needs a later format followed by a return to this version.

## 2. Developer knowledge
- ARCHITECTURE.md:226: "En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre que la partie est sauvegardee. Ne pas ecraser silencieusement les donnees apres un echec de chargement."
- `canPersist` dates from the initial commit 4be3dc0 (2026-09-21). Import came with 6dad155 (2026-11-06): "Import takes a pasted code, checks it and, after a confirmation, replaces the progress." Neither the commit nor PR #1 mentions a load that failed.
- Dialog text (`locale.ts:153`): "Ta progression actuelle sur cet appareil sera remplacée par celle du code. On ne peut pas revenir en arrière."
- No test covers an import after a failed load.

## 3. Known status
GitHub (read-only, 2026-12-25): the repository has PRs #1 to #6, all closed, no issues and no comments; `main` ends at e2d8cde, the parent of the tested commit. The four branches not merged into main and compared do not touch this code. No report of this mechanism. Persistent-findings lookup: empty. → NEW.

## 4. Reproduction
See `repro/test_bugMC-10_import_not_stored.mjs` (browser), `.test.tsx` (component), `test_bugMC-10_run.sh`, `test_bugMC-10.log`; screenshots in `shots/`.
- Level 0, healthy storage: the import is stored. Not triggered.
- Level 1, read slowed by 300 ms: the import is stored. Not triggered.
- Level 2, storage fault from the counterexample (one rejected read, or damaged text): triggered in every case.
- Level 3: not needed.
A failed *write* of an import heals with the next change; a failed *load* does not.
Candidate fix (set `canPersistRef.current = true` in `replaceProgress`) in a scratch copy: both component cases store the import (`logs/patched.log`).
