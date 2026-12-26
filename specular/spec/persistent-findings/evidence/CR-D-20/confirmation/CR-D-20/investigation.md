# CR-D-20 investigation (evidence only)

## Code audit (cef8782, unmodified)
- `src/state/ProgressProvider.tsx:128`: each page load has its own `progressRef`. It is filled once, by `loadProgress()` in the mount effect (`:135-139`), and never read from storage again.
- `src/state/ProgressProvider.tsx:153-162`: every action builds `{...progressRef.current, change}` and `commit` saves the whole document.
- `src/storage/progressStorage.ts:633-636`: `setItem(KEY, serializeProgress(entry.document))`. No read-back, revision, or merge.
- `src/storage/progressStorage.ts:610,619`: `writeQueue` and `waitingWrite` are module variables, so they order writes inside one tab only.
- Web backend: async-storage 2.2.0 `src/AsyncStorage.ts` calls `window.localStorage.setItem`, shared by all tabs of an origin.

## Call chain and reachability
UI click -> `useProgress()` setter or `useGame` save -> `commit` -> `saveProgress` -> `writeAfter` -> `localStorage`. Normal use; the only extra condition is a second tab that loaded before the first tab's progress.

## Safeguards searched
No `storage` listener, `BroadcastChannel`, `navigator.locks`, or worker in `src`, `App.tsx`, `index.ts`. The `AppState` listeners (`HomeScreen.tsx:67`, `DailyReminderSync.tsx:26`) only refresh the date. A surviving tab 1 writes its own document back on its next change, which in turn drops tab 2's changes.

## Trigger
Open the game in two tabs. Win a level in tab 1. Change a setting (or play) in tab 2. Close both, reopen.

## Developer knowledge
- `ARCHITECTURE.md` section 8: "Serialiser les ecritures pour qu'une ancienne sauvegarde ne remplace pas une plus recente." Nothing about several tabs.
- Commit 6dad155: the artifact, hosted page and app "keep separate saves" (different origins, not tabs).
- No test covers two tabs; no TODO or comment mentions it.

## Known status
Read through the GitHub REST API: 6 closed PRs, 0 issues, 0 open PRs, no issue or review comments. No PR body describes this. Main has no commit newer than the base of this checkout. Of the unmerged branches, only `ccr-85c2254f-lb8htw` touches the two files, to remove the 3D board setting. Branch `claude/youthful-dirac-8n4qj6` holds output of this Specular run; it was not opened.
