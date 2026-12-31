# Modeling Brief: traintrack

Analyzed source: `bruno-cadorette/traintrack` at `cef8782`. All paths are relative to the repository root. "Probe" means a throwaway test run during analysis with mocked storage, `fetch`, notifications and dates; it supports a suspicion and does not replace Bug Confirmation. Probe results are listed in `analysis-report.md` § 4.

## 1. System Overview

- **System**: TrainTrack, an offline-first Train Tracks puzzle game. TypeScript, React 19.2, React Native 0.86, Expo 57; Android, iOS and a web export.
- **Scale**: about 3,700 lines of state, storage, session, date and sync logic, plus about 4,400 lines in the seven screens and the settings dialog that call it (layout included).
- **System category**: **Category A (Distributed / Message-Passing)**. The risks are crash and restart, asynchronous durable writes, timers, and HTTP requests that fail or arrive out of order. There are no threads, locks or atomics, so Category B does not fit. No Byzantine behavior is in scope.
- **What it implements**: one versioned JSON progress document, changed in memory first and then saved through a coalescing write queue; game sessions that save a draft on every move and record a completion; a client that mirrors totals to a PocketBase record; a scheduler for local reminders.
- **Reference**: there is no paper. `ARCHITECTURE.md` §§ 6–8 (French, partly older than the code) and `docs/leaderboard-api.md` state the intended behavior.
- **Concurrency model**: single-threaded JavaScript. Interleaving happens only at `await`, timers, React effects and event handlers. Code between those points is atomic.

**Architectural choices that shape the model**

| Choice | Where | Consequence |
|---|---|---|
| The document lives twice: `progressRef` (changed at once) and React state (seen after a render) | `ProgressProvider.tsx:125-128,153-156` | Writers read the ref; sessions, effects and screens read the rendered copy |
| `commit` updates the ref and enters the queue in one synchronous step | `ProgressProvider.tsx:153-162` | No lost update between two commits |
| At most one write in flight and one waiting; the waiting one is overwritten by newer snapshots, and its callers share its result | `progressStorage.ts:610-668` | Disk goes through a subsequence of the committed documents |
| `canPersist` is decided once, at hydration | `ProgressProvider.tsx:141,157` | A failed load protects the stored data, but for the whole session |
| A session reads its draft once, then owns its grid, clock, hint flag and completion latch | `useGame.ts:104-154` | Nothing outside the screen can end or refresh a session |
| Daily, archive, weekly, free and hell each have **one** draft slot; campaign drafts are keyed by level | `progressStorage.ts:36-77` | Sessions of the same mode compete for the slot |
| `navigate()` pushes a screen unless the target is the current one | `@react-navigation/routers` 7.6.4, `StackRouter.tsx:369` | "Back to menu" and similar buttons leave the old game screen mounted |
| Each component reads the local date by itself, at its own moment | § 2, Scenario 5 | Actors can disagree about which day it is |

## 2. Scenarios

No bug report exists for this project: 0 issues, and 6 merged pull requests without comments. The historical evidence below therefore names the commits that introduced each mechanism.

### Scenario 1: Writes from a board that is already won

**Mechanism**: The completion latch stops a second completion, but nothing stops the same session from saving drafts afterwards, and only a completion removes a draft.

**Evidence**:
- Historical: the latch dates from the initial commit `4be3dc0`; `0f31d61`, `7ce2e30`, `4069137` and `c87ac83` added archive, weekly, free and hell on top of it.
- Code analysis: `useGame.ts:281-285` saves a draft for every unsolved grid; `useGame.ts:184-187` returns early once latched; `GameScreen.tsx:563-579` never disables the toolbox; `ProgressProvider.tsx:331` remembers only the last solved free board.

**Affected code paths**: `dispatch`, `saveDraft`, `recordCompletion` (`useGame.ts:161-297`); all `save*Draft` and `complete*` functions.

**Suggested modeling approach**:
- Variables: per session `grid` (0..N, N solved), `past`, `future`, `latched`; per mode a `slot`; `solves` as a ghost count.
- Actions: `Move`, `Undo`, `Redo`, `Restart`, `Solve`. Keep "change grid, then record or save" as one atomic action, because the code has no `await` between them.
- Granularity: N = 2 is enough (one move from solved, then solved).

**Priority**: High
**Rationale**: Contradicts the stated contract that a completed draft stays removed, reachable with two taps, present in all six saved modes.

### Scenario 2: Several live sessions share one draft slot

**Mechanism**: Old game and summary screens stay mounted in the navigation stack and write the shared slot without checking whether it now holds another, newer game.

**Evidence**:
- Historical: `0f31d61` (archive slot), `7ce2e30`, `4069137`, `c87ac83` each added a single slot. `ARCHITECTURE.md:120` intends that game screens do not pile up.
- Code analysis: `GameScreen.tsx:417-436`, `DailySummaryScreen.tsx:466,550,558` and `TutorialScreen.tsx:178` use `navigate`; `ProgressProvider.tsx:213-225` drops a newer daily draft; `ProgressProvider.tsx:244` clears `dailyDraft` without the match check its four siblings make.

**Affected code paths**: `prepareDailySession`, `saveDailyDraft`, `completeDaily`, `saveArchiveDraft`, `saveWeeklyDraft`, `saveFreeDraft`, `saveHellDraft`, session initialization.

**Suggested modeling approach**:
- Variables: `stack` as a sequence of at most 3 screens, each with its own session record; `slot[mode]` holding key, grid and a ghost `stamp` of the last move.
- Actions: `Push(screen)`, `Back`, `Replace`, and the session actions of Scenario 1 enabled only for the top screen.
- Granularity: opening a daily game is one action that reads the slot and runs `prepareDailySession`.

**Priority**: High
**Rationale**: Silent loss of a player's current draft, using on-screen buttons only in the archive case.

### Scenario 3: An import does not end what was running

**Mechanism**: `replaceProgress` swaps the document, but the mounted session and form fields keep values from the old save and write them into the new one.

**Evidence**:
- Historical: `6dad155` added import; it changed only the provider, `saveCode.ts` and `SaveTransfer.tsx`, not `useGame`.
- Code analysis: `useGame.ts:105` skips initialization while the session key is unchanged; `GameScreen.tsx:611` offers the import inside a running game; `SettingsDialog.tsx:137-149` keeps the old name; `ProgressProvider.tsx:520` keeps the device's player id only when the save has none.

**Affected code paths**: `replaceProgress`, session initialization, `saveDraft`, `recordCompletion`, `saveName`.

**Suggested modeling approach**:
- Variables: a ghost `epoch`, increased by each import; tag every grid, draft and completion with the epoch in which it was produced.
- Actions: `Import(doc)`, allowed at any time, including with a session mounted, a write in flight and a request in flight.
- Granularity: one atomic action, as in the code. Values the import should contain can be a fixed small document.

**Priority**: High
**Rationale**: The imported save cannot be recovered by the player once the first move has overwritten part of it.

### Scenario 4: Save queue, hydration and failing storage

**Mechanism**: The queue, the load and the `canPersist` flag each assume that storage answers once and that the provider is mounted once per process.

