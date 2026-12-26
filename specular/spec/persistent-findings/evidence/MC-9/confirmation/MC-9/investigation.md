# MC-9 investigation (evidence only)

## Code audit
- `src/storage/progressStorage.ts:566-576`: a rejected `getItem` returns an empty document with
  `canPersist: false` and the notice "La progression locale est indisponible pour le moment."
- `src/state/ProgressProvider.tsx`: `loadProgress` is called once, in the mount effect; that is the only
  place `canPersistRef.current` is assigned. `commit` updates memory, then returns `false` before
  `saveProgress` when the flag is false. Nothing reads the save again: no retry, no timer, no AppState handler.
- `src/game/useGame.ts` (`recordCompletion`, `saveDraft`) discards every `false` with `void progress.…`.
  Only `SaveTransfer.tsx` looks at the result (`saveImportNotSaved`).
- `commit` keeps a notice that contains "indisponible" after a successful save, but that notice only
  exists with `canPersist: false`, where no save is ever tried: the branch cannot run.

## Reachability
App start -> `ProgressProvider` effect -> `loadProgress` -> native `multiGet`. AsyncStorage 2.2.0 on Android
turns any exception raised while the row is fetched into a rejected `getItem`
(`AsyncStorageModule.java:139-141`). Failing storage is in the target's scope. The rate in the field is unknown.

## Safeguards seen
- The stored save is not overwritten (intended, and it works).
- The notice stays on Home, Campaign, Game and DailySummary for the whole session, not only at launch.
  It does not say that new progress is not stored, and it stays up after storage works again.
- The empty document has `tutorialSeen: false`, so the tutorial opens over Home first; it shows no notice.

## Developer knowledge
- `ARCHITECTURE.md:226`: on a failed read or write, say so without blocking the game "et sans pretendre que
  la partie est sauvegardee"; do not silently overwrite the data after a failed load.
  It does not say that the rest of the session is given up, nor that storage is not tried again.
- `canPersistRef` dates from the initial commit (4be3dc0); no commit message discusses it.
- No test covers a rejected `getItem`.

## Known status
GitHub REST, `bruno-cadorette/traintrack`, issues and pulls, all states: 6 entries (#1-#6), all merged/closed
PRs on other topics. The newest upstream commit is e2d8cde, the base of this checkout. `specular findings
lookup` returned []. No earlier report.
