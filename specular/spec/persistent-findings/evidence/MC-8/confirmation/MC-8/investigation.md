# MC-8: investigation (evidence)

## Code audit
- `src/storage/progressStorage.ts:621-637` `writeAfter` awaits the previous write, then `setItem`. No timeout on either.
- `:653-657` while an entry waits, `saveProgress` only replaces its document and awaits the same promise. `waitingWrite` is cleared at `:630`, after the previous write settles, so never here.
- `:666` `keepQueueAlive` turns a rejection into success for the queue; it cannot help with a promise that never settles.
- `src/state/ProgressProvider.tsx:154-178` `commit` updates the ref and React state first, then awaits `saveProgress`. `setStorageError` is reached only after it settles.
- Call chain: every progress action (draft, completion, setting, purchase, import) -> `commit` -> `saveProgress` -> `AsyncStorage.setItem`.
- Readers of `storageError`: GameScreen.tsx:581, HomeScreen.tsx:409, CampaignScreen.tsx:220, DailySummaryScreen.tsx:538.
- No caller-side safeguard: no watchdog, no "not saved yet" state, no flush on background.

## Can `setItem` really never settle? (AsyncStorage 2.2.0, as installed)
- Web (`src/AsyncStorage.ts`): synchronous `localStorage` in a promise. Always settles.
- iOS (`ios/RNCAsyncStorage.mm`, multiSet): every path calls back, unless the file write itself blocks.
- Android, exceptions: `ensureDatabase()` and `compileStatement()` in `multiSet` are outside the `try`, so a throw skips the callback. It goes GuardedAsyncTask -> ReactHostImpl.handleHostException -> ExpoReactHostDelegate.handleInstanceException, which rethrows when there are no host handlers (release build: DevLauncherPackageDelegate returns none), and the React host is destroyed otherwise. The app stops; the player does not play on. NOT this finding.
- Android, executor: `AsyncStorageModule.java:51-58` runs its SerialExecutor on `AsyncTask.THREAD_POOL_EXECUTOR`, shared by the whole process, unless `AsyncStorage_dedicatedExecutor` is set (build.gradle default false; this project does not set it). When other jobs hold every thread, the write waits with no error. Shown in `shared_pool.log`.
- Not found: a job in this app that blocks that pool. In the sources under node_modules its users are AsyncStorage, RNViewShot's cache cleanup, expo-gl snapshots (not called by the app) and React Native's image prefetch and dev tools. Prebuilt AARs were not searched.
- `traces/write_never_answers.ndjson` does not settle this: its harness holds a SQLite lock with the busy timeout raised to 10 minutes (harness/src/tests/device/storage.ts, LONG_WAIT_MS).

## Developer knowledge
- `progressStorage.ts:628` "A failed write must not block later snapshots."
- ARCHITECTURE.md section 8: "En cas d'echec de lecture ou d'ecriture, l'indiquer sans bloquer le jeu et sans pretendre que la partie est sauvegardee"; "Une fermeture brutale avant la fin de l'ecriture peut toutefois perdre le dernier geste" (the last move, not a session).
- `tests/storage/progressStorage.test.ts` covers a slow first write that is answered. No test has one that is not.
- Against the finding: the run's own guidance words the expected behaviour as "after writes settle". No text promises anything for a write that never does.

## Known status
- Project tracker, REST, read-only: 6 pull requests (all closed), no issues, no issue or review comments. Searches for setItem, saveProgress, storage, timeout, sauvegarde: nothing (`tracker.log`).
- AsyncStorage tracker, titles only (reading its issues was refused in this session): #200 "AsyncStorage not fulfilling promise on Android 7+", #84 "Serial Executor hangs on Android 9", #160 "The AsyncTask.THREAD_POOL_EXECUTOR maybe blocked by some other module", #171 "Dedicated executor docs". They concern the library in 2019, not TrainTrack's queue, so the finding is NEW.

## Escalation
- Level 0: no Android device here (no /dev/kvm, no SDK, dl.google.com refused by the proxy). The web build cannot show it.
- Level 1: a write answered after 60 s. Everything is stored in the end; no message meanwhile.
- Level 2: one write never answered, whole app. All consequences shown (`app.log`), three identical runs.
- Level 3: not used. A source patch that drops the answer would create the symptom.