**Evidence**:
- Historical: `f237ab9` replaced the plain chain with the coalescing queue; `b3cd26e` changed the storage key and dropped the version 1 format.
- Code analysis: `loadProgress` ignores the module-level queue (`progressStorage.ts:563-568,610-619`); no timeout on `setItem` (`:633`); `canPersistRef` is never set again after hydration (`ProgressProvider.tsx:141`); hydration overwrites the ref (`:139`).

**Affected code paths**: `hydrateProgress`, `commit`, `saveProgress`, `writeAfter`, `loadProgress`.

**Suggested modeling approach**:
- Variables: `disk`, `inflight`, `waiting`, `ref`, `ui`, `loading`, `canPersist`, `err`, and per change a caller result (`pending`, `true`, `false`).
- Actions: split `StartWrite`, `FinishWrite(ok)`, `HydrateRead` (value taken from `disk`) and `HydrateApply`; add `Remount`, `Crash`, `StorageFail`, `StorageHang`, `ReadFail`.
- Granularity: `commit` up to entering the queue is atomic. Documents can be sets of change numbers, so "older" means "subset".

**Priority**: High
**Rationale**: It answers Priority Questions 1 and 2, and it is the baseline every other Scenario writes through. The queue itself looks correct while calls settle; the model should confirm that as well.

### Scenario 5: The local date is read by several actors at different times

**Mechanism**: The new day is noticed by the home screen with a timer, by the reminder sync only on resume, by the leaderboard sync only after a document change, and by the archive screen only on render.

**Evidence**:
- Historical: `2cbbbd9` added `ticketDay` and `LeaderboardSync`; `0f31d61` added `DailyReminderSync` and the archive screen. Neither reused the midnight timer of `HomeScreen.tsx:42-76`.
- Code analysis: `LeaderboardSync.tsx:23-34`, `DailyReminderSync.tsx:16-32`, `DailyArchiveScreen.tsx:182`, `ProgressProvider.tsx:505-514`.

**Affected code paths**: ticket-day effect, `setTicketDay`, `getLeaderboardStats`, `syncDailyReminders`, `openDay`.

**Suggested modeling approach**:
- Variables: `now` in 1..3; `ticketDay` (date, start); `earned` as a set of (date, amount) ghosts; `reminderToday`; `archiveToday`; `completedDaily`.
- Actions: `Midnight` (app in the foreground), `ResumeNextDay`, `DateStepBack`, and the effect `RollTicketDay` as a step separate from the commit that triggers it.
- Granularity: commit, render and effect must be separate steps; the defect is exactly their order.

**Priority**: High
**Rationale**: A daily puzzle game is often open around midnight, and today's leaderboard depends on this value.

### Scenario 6: Score submissions are neither ordered nor retried

**Mechanism**: Every debounced change starts an independent request; the client records "sent" before the answer and has no way to notice that an older request won, or that the last one failed.

**Evidence**:
- Historical: `2cbbbd9` used one `PUT` per player; `6bd742d` replaced it with `PATCH`, then `POST` on 404, which made the first save two steps.
- Code analysis: `LeaderboardSync.tsx:46-60`, `api.ts:114-139`, `LeaderboardSync.tsx:40-44`.

**Affected code paths**: the submission effect, `submitScore`, `request` (10 s abort), `setPlayerName`.

**Suggested modeling approach**:
- Variables: `current` (name, totals as a small number), `lastSent`, `timer`, `requests` as a set with stage (`patch`, `post`), value and client state (`waiting`, `aborted`), and `server` (absent or a value).
- Actions: `TimerFires`, `ServerApplies(r)`, `ServerRefuses(r)`, `ClientTimeout(r)` (the server may still apply `r`), `NetworkFails(r)`, `ChangeTotals`, `ChangeName`, `ClearName`, `Restart`.
- Granularity: "server applies" and "client sees the answer" are two steps.

**Priority**: High
**Rationale**: Small state space, clear convergence property, and it answers Priority Question 6 directly.

### Scenario 7: Overlapping reminder syncs

**Mechanism**: Each plan change starts "cancel all, check permission, set channel, schedule all" without waiting for the sync already running.

**Evidence**:
- Historical: `0f31d61` added the sync; `6009f5a` only made the module load on demand.
- Code analysis: `reminders.ts:75-109`, `DailyReminderSync.tsx:34-45`.

**Affected code paths**: `syncDailyReminders`, `setReminder`, `completeDaily`.

**Suggested modeling approach**:
- Variables: `runs` as a set of (plan, step), `scheduled` as a bag of (date, hour).
- Actions: `StartSync(plan)`, `CancelDone(r)`, `ScheduleDone(r)`; `ProcessKill` leaves `scheduled` as it is.
- Granularity: cancel and schedule are separate steps; permission and channel can be merged into the gap between them.

**Priority**: Medium
**Rationale**: Certain in logic, but it needs two changes within one native round trip, and the next sync repairs it.

### Scenario 8: The play clock measures wall time and is saved only on moves

**Mechanism**: Play time is "now minus a virtual start"; nothing pauses it while the app is away, and nothing saves it when the player leaves without moving.

**Evidence**:
- Historical: `647c0eb` added the daily start time, `0f31d61` generalized it to a virtual start, `7ce2e30` stated the intent for weekly boards.
- Code analysis: `useGame.ts:109-138,156-181`; the comment at `useGame.ts:119` says that only the time actually spent counts.

**Affected code paths**: session initialization, `elapsedNow`, `saveDraft`, `recordCompletion`.

**Suggested modeling approach**:
- Variables: `clock`, `start`, `savedElapsed`, and a ghost `played` that grows only while the session is on top and the app is active.
- Actions: `Tick(active)`, `Tick(away)`, `Leave`, `Reopen`, `Solve`.
- Granularity: ticks of one unit, clock bounded by 3 or 4. Check it in a configuration of its own.

**Priority**: Medium
**Rationale**: Wrong best times and stars are part of Priority Question 3. The mechanism is simple, so testing alone would also settle it.

## 3. Modeling Recommendations

### 3.1 Model (with rationale)

One specification with the provider, the queue and the sessions as its core, and the date, leaderboard and reminder parts attached to the same document. Check it through several small configurations rather than one large one.

