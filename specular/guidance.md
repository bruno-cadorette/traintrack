# Target-Specific Modeling Guidance: traintrack

TrainTrack is an offline-first Train Tracks puzzle game (Expo / React Native /
TypeScript, also exported to the web). It is a client application, not a
distributed system: the interesting state is one local progress document that
many asynchronous actors read and write, plus a small HTTP client that mirrors
totals to a leaderboard.

## Required

### Goal

- Decide whether a player can lose, corrupt, or wrongly gain progress (drafts,
  completions, stars, best times, tickets, purchases, leaderboard totals) under
  realistic interleavings of moves, saves, app restarts, date changes, save
  imports, and slow or failing storage or network calls.

### Scope

- In scope:
  - `src/state/ProgressProvider.tsx`: the shared progress document, its ref and
    React state, hydration, and `commit`.
  - `src/storage/progressStorage.ts`: load, validation, and the coalescing write
    queue. `src/storage/saveCode.ts` and `src/components/SaveTransfer.tsx`:
    save export and import.
  - `src/game/useGame.ts` and `src/game/reducer.ts`: session initialization,
    drafts, restart, undo/redo, completion.
  - `src/leaderboard/`: player id, ticket day, debounced score submission.
  - `src/game/dailyProgress.ts`, `src/game/daily.ts`, `src/game/weekly.ts`,
    `src/game/wallet.ts`, `src/app/reminders.ts`, and the screens that call them.
- Boundaries/exclusions: rendering, 3D scene, artwork, sound, localization, and
  puzzle generation quality. The leaderboard server is an external PocketBase
  instance; its lack of authentication is a documented design choice
  (`docs/leaderboard-api.md`), not a finding.

### Priority Questions

1. When several progress changes are committed quickly while a storage write is
   slow or fails, can the persisted document end up older than, or inconsistent
   with, the last committed one, or can a caller be told a save succeeded when
   its change was not stored?
   Expected behavior: after writes settle, storage holds the newest committed
   document, or the player is told that the last change was not saved.
2. When a progress action happens before hydration ends, or when loading fails
   or recovers a partly invalid save, can progress be lost or overwritten?
   Expected behavior: a valid save is never replaced by an empty or older one,
   and a failed load never silently overwrites stored data.
3. When a game is solved, restarted, undone, redone, replayed, or left, can a
   completion be recorded twice, be missed, or be recorded with the wrong time,
   stars, or hint status, or can a finished draft come back?
   Expected behavior: each solve is recorded once with its own values; a restart
   never removes an earlier success; a completed draft stays removed.
4. When the local date changes (midnight, app resumed the next day, clock or time
   zone change) during a daily, archive, or weekly game, can a completion, the
   streak, or the tickets of the day be credited to the wrong day or lost?
   Expected behavior: a daily game keeps the date it was opened with, and tickets
   earned today count in today's leaderboard total.
5. When a save code is imported while a game, a write, or a score submission is
   under way, can old and imported progress mix?
   Expected behavior: after an import, the document is the imported save plus
   only later actions.
6. When score submissions overlap, fail, time out, or answer out of order, can
   the leaderboard keep an older total while the client believes it is current?
   Expected behavior: once the network is stable, the record converges to the
   player's latest name and totals.
7. When settings or daily status change quickly, can overlapping reminder syncs
   leave duplicate or outdated notifications scheduled?
   Expected behavior: the scheduled reminders match the latest plan.

### Must-cover Interactions

- `useGame` ↔ `ProgressProvider`: draft save, completion, and session
  initialization, including reads of React state versus `progressRef`.
- `ProgressProvider.commit` ↔ `saveProgress` write queue: coalescing, failure
  propagation, and app termination between writes.
- `LeaderboardSync` ↔ `ProgressProvider`: player id creation, ticket-day
  rollover, and imports.
- Consider: slow or rejected `AsyncStorage.setItem`, process kill at any point,
  React effect ordering and strict-mode remounts, and in-flight HTTP requests.

### Assumptions

- JavaScript is single-threaded: interleavings happen only at `await` points,
  timers, effects, and event handlers. Do not model preemption inside
  synchronous code.
- One app instance per device. Two browser tabs on the web build may share the
  same storage; report issues that need this separately, with that condition.

## Optional

### Suggested Starting Points

- `ARCHITECTURE.md` sections 6 to 8: intended session, daily, and save behavior
  (in French). It is a design document and some parts are older than the code.
- `tests/storage/progressStorage.test.ts`, `tests/game/useGame.test.tsx`,
  `tests/leaderboard.test.ts`: existing patterns for harnesses and mocks.

### Operating Constraints

- Tests run offline: `npx jest --maxWorkers=2 <path>`; `npm run typecheck` checks
  types. Dependencies are already installed; use mocked storage, `fetch`, timers,
  and dates.
- `LEADERBOARD_URL` points to `http://127.0.0.1:18090` in this checkout on
  purpose. The production leaderboard is live and has no authentication: never
  send any request to it, including reads. Use a mocked `fetch` or a local stub.
- Treat GitHub as read-only: do not push, and do not create or comment on issues
  or pull requests.
- The machine has 4 CPUs and 15 GB of RAM. Keep model constants small.

## This update: e2d8cde → ed7b97c

- Look only at what changed between the two versions, and at how the changes
  interact with the rest. The previous version was already analyzed in full: do
  not search it again for independent defects.
- The update is meant to fix the findings of the previous run (39 unresolved
  records). For each one, decide whether the fix works on the new source, and
  look for defects that the fixes themselves introduce.
- Intended behavior, confirmed by the project owner. Do not report it as a defect:
  - CR-D-38: a daily puzzle already solved pays no tickets when it is replayed
    from the archive, even though some players' totals go down.
  - CR-D-40: restarting a level already won clears the used hint, so the no-hint
    star can be earned again.
  - The new version must read the data and the save codes written by the old one.
    The old version does not need to read the new one's, and compatibility of
    the communication with the leaderboard server does not matter.
- The source is a private copy: its leaderboard points to `127.0.0.1:18090`, and
  the `specular/` folder of the repository (the previous results) was removed.
  That local address is not part of the update.
- The prior harness and reproduction scripts were exported from the previous run:
  their default checkout `specular/.checkout` does not exist here. Pass the new
  source with `TRAINTRACK_SRC`, and use `SPECULAR_ROOT` for the TLA+ JARs.