| What | Why | How |
|---|---|---|
| Provider and queue | Baseline for every interaction; Scenario 4; must-cover `commit` ↔ `saveProgress` | `ref`, `ui`, `disk`, `inflight`, `waiting`. `Commit(change)` is atomic: update the ref, then join `waiting` or start a new entry. `StartWrite` clears `waiting` before writing (`progressStorage.ts:630-636`) |
| Hydration and `canPersist` | Priority Question 2 | Read and apply as two steps. Outcomes: found, absent, partly recovered (persist), incompatible or unreadable (do not persist), rejected (do not persist) — `progressStorage.ts:563-602` |
| Session life cycle | Must-cover `useGame` ↔ `ProgressProvider`; Scenarios 1–3 | Initialization runs in an effect, reads `ui` (not `ref`) and then calls `prepareDailySession`, which reads `ref`. The latch resets only on initialization and on restart |
| Navigation stack | Decides which sessions are alive; Scenario 2 | Length at most 3. `navigate` pushes unless the target is on top, `replace` swaps the top, `goBack` pops |
| React effect order | Must-cover; Scenario 5 | After a commit: `Render` (`ui := ref`), then effects in the order `DailyReminderSync`, `LeaderboardSync`, screens, `AchievementToaster` (`App.tsx`). A new event may come before the effects, but React flushes pending effects before the next render |
| Player id and ticket day | Must-cover `LeaderboardSync` ↔ `ProgressProvider` | The effect computes both values from the rendered document; `setPlayerId` and `setTicketDay` decide against the ref (`ProgressProvider.tsx:505-534`) |
| Submissions and server | Scenario 6 | As in Scenario 6; the server is one record per id with "last applied wins" |
| Reminders | Scenario 7, and D-23 | As in Scenario 7; the plan uses `reminderToday`, the schedule uses the real `now` |
| Local date | Scenario 5 | `Midnight` in the foreground, `ResumeNextDay`, `DateStepBack` |
| Correct behavior that must stay in the model | Guards against false alarms | Serial writes; best star and best time merge; hell counts only the next level (`ProgressProvider.tsx:358-359`); the late failure of an older request does not clear a newer mark (`LeaderboardSync.tsx:54`); a changed key cancels the pending timer (`:59`) |

**Suggested configurations** (keep constants small: 4 CPUs, 15 GB):

| Configuration | Parts | Constants |
|---|---|---|
| Storage | Provider, queue, hydration, one session | 3 changes, 1 fault, 1 remount or crash |
| Sessions | Provider, stack, two modes (daily and one single-slot mode), import | 2 boards per mode, N = 2, stack of 3, 2 dates, 1 import; storage always succeeds |
| Dates | Provider, one session, ticket day, reminder plan, archive screen | 3 dates, 2 wins, 1 step back |
| Leaderboard | Submission effect, server | 3 values, 2 names, 3 requests, 1 failure; a separate liveness run |
| Reminders | Sync runs | 3 plans, 2 or 3 overlapping runs |
| Play clock | One session | Clock up to 4 |

**Observation points for trace validation**: `commit` (ref and `canPersist`), entry to `saveProgress`, before and after `setItem`, `hydrateProgress` read and apply, session initialization, `dispatch`, `recordCompletion`, `replaceProgress`, the two effects of `LeaderboardSync`, each `request` start and settle, and each `await` in `syncDailyReminders`.

### 3.2 Do Not Model (with rationale)

| What | Why |
|---|---|
| Puzzle rules, drawing paths, generation, hints | Synchronous pure functions with unit tests; "solved" is one abstract grid value |
| Rendering, 3D board, artwork, sound, localization | Excluded by the guidance |
| Missing authentication on the leaderboard | Documented choice (`docs/leaderboard-api.md:76`) and excluded by the guidance |
| Parsing details, base64 and UTF-8 of the save code | Data-level behavior: model only the outcomes. Covered by `CR` rows D-11 and D-18 |
| Fetching and showing the boards | Read-only; late answers are already ignored (`LeaderboardScreen.tsx:82-104`). Rows D-31 and D-32 are `CR` |
| Achievements, shop catalog, statistics, stamp book | Derived from the document by pure functions. Model only "earning changes the ticket total" |
| Two browser tabs | Breaks the one-instance assumption. Recorded as D-20 with that condition; a later variant can run two providers over one `disk` |
| Two devices sharing one player id | Needs a second client. Recorded as D-9 |
| Exact ISO week and calendar arithmetic | Checked over 12,000 consecutive days against an independent calculation during analysis |

### 3.3 Fault Model

| Fault | Effect in this system | Relevant to |
|-------|-----------------------|-------------|
| Process kill | Loses the ref, React state, both queue entries, sessions, `lastSentRef` and timers. `disk`, the server record and scheduled notifications survive. A single `setItem` is taken as all or nothing. Can strike between any two writes; losing the last gesture is accepted (`ARCHITECTURE.md:224`) | Baseline, Scenarios 4 and 6 |
| Provider remount in the same JS runtime | Provider refs, sessions and `lastSentRef` are lost; the module-level queue (`progressStorage.ts:610-619`) goes on. The guidance asks for remounts; Android activity recreation is the realistic cause | Scenario 4 |
| Write rejected | `disk` unchanged; all merged callers get `false`; `storageError` is set; the next commit writes the whole document again (`ProgressProvider.tsx:161-174`) | Baseline, Scenario 4 |
| Write slow or never settling | `inflight` stays; newer snapshots merge into `waiting` | Scenario 4 |
| Read rejected, or document unreadable | Empty document in memory, `canPersist` false until the process ends | Scenario 4 |
| Request lost, or offline | The submission rejects and `lastSentRef` returns to null if it still holds that key | Scenario 6 |
| Request delayed, reordered, or timed out on the client | The server applies it later than a newer one; the 10 s abort does not recall it (`api.ts:52-79`) | Scenario 6 |
| Midnight with the app open; app resumed on a later day | `now` advances without any document change; only `HomeScreen` and, on resume, `DailyReminderSync` react | Scenario 5 |
| Time zone or clock change | `now` steps back or forward by one day | Scenario 5 |
| App in the background | Timers stop, wall time goes on | Scenarios 5, 6 and 8 |
| Slow notification API | The steps of two syncs interleave | Scenario 7 |

### 3.4 Assumptions

**About the environment**
- JavaScript is single-threaded; no preemption inside synchronous code (guidance).
- One app instance per device (guidance). Two tabs are kept apart in D-20.
- An acknowledged `setItem` on the single key is durable and atomic.
- Anyone may write any leaderboard record; do not model hostile clients (`docs/leaderboard-api.md:76`).
- A clock change may change which daily puzzle is offered, but `ARCHITECTURE.md:206` accepts this only for an application without a leaderboard. Ticket-day effects therefore stay in scope.
- Opening a newer date's daily puzzle replaces the older daily draft (`ARCHITECTURE.md:208`). The reverse is not covered.

**Stated by one part about another, and not upheld**

| Statement | Where | Broken by |
|---|---|---|
| The finished grid cannot be edited under the train | `TrainRun.tsx:230` | Toolbox stays active: D-1 |
| A solved free board counts once, whatever the number of replays | `ProgressProvider.tsx:81` | D-2 |
| The next level replaces the game so that game screens do not pile up | `ARCHITECTURE.md:120` | `navigate` pushes: D-4, D-5, D-6 |
| A weekly board counts only the time actually spent on it | `useGame.ts:119` | D-36 |
| Solving the puzzle drops today's reminder | `DailyReminderSync.tsx:9-13` | D-23 |
| An empty name keeps the player off the leaderboard | `progressStorage.ts:104` | D-29 |
| Replaying a level never pays twice | `wallet.ts:30-32` | D-2, D-38 |

## 4. Proposed Extensions

There is no reference specification, so "extension" means what is needed beyond a plain "document plus save" model.

| Extension | Variables | Purpose | Scope / Contract / Scenario |
|-----------|-----------|---------|------------|
| Coalescing queue | `inflight`, `waiting`, `callers` | Order and result of merged saves | `progressStorage.ts:610-668`; Scenario 4 |
| Two views of the document | `ref`, `ui`, `pendingEffects` | Effects and sessions act on a rendered copy | Must-cover `useGame` ↔ provider; Scenario 5 |
| Load outcomes | `loading`, `canPersist`, `err` | A failed load must not overwrite; a recovered one may | Priority Question 2 |
| Session stack | `stack`, `slot`, ghost `stamp` | Which sessions can still write | Scenarios 1 and 2 |
| Import epochs | ghost `epoch` on grids, drafts, completions | Detect a mix of old and imported progress | Scenario 3 |
| Local date | `now`, `ticketDay`, `reminderToday`, `archiveToday`, ghost `earned` | Disagreement between actors about the day | Scenario 5 |
| Submissions | `lastSent`, `timer`, `requests`, `server` | Overlap, late application, creation in two steps | Scenario 6 |
| Reminder runs | `runs`, `scheduled` | Overlapping cancel and schedule | Scenario 7 |
| Play clock | `clock`, `start`, `savedElapsed`, ghost `played` | Recorded time against real play time | Scenario 8 |

## 5. Proposed Invariants

"Idle" means: no write in flight or waiting, no hydration under way, no pending effects.

| Invariant | Type | Description | Targets |
|-----------|------|-------------|---------|
| `StoredNewestOrTold` | Safety | When idle after a successful load, `disk = ref` or `err` is set | Priority Question 1; baseline |
| `DiskNeverOlder` | Safety | Without an import, each write contains every change already on disk (documents as sets of changes) | Priority Question 1; Scenario 4, D-12 |
| `AcknowledgedIsKept` | Safety | A change whose caller got `true` stays in every later `disk` until an import replaces it | Scenario 4, D-12 |
| `FailedLoadNeverOverwrites` | Safety | After a rejected, unreadable or incompatible load, `disk` does not change unless the player confirmed an import | Priority Question 2; expected to hold |
| `ConfirmedImportCanBeStored` | Safety | After a confirmed import, when idle with working storage, `disk` holds the import and later actions | Scenario 4, D-14 |
| `HydrationKeepsCommits` | Safety | Applying a load does not remove a change made earlier in the same runtime | Scenario 4, D-12 and D-16 |
| `SaveSettlesOrTold` | Liveness | Every commit ends with `true`, or the player is told. Relies on the queue starting the waiting write as soon as the previous one settles (`progressStorage.ts:621-637`). Holds once writes settle; check it with and without `StorageHang` | Scenario 4, D-13 and D-15 |
| `SuccessIsMonotone` | Safety | Completions, best stars and best times never get worse except by import | Priority Question 3; expected to hold |
| `SolveRecordedOnce` | Safety | Each attempt (from initialization or restart to solved) adds at most one completion, and exactly one when solved | Priority Question 3; expected to hold |
| `NoDraftForSolvedBoard` | Safety | When the mounted session's grid is solved and recorded, no slot holds that session's draft | Scenario 1, D-1 |
| `FreeBoardCountedOnce` | Safety | `freeSolves` counts each board id at most once | Scenario 1, D-2 |
| `SlotKeepsNewestGame` | Safety | A slot changes from board X to another board only by the first move of a session opened later than X's last move, by opening a newer daily date, or by X's completion | Scenario 2, D-4, D-5 and D-6 |
| `ImportIsolation` | Safety | After import number e, no draft, completion or setting in the document was produced in an earlier epoch, except the device's player id when the save had none | Scenario 3, D-7 |
| `DailyKeepsOpeningDate` | Safety | A daily completion is stored under the date the session was opened with | Priority Question 4; expected to hold |
| `StreakOnlyFromTheDay` | Safety | `completedDaily[d]` is set only by a session opened while the local date was d | Scenario 5, D-24 |
| `DayTicketsExact` | Safety | When idle, today's total equals the tickets earned while the local date was today | Scenario 5, D-21 and D-22 |
| `ReminderDayAgrees` | Safety | When no sync runs and no effect is pending, today's reminder is scheduled only if today is unsolved, and is not missing if its hour is still ahead | Scenario 5, D-23 |
| `BelievedCurrentIsCurrent` | Safety | If `lastSent` equals the current submission and no request can still be applied, the server holds that submission | Scenario 6, D-26 |
| `RecordConverges` | Liveness | Once totals and name stop changing and the network stops failing, the server eventually holds the latest submission. Guaranteed steps: the debounce timer fires (`LeaderboardSync.tsx:50-58`), started requests are applied or refused, and their promises settle (`api.ts:52-79`). Must stop: request loss, client timeouts, restarts | Scenario 6, D-26, D-27 and D-28 |
| `NoNameNoRecord` | Safety | When the name is empty and no request is pending, the server shows no name for this player | Scenario 6, D-29 |
| `ScheduledMatchesPlan` | Safety | When no sync is running, `scheduled` equals the result of the latest plan, with no duplicates | Scenario 7, D-33 |
| `RecordedTimeIsPlayTime` | Safety | The recorded time equals the ghost `played` | Scenario 8, D-36 and D-37 |

## 6. Findings Pending Verification

### 6.1 Model-Checkable

| ID | Description | Expected invariant violation | Scenario |
|----|-------------|----------------------------|------------|
| MC-1 | Can a session that has recorded its win still leave a draft of that board, through any order of undo, redo and restart? (D-1) | `NoDraftForSolvedBoard` | 1 |
| MC-2 | With two free boards alive in the stack, can one id be counted twice? (D-2) | `FreeBoardCountedOnce` | 1 |
| MC-3 | Which orders of push, back, replay and move let an older session replace or erase the newest draft of a slot? Are there cases besides D-4, D-5 and D-6? | `SlotKeepsNewestGame` | 2 |
| MC-4 | After an import with a session mounted, which later actions carry old state into the new document? (D-7) | `ImportIsolation` | 3 |
| MC-5 | Can an import mix with a write in flight, a waiting snapshot or a pending ticket-day effect? Reading says the queue is safe and the effect case cannot be reached from the interface | `ImportIsolation`, `StoredNewestOrTold` | 3 and 4 |
| MC-6 | With rejected and slow writes only, does the queue always end on the newest document or an error? Expected to hold | `StoredNewestOrTold`, `DiskNeverOlder` | 4 |
| MC-7 | Can a remount read the document before a waiting snapshot and later erase it? (D-12) | `AcknowledgedIsKept`, `DiskNeverOlder` | 4 |
| MC-8 | Can the player play on without being told when a storage call never settles, or when only the first read failed? (D-13, D-15) | `SaveSettlesOrTold` | 4 |
| MC-9 | Can a confirmed import be stored after an unreadable load? Can a commit made before hydration survive it? (D-14, D-16) | `ConfirmedImportCanBeStored`, `HydrationKeepsCommits` | 4 |
| MC-10 | For which orders of midnight, first change, win and effect are tickets missing from today's total or added to it? (D-21, D-22) | `DayTicketsExact` | 5 |
| MC-11 | Can a day be credited to the streak by a session opened after that day ended? (D-24) | `StreakOnlyFromTheDay` | 5 |
| MC-12 | Can today's reminder be kept for a solved day, or be missing for an unsolved one? (D-23) | `ReminderDayAgrees` | 5 |
| MC-13 | Can the server keep an older submission while the client considers the newest one sent? (D-26) | `BelievedCurrentIsCurrent` | 6 |
| MC-14 | Does the record converge after one failure, after two concurrent first submissions, and after a restart? The restart alone should repair it (D-27, D-28) | `RecordConverges` | 6 |
| MC-15 | Can the record keep a name the player has removed? (D-29) | `NoNameNoRecord` | 6 |
| MC-16 | Which overlaps of two or three syncs leave duplicates or reminders of an old plan? (D-33) | `ScheduledMatchesPlan` | 7 |
| MC-17 | Can the recorded time be longer or shorter than the time played? (D-36, D-37) | `RecordedTimeIsPlayTime` | 8 |
| MC-18 | Do the baseline guarantees hold under every combination of crash, failed read, date change, restart and undo? Expected to hold | `FailedLoadNeverOverwrites`, `SuccessIsMonotone`, `SolveRecordedOnce`, `DailyKeepsOpeningDate` | Baseline, with 1, 4 and 5 |

### 6.2 Defect Ledger

The same rows are in `defect-ledger.json`. "Probe" results come from throwaway tests; "by reading" marks rows that were not run.

| ID | Location | Trigger | Wrong behavior | Evidence | Category | Verification | Scenario | Known |
|----|----------|---------|----------------|----------|----------|--------------|----------|-------|
| D-1 | `src/game/useGame.ts:281-285`<br>`src/game/useGame.ts:184-187`<br>`src/screens/GameScreen.tsx:563-579` | Any saved mode: solve a board; press Undo while the train runs (or after closing the result dialog with Android Back / web Escape); press Redo. | Undo saves an unsolved draft. Redo solves the board again, but recordCompletion returns early because completionRequestedRef is still true, so the draft stays in the document and on disk. The finished board is offered again almost solved (free play shows Resume; daily Replay opens with 11 of 12 rails laid). | Only the complete* functions remove a draft and they are not called a second time. TrainRun.tsx:230 says the finished grid must not be edited under the train, but it only covers the board; the toolbox stays enabled. Probe: draft present after Undo+Redo in all six modes. ARCHITECTURE.md:222. | protocol | MC | Scenario 1 | none |
| D-2 | `src/state/ProgressProvider.tsx:326-343` | Free play: solve board A (6x6 or larger), choose 'Change settings', solve board B, go back to A's screen (still in the stack), reset it and solve A again. By reading also: resume A's returned draft (D-1) after solving B in one stroke. | freeSolves counts A a second time and pays 5 more tickets; it can be repeated by alternating A and B. | Only the last solved id is remembered (freeLastSolvedId, line 331), while line 81 promises 'once, whatever the number of replays'. tests/freePlayProgress.test.tsx only covers solving the same board twice in a row. Probe: freeSolves 2 -> 3, tickets 10 -> 15. | protocol | MC | Scenario 1 | none |
| D-3 | `src/screens/GameScreen.tsx:315-320`<br>`src/game/useGame.ts:263-285` | Daily: open Settings > Reset while the train of a solved board runs, leave the confirmation open until the daily summary replaces the game screen, then confirm. | The unmounted game's restart still runs and saves a new daily draft for the day that was just completed. | The alert callback keeps the old dispatch; dispatch only checks the session key, not whether the screen is still mounted. Probe: dailyDraft null before the confirmation, set to the completed date after it. | protocol | CR | — | none |
| D-4 | `src/screens/GameScreen.tsx:417-436`<br>`src/game/useGame.ts:161-181`<br>`src/state/ProgressProvider.tsx:227-237`<br>`src/state/ProgressProvider.tsx:260-351` | Solve archive day 20, press 'Back to the archive', open day 19, make moves, go back, press the archive's own back button (it lands on the solved day-20 board), press Undo. Same with an unsolved board left under Help > Tutorial > Menu, and with hell and weekly boards. | The old screen's board replaces the newer draft in the mode's single slot (daily, archive, weekly, free, hell), or an older grid replaces a newer one of the same campaign level. The newer progress is lost without notice. | React Navigation 7.6.4 navigate() pushes a new screen unless the target is the current one (StackRouter.tsx:369), so old GameScreens stay mounted; save*Draft never compares with what the slot holds. Probes: archiveDraft 19 -> 20, hellDraft hell-2 -> hell-1, campaign draft 7 marks -> 4, weekly draft recreated after the week was completed. | protocol | MC | Scenario 2 | none |
| D-5 | `src/screens/DailySummaryScreen.tsx:550`<br>`src/game/useGame.ts:151-153`<br>`src/state/ProgressProvider.tsx:213-225` | Solve day D, press Menu (pushes a second Home). On D+1, with the process still alive, start the daily and go back; press system Back once more to reach D's summary; press Replay. | prepareDailySession(D) sets dailyDraft to null as soon as the replay opens, so today's grid and start time are erased before any move. | prepareDailySession drops any draft with another date, also a newer one. ARCHITECTURE.md:208 only allows a new date to replace an older draft. Probe in the real App: draft D+1 present, null after Replay. | protocol | MC | Scenario 2 | none |
| D-6 | `src/state/ProgressProvider.tsx:239-258` | Two daily games are alive (D left under Tutorial > Menu, D+1 opened from the new Home and played). Go back to D and finish it with a single move. | completeDaily(D) clears dailyDraft although it holds D+1's draft, so today's progress is lost. | dailyDraft: null is unconditional (line 244); completeArchive, completeWeekly, completeFree and completeHell all check that the draft matches first (lines 274-277, 301-304, 329, 356). By reading. | protocol | MC | Scenario 2 | none |
| D-7 | `src/game/useGame.ts:104-107`<br>`src/game/useGame.ts:161-208`<br>`src/state/ProgressProvider.tsx:516-523`<br>`src/screens/GameScreen.tsx:611` | Open a game and play; Settings (inside the game) > Import > Replace; close the dialog; make one move, ask a hint, or finish the board. | The pre-import grid, start time and hint flag are written over the imported draft of that slot, and a solve made on the old board is credited to the imported save. One move on a level of a locked zone also opens that zone in the imported save. An old hell level is not counted although the result promises tickets. | replaceProgress neither ends nor re-initialises the mounted session: the init effect returns when initializedSessionRef equals sessionKey. campaignProgress.ts:46-51 counts a draft as zone progress. Probes: imported draft 9 marks -> 4 with hintUsed true; zones [T,F,F,F,F] -> [T,F,F,T,F]. | protocol | MC | Scenario 3 | none |
| D-8 | `src/components/SettingsDialog.tsx:137-149`<br>`src/components/SettingsDialog.tsx:203-205` | Import a save from the settings dialog, then touch the name field in the same dialog and leave it without typing. | The field still holds the pre-import name and its blur handler writes it over the imported name; an empty old name erases the imported one, and the player is no longer sent to the leaderboard. | nameDraft is reset only when the dialog's visible prop changes. Probe: imported 'Alice', blur saves 'Bob' under the imported playerId. | low-level | CR | — | none |
| D-9 | `src/state/ProgressProvider.tsx:516-523`<br>`src/leaderboard/LeaderboardSync.tsx:19`<br>`src/leaderboard/LeaderboardSync.tsx:46-60` | Export on copy A, import on copy B, play on B, then simply open A again (both copies stay installed). | A sends its older totals two seconds after launch and replaces B's newer record; B believes the record is current. B's former record also stays on the board under its old player id. | Both copies use the imported playerId and the submission carries no version or maximum. Probe: record 90 stars -> 3 on launch of the older copy. The orphaned record is by reading. | protocol | CR | — | none |
| D-10 | `src/state/ProgressProvider.tsx:516-523`<br>`src/app/reminders.ts:82-84`<br>`src/components/SettingsDialog.tsx:151-167` | Import a save that has reminders on into a device that has not granted notification permission. | The switch shows reminders on, permission is never requested and nothing is scheduled; granting it in the system settings and resuming the same day still schedules nothing. | Permission is requested only when the switch is turned on by hand, and the sync effect does not depend on the permission. Probe: enabled true, queued 0, requested 0. | low-level | CR | — | none |
| D-11 | `src/storage/saveCode.ts:110-116`<br>`src/components/SaveTransfer.tsx:63-91`<br>`src/storage/progressStorage.ts:17` | Import a code that contains entries this build cannot read, for example one made by a newer build with extra fields (fields were added without raising PROGRESS_VERSION). | The entries are dropped and the player only sees 'Game imported!'. Copying the save back to the newer build then loses those fields. | importSaveCode ignores parsed.recovered; unknown fields do not even set it. The same loss at start-up shows a warning (progressStorage.ts:557-559). Probe: unknown field dropped with recovered false. | low-level | CR | — | none |
| D-12 | `src/state/ProgressProvider.tsx:132-151`<br>`src/storage/progressStorage.ts:563-568`<br>`src/storage/progressStorage.ts:610-668` | The provider is mounted again in the same JS runtime (Android recreates the activity, for example after a font-size, display-size or language change) while one write is in flight and a newer snapshot waits. | The new provider reads the older document. The waiting snapshot is written afterwards, but the next commit is based on the older one and erases it. The first caller had received true and no error is shown. | loadProgress does not wait for the module-level writeQueue. ReactDelegate.kt:164-165 and 344-347 stop the surface on destroy while the JS instance survives, and Expo's manifest template does not list locale, density or fontScale in configChanges. Probe with a serial storage: memory [1], disk [1,2], disk [1] after the next commit. Not run on a device. | concurrency | MC | Scenario 4 | none |
| D-13 | `src/storage/progressStorage.ts:621-637`<br>`src/storage/progressStorage.ts:653-657`<br>`src/state/ProgressProvider.tsx:161-174` | One AsyncStorage.setItem promise never settles. | Every later snapshot merges into a waiting entry that is never written, storageError stays null and the import dialog gives no answer, so the player keeps playing without being told that nothing is stored. | The queue has no timeout and commit reports only settled writes. Probe: five completions and one import pending, error null, disk unchanged after the storage had recovered. | concurrency | MC | Scenario 4 | none |
| D-14 | `src/state/ProgressProvider.tsx:157-159`<br>`src/storage/progressStorage.ts:586-601`<br>`src/state/ProgressProvider.tsx:516-523` | The stored document is unreadable JSON or has another version; the player imports a valid code and confirms 'Replace'. | The import is kept in memory only. It is lost on exit, and the same happens at every launch until the app's data is cleared; the game offers no way out. | canPersistRef is set once at hydration and never becomes true again, even for a confirmed replacement. The player is told it was not saved. Probe: replaceProgress returns false and the raw document is unchanged, for both cases. | protocol | MC | Scenario 4 | none |
| D-15 | `src/storage/progressStorage.ts:566-576`<br>`src/state/ProgressProvider.tsx:132-159` | AsyncStorage.getItem rejects once at launch (a passing error) and storage works again a moment later. | Nothing played in that session is stored: there is no second read, every commit returns false, and the message only says that local progress is temporarily unavailable. All completions of the session are lost at exit. | Refusing to overwrite is intended (ARCHITECTURE.md:226), but no path retries the load. commit skips saveProgress while canPersistRef is false (line 157). Probe covers the failed read; the loss follows from the code. | protocol | MC | Scenario 4 | none |
| D-16 | `src/state/ProgressProvider.tsx:139-143`<br>`src/state/ProgressProvider.tsx:153-159`<br>`src/screens/HomeScreen.tsx:371-406` | A setting is changed while the document is still loading. Needs a slow getItem and a visible menu (the native splash normally covers it, SplashGate.tsx:16-20; the web build reads localStorage at once). | Hydration replaces progressRef without looking at commits made before it: the change disappears and no error is shown. | commit returns false before hydration and callers ignore it. The settings, shop, archive, statistics and leaderboard buttons are not disabled while loading, unlike the play buttons. Probe: setSoundEnabled false -> true after hydration, storageError null. | concurrency | MC | Scenario 4 | none |
| D-17 | `src/state/ProgressProvider.tsx:163-167`<br>`src/leaderboard/LeaderboardSync.tsx:24-34` | Launch with a partly invalid save on a new local day. | The sync effect commits at once (ticket day), which overwrites the original document with the cleaned one and clears the 'some data was ignored' warning before the player can read it. No copy of the original is kept. | Every successful save clears any message that does not contain 'indisponible'. Probe: storageError null -> warning -> null within the start-up renders. | low-level | CR | — | none |
| D-18 | `src/storage/progressStorage.ts:521-555` | The save holds an invalid value in a newer field (campaignStars, archiveDraft, archiveBestTimes, weeklyDraft, weeklyBestTimes, freeDraft, freeSolves, hellCleared, hellDraft, ticketDay, playerId). | The value is replaced by its default without setting recovered, so no warning is shown and the loss is saved with the next change. | Only the original fields update recovered (lines 466-506). Probe: hellCleared '12' becomes 0 without a warning of its own. | low-level | CR | — | none |
| D-19 | `src/screens/ShopScreen.tsx:222-239`<br>`src/state/ProgressProvider.tsx:169-174` | A purchase or another change fails to save while the player is on the shop, free play, archive, statistics or leaderboard screen. | Nothing on that screen says that the change was not stored; a failed purchase looks successful until the player reaches another screen. | storageError is shown only by Home, Campaign, DailySummary and Game, and the shop ignores the result of buyCosmetic and equipCosmetic. By reading. | low-level | CR | — | none |
| D-20 | `src/state/ProgressProvider.tsx:128`<br>`src/storage/progressStorage.ts:633-636` | Web only, two tabs of the same build open: play in tab 1, then change anything in tab 2. | Tab 2 writes its whole older document over tab 1's progress, and both tabs keep overwriting the same leaderboard record. | Each tab holds its own document, nothing listens to the storage event and the write does not compare versions. Outside the one-instance assumption: needs two tabs. By reading. | concurrency | CR | — | none |
| D-21 | `src/leaderboard/LeaderboardSync.tsx:23-34`<br>`src/leaderboard/stats.ts:26-32` | The app stays alive past midnight and the first document change of the new day is the one that earns tickets: a small daily drawn in one stroke, a board left one move from the end, or a first shop purchase. | startTickets is computed from the document that already contains the win, so those tickets are missing from today's total (dayTickets 0) on the game's screen and on the server. | The new day is noticed only in an effect that runs after a document change; opening a game commits nothing unless an older daily draft exists. Probe in the real App: one-stroke 4x4 daily earns 105 tickets, dayTickets 0; with one ordinary move first it is right. | protocol | MC | Scenario 5 | none |
| D-22 | `src/leaderboard/LeaderboardSync.tsx:30-33`<br>`src/state/ProgressProvider.tsx:505-514` | The local date goes back over midnight and forward again (time zone or clock change), with any document change on each date. | The start of the day is taken again, and everything earned earlier on that date disappears from today's total. | Only one day is stored and any different date resets it. ARCHITECTURE.md:206 accepts clock changes only for an application without a leaderboard. Probe: dayTickets 50 -> 0. | protocol | MC | Scenario 5 | none |
| D-23 | `src/state/DailyReminderSync.tsx:16-18`<br>`src/state/DailyReminderSync.tsx:25-45`<br>`src/app/reminders.ts:36-39` | The app stays in the foreground over midnight. (a) Solve the new day's puzzle; or (b) finish yesterday's puzzle. | (a) Nothing is synced and today's reminder fires although today is solved. (b) todayDone is true for yesterday but is applied to the new date, so today's reminder is removed although today is unsolved. | today changes only on the AppState 'active' event, while syncDailyReminders uses the real current time. HomeScreen has a midnight timer, this component does not. Probes: (a) no sync call and the reminder stays, (b) first reminder moves to the next day. | protocol | MC | Scenario 5 | none |
| D-24 | `src/screens/DailyArchiveScreen.tsx:182`<br>`src/screens/DailyArchiveScreen.tsx:193-205` | Leave the archive screen open over midnight (or resume the app on it the next day) and tap the day still marked as today. | A past day opens in daily mode: solving it adds a streak day and 25 tickets instead of an archive result of 10. The real current day stays unavailable until the screen renders again. | today is read only during render, with no timer or AppState listener, and neither useGame nor completeDaily checks the date at opening. Probe at 00:10: route mode daily for yesterday, completedDaily filled. | protocol | MC | Scenario 5 | none |
| D-25 | `src/game/useGame.ts:156-159`<br>`src/game/dailyProgress.ts:24-32` | Set the device clock back past the start of a daily, archive or weekly game, then solve it. | The duration is clamped to 0 and stored as a best time that can never be beaten; for a daily it also unlocks the under-a-minute achievement (60 tickets). | updateDailyBestTime accepts 0. Time zone changes alone do not cause it (Date.now is UTC). Probe: dailyBestTimes 0, 105 tickets. | low-level | CR | — | none |
| D-26 | `src/leaderboard/LeaderboardSync.tsx:46-60`<br>`src/leaderboard/api.ts:114-139` | A submission is slow; the player wins again; the second PATCH is applied first and the older one after it. Same when the older request reaches the 10 s client timeout and the server applies it later. | The server keeps the older name or totals while lastSentRef holds the newer ones, so the client never sends again until the next change or launch. | A second send starts while the first is in flight; there is no sequence number, single-flight rule or read-back, and aborting does not undo a request the server received. Probes: server 3 stars, client 6, no further request in one hour (both variants). | concurrency | MC | Scenario 6 | none |
| D-27 | `src/leaderboard/LeaderboardSync.tsx:50-60` | The last submission fails (offline, timeout, 5xx), then the network comes back and the player changes nothing that is ranked. | The record stays old: resetting the ref does not run the effect again, and nothing else retries. | The effect depends only on key. The comment at line 53 ('Sent again with the next change') shows that this is a choice, but it contradicts the component's stated goal (lines 12-14) and the expected convergence. Probe: no request in six hours, even after a draft save. | protocol | MC | Scenario 6 | none |
| D-28 | `src/leaderboard/api.ts:126-138` | First submission ever: PATCH A gets 404 and its POST is slow; name or totals change; PATCH B also gets 404; POST A is applied before POST B. | POST B is refused because the id exists, the failure is not retried (D-27) and the server keeps the older values. | Only a 404 has a fallback; a refused create does not go back to PATCH. The 400 answer is PocketBase's unique-id rule as mocked. Probe: server 'Bruno', client 'Lou', four requests in total. | concurrency | MC | Scenario 6 | none |
| D-29 | `src/leaderboard/LeaderboardSync.tsx:40-44`<br>`src/screens/LeaderboardScreen.tsx:128-140` | A player with a submitted record clears their name in the settings. | Nothing is sent, so the old name and totals stay public, although the setting says 'Leave empty to stay off it'. The player's own screen shows their old row together with the invitation to pick a name. | The submission is null without a name and the server's delete rule is locked (docs/leaderboard-api.md:36). locale.ts:159,589; progressStorage.ts:104. Probe: record still 'Bruno', no request. | protocol | MC | Scenario 6 | none |
| D-30 | `src/leaderboard/LeaderboardSync.tsx:23-44`<br>`src/storage/progressStorage.ts:566-576` | The saved progress cannot be read at launch and the player types a name (the leaderboard screen invites them to). | A new random player id with zero totals is sent, creating a second public record; each such launch adds another one. | The sync only waits for isLoading; it does not check that the document was loaded or can be stored. Probe: two launches, two different record ids, both with 0 stars. | protocol | CR | — | none |
| D-31 | `src/screens/LeaderboardScreen.tsx:49-55`<br>`src/screens/LeaderboardScreen.tsx:138-140` | Open a board on which the player is outside the first 50. | The player is shown as number 51 whatever their real rank is. | The own row is appended to the 50 fetched rows and the rank is its position in that list. Probe: '51. Bruno (you), 0'. | low-level | CR | — | none |
| D-32 | `src/leaderboard/api.ts:59-79`<br>`src/leaderboard/api.ts:189-197` | The server answers with headers, then the response body stalls. | The board stays on loading without end; that state has no Retry button. | The 10 s timer is cleared when the headers arrive, before response.json() is awaited. Probe: still pending after ten minutes. | low-level | CR | — | none |
| D-33 | `src/app/reminders.ts:75-109`<br>`src/state/DailyReminderSync.tsx:34-45` | The reminder plan changes twice within one native cancel/permission/channel round trip: two hour choices, or an hour choice followed by switching reminders off. | Both syncs cancel before either schedules: 14 reminders at two different hours, or 7 reminders left although the setting is off. | Syncs are started without waiting for the previous one and never check that their plan is still the latest. The next sync or launch repairs it. Probe with 80 ms native calls and changes 40 ms apart: 14 queued, then 7 queued with reminders off. | concurrency | MC | Scenario 7 | none |
| D-34 | `src/app/reminders.ts:93-101` | A streak is alive, today is unsolved, and the app is opened after the reminder hour. | The next reminder is tomorrow's and says the streak is on the line, but if it fires unchanged today was missed and the streak is already lost. | The streak text goes to index 0 of the dates, not to the last day on which the streak can still be saved. Probe: '4-day streak' text on a day whose streak would be 0. | low-level | CR | — | none |
| D-35 | `src/state/DailyReminderSync.tsx:25-45`<br>`src/app/reminders.ts:91-107` | The device changes time zone while the process stays alive and the local date stays the same. | Reminders keep their old absolute time and ring at another local hour until the date or a setting changes. | Dates are absolute and the effect does not depend on the time zone. By reading. | low-level | CR | — | none |
| D-36 | `src/game/useGame.ts:109-130`<br>`src/game/useGame.ts:156-159` | Campaign, weekly, free or hell: leave the app in the background, or open another screen over the game, then go on playing the same mounted board. | The time away counts as play time: a weekly best time of eight hours, or a lost under-target star in the campaign. | The clock is Date.now() minus a virtual start and nothing pauses it, although line 119 says that only the time actually spent on the board counts. Probe: 8 h gap recorded as 28,799,800 ms. | protocol | MC | Scenario 8 | none |
| D-37 | `src/game/useGame.ts:161-181`<br>`src/game/useGame.ts:109-138` | Open a board, study it without a move (or stop after the last move), leave, open it again and solve. | The time since the last saved move is dropped, so the recorded time is too short: weekly and daily best times, the under-target star and the under-a-minute achievement can be gained wrongly. | elapsedMs and startedAtMs are written only with a grid change; nothing is saved on opening or leaving. Probes: ten minutes of study then a one-stroke solve recorded as 50 ms (weekly); the daily start resets to the time of reopening. | protocol | MC | Scenario 8 | none |
| D-38 | `src/game/wallet.ts:40-47`<br>`src/screens/DailyArchiveScreen.tsx:193-205` | Solve a daily puzzle; on a later day tap the same (solved) day in the archive and solve it again. | The same puzzle pays 25 tickets as a daily and 10 more as an archive puzzle, and also counts towards the archive achievement. | wallet.ts:30-32 says that replaying a level never pays twice, but archiveBestTimes is counted without checking completedDaily. It may be intended (the shop lists both rewards). Probe: 45 -> 55 tickets. | low-level | CR | — | none |
| D-39 | `src/screens/GameScreen.tsx:176-184`<br>`src/screens/GameScreen.tsx:330-354` | Beat the weekly challenge or a hell level, press Replay in the result dialog and win again. | The dialog announces the tickets again (+100 or +50) although nothing more is paid. | The 'already beaten' flags are read once when the screen mounts and restart does not refresh them. Probes: message repeated, gain 0. | low-level | CR | — | none |
| D-40 | `src/game/useGame.ts:263-272`<br>`src/game/useGame.ts:299-312`<br>`src/state/ProgressProvider.tsx:194-209` | Finish a campaign level with a hint. Then either reset it in place and solve it without a hint, or leave, open it again and solve it without a hint. | The same second attempt gets two stars in the first case and three in the second. | restart keeps hintUsedRef after a completed game, while completeCampaign removes the draft that holds the flag. The comment at line 299 explains the restart only for an unfinished level. Probe: 2 stars after reset, 3 after reopening. | low-level | CR | — | none |
| D-41 | `src/components/SettingsDialog.tsx:203-205`<br>`src/components/SettingsDialog.tsx:319-323` | Android: type a leaderboard name and close the dialog with Continue, the backdrop or Back, without pressing the keyboard's Done key. | The name is not saved and the field is empty the next time; the player stays off the leaderboard without knowing why. | The name is saved only on blur or submit. The button is outside the ScrollView, and React Native's Modal renders null at once on Android when hidden (Modal.js). Probe: closed without a blur event, name ''. The native part is by reading; web and iOS probably blur first. | low-level | CR | — | none |

## 7. Reference Pointers

**How the guidance was handled**

| Priority question | Scenarios | Answer from code analysis (to be confirmed) |
|---|---|---|
| 1. Commits against slow or failing storage | 4 | The queue is right while calls settle. It fails with a remount (D-12) or a call that never settles (D-13); two tabs are separate (D-20) |
| 2. Hydration, failed or partial load | 4 | A failed load never overwrites stored data. Progress can still be lost through D-14, D-15 and D-16, and dropped data can go unnoticed through D-17 and D-18 |
| 3. Solve, restart, undo, redo, replay, leave | 1, 2, 8 | Each attempt is recorded once and restart keeps earlier success. Finished drafts come back (D-1, D-3), free boards can count twice (D-2), times can be wrong (D-36, D-37) |
| 4. Date changes | 5 | A game keeps its opening date. D-21, D-22 and D-24 break ticket and streak credit; D-5 loses today's draft |
| 5. Import while something runs | 3 | Writes and pending submissions are safe; the open game and the name field are not (D-7, D-8) |
| 6. Overlapping or failing submissions | 6 | Yes: D-26, D-27 and D-28 |
| 7. Overlapping reminder syncs | 7, 5 | Yes: D-33; also outdated without overlap, D-23 |

**Must-cover interactions**: `useGame` ↔ provider in Scenarios 1–3 and § 3.1; `commit` ↔ queue in Scenario 4; `LeaderboardSync` ↔ provider in Scenarios 3 and 5 and § 3.1.

**Key source files**
- `src/state/ProgressProvider.tsx:124-177` (hydration, `commit`), `:179-363` (drafts and completions), `:505-534` (ticket day, import, player id)
- `src/storage/progressStorage.ts:449-602` (validation, load), `:604-668` (queue)
- `src/game/useGame.ts:73-331`; `src/game/reducer.ts:342-421`
- `src/leaderboard/LeaderboardSync.tsx`, `src/leaderboard/api.ts:52-139`, `src/leaderboard/stats.ts:16-34`
- `src/state/DailyReminderSync.tsx`, `src/app/reminders.ts:24-113`
- `src/screens/GameScreen.tsx:143-460,563-636`, `HomeScreen.tsx:39-79`, `DailySummaryScreen.tsx:460-565`, `DailyArchiveScreen.tsx:176-205`
- `src/components/SettingsDialog.tsx:117-167,192-213`, `src/components/SaveTransfer.tsx:63-92`

**Documents and tests**
- `ARCHITECTURE.md` §§ 6–8, `docs/leaderboard-api.md`
- `tests/storage/progressStorage.test.ts:281-316` (queue), `tests/game/useGame.test.tsx`, `tests/leaderboard.test.ts`, `tests/freePlayProgress.test.tsx`, `tests/app/reminders.test.ts`
- GitHub: no issues; pull requests 1 to 6, all merged, none reporting these defects

**Full analysis**: `analysis-report.md`

**Constraint for later phases**: `LEADERBOARD_URL` points to `http://127.0.0.1:18090` in this checkout. Use a mocked `fetch` or a local stub and never contact the production leaderboard.
