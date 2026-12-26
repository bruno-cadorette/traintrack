# Analysis Report: traintrack

Audit trail for `modeling-brief.md` and `defect-ledger.json`. Source: `bruno-cadorette/traintrack` at `cef87827ebebcf609c45ca4ea4c9c02cfe150f19`. Paths are relative to the repository root.

**Result**: 41 suspected defects, 22 of them covered by eight Scenarios (`MC`) and 19 for code review and tests (`CR`). None is confirmed yet; that is Bug Confirmation's task. The save queue, the opening date of daily games and the protection of stored data after a failed load looked correct.

## 1. Coverage

| Item | Count |
|---|---|
| Commits in the repository | 67 |
| Commits touching core files | 31, all reviewed (see the note below) |
| Bug-fix commits touching core files | 1 (`901a3eb`) |
| Commits whose message matches "fix" or "bug" | 4: one core fix (`901a3eb`), one merge of web fixes (`d15b570`), and two where the word means something else (`11c88c7`, `c87ac83`) |
| Commits matching race, deadlock, panic, crash, corrupt, leak, inconsistent, wrong, correctness | 0 |
| GitHub issues collected / read / confirmed / excluded | 0 / 0 / 0 / 0 (the project has none) |
| Pull requests | 6, all merged; descriptions read, no comments or reviews; none open |
| Persistent findings from earlier runs | none (lookup returned an empty list) |
| Core files read in full | 20 (about 3,700 lines), plus the calling screens and dialogs |
| Independent component reviews | 3 (storage and import; session and dates; synchronizers) |
| Probe tests | 67 in total, all passing: 24 session, 20 synchronizers, 20 storage, 1 calendar, 2 additional |
| Developer markers (TODO, FIXME, HACK, XXX) in `src` | 0 |

Notes:
- For commits that only added code, the added lines were read in the current files and the removed lines in the diffs. The diffs of `4be3dc0`, `647c0eb`, `36c5cc4`, `b3cd26e`, `f237ab9`, `901a3eb`, `985d61b`, `ff02183` and `0f31d61` were read more closely.
- GitHub was used read-only through the REST API. Nothing was sent to any leaderboard server.
- The repository was not changed. Probes ran in copies under `/tmp/audit-session`, `/tmp/audit-sync`, `/tmp/audit-storage` and `/tmp/ca-probe`. These are temporary and are not part of the handoff. The only source difference is one added `export` keyword in the session copy of `src/content/hints.ts`.

## 2. Classification and structure

**Category A.** See the brief, § 1. Atomic steps are the code between two `await` points; `commit` is atomic up to entering the queue.

| Actor | Trigger | Reads | Writes |
|---|---|---|---|
| Game session (`useGame`) | Player actions | React state at initialization, then its own refs | Drafts, completions |
| Settings, shop, import | Player actions | React state, own form fields | Settings, purchases, whole document |
| `LeaderboardSync` effect 1 | Document change, end of loading | Rendered document, current date | `playerId`, `ticketDay` |
| `LeaderboardSync` effect 2 | Change of the submission key, then 2 s | Key string | HTTP record, `lastSentRef` |
| `DailyReminderSync` | Plan change, AppState `active` | Rendered document, its own `today` | Scheduled notifications |
| `AchievementToaster` | Document change | Rendered document | `seenAchievements` |
| Write queue | Previous write settled | Newest waiting snapshot | AsyncStorage key |
| `HomeScreen` | Midnight timer, AppState `active` | Current date | Its own selection only |

## 3. Bug archaeology

There is no reported bug to group, so history was used to date each mechanism and to see which guards were added on purpose.

| Commit | Summary | Relevance |
|---|---|---|
| `4be3dc0` | Initial commit | Completion latch, single daily draft, `prepareDailySession`, serial writes |
| `647c0eb` | Timer | Daily start time saved with the draft, so only after a first move (D-37) |
| `36c5cc4` | "stuff" | Version 2 format, best times, unconditional `dailyDraft: null` next to them |
| `b3cd26e` | Remove dead code | New storage key, version 1 dropped, completed days without a time are removed on load |
| `f237ab9` | Sound | Coalescing write queue |
| `901a3eb` | Fix | Only core bug fix: a drag from a blank cell keeps its origin open (reducer, outside the Scenarios) |
| `0f31d61` | Stars, zones, archive, reminders | Virtual start clock, archive slot, `DailyReminderSync` |
| `6009f5a` | Shop | Tickets derived from progress; notifications loaded on demand |
| `7ce2e30`, `4069137`, `c87ac83` | Weekly, free, hell | Three more single-slot modes using the same latch |
| `2cbbbd9` | Leaderboard | `ticketDay`, `playerId`, debounced submission |
| `6bd742d`, `e6e2fc3` | PocketBase records | One `PUT` became `PATCH`, then `POST` on 404 |
| `6dad155` | Save codes | `replaceProgress`, with no change to `useGame` |
| `a909d13`, `454f4b5` | Web fixes | Pointer drag and in-app alerts; outside the scope |
| `cef8782` | Local leaderboard URL | Made for this run |

**Pattern**: features were added by reusing the mechanisms of the first two modes. The latch, the single slot and the "read the date where needed" habit were safe with one daily game and became fragile with six modes, a deeper navigation stack and a leaderboard.

## 4. Findings

Full rows are in the ledger. This section records how each was checked. "Probe" gives the observed values; "Reading" means that it was not run.

### Scenario 1: writes from a board already won

| ID | Check |
|---|---|
| D-1 | Probe in the real `App`: after Undo and Redo the board is solved and the draft is back in daily, weekly, archive, free, hell and campaign; the stored document was checked for all but daily. Compensation looked for: only `complete*` removes drafts, and the latch blocks a second call. With reduced motion there is no train run, so the remaining way is closing the result dialog |
| D-2 | Probe: `freeSolves` 1, 2, then 3; tickets 15 for two boards |
| D-3 | Probe: `dailyDraft` null when the summary is open, completed date after confirming |

### Scenario 2: several sessions, one slot

| ID | Check |
|---|---|
| D-4 | Probes: stack `Home, DailyArchive, Game(20), DailyArchive`; the archive's back button lands on day 20; Undo changes the slot from 19 to 20. Hell, weekly and campaign variants also run; free play by reading |
| D-5 | Probe in the real `App`, run in two independent harnesses: draft for D+1 present, null after Replay on D's summary |
| D-6 | Reading: line 244 against lines 274-277, 301-304, 329 and 356 |

### Scenario 3: import

| ID | Check |
|---|---|
| D-7 | Probes through the settings dialog: stored marks 9, then 4 after one hint, `hintUsed` true. Locked zone 4 becomes open after one move. Leaving without a move is safe |
| D-8 | Probe: field shows the old name; blur stores it under the imported id |
| D-9 | Probe: record 90 stars becomes 3 when the older copy starts. The orphaned record is by reading |
| D-10 | Probe: switch on, 0 permission requests, 0 scheduled, still 0 after granting and resuming on the same day |
| D-11 | Probe: an unknown field is dropped with `recovered` false. The round trip through an older build is by reading |

### Scenario 4: storage

| ID | Check |
|---|---|
| D-12 | Probe with a serial storage of 100 ms per call: callers true and true, memory `[1]`, disk `[1,2]`, then `[1]` after the next commit. Activity recreation is by reading `ReactDelegate.kt` and Expo's manifest template; no device was used |
| D-13 | Probe: no caller settles, `storageError` null, disk unchanged. AsyncStorage normally rejects instead, so this is unlikely |
| D-14 | Probe for unreadable JSON and for version 3: `replaceProgress` false, raw text unchanged |
| D-15 | Probe for the failed read; the loss is by reading. The refusal to overwrite is intended, the missing second attempt is the finding |
| D-16 | Probe: the change is gone after hydration, `storageError` null. Hard to reach: the splash screen covers the menu on phones |
| D-17 | Probe: `storageError` null, warning, null during start-up; the cleaned document is already stored |
| D-18 | Probe for `hellCleared`; the other fields by reading |
| D-19 | Reading: `storageError` is used only in four screens |
| D-20 | Reading. Needs two tabs, reported separately as the guidance asks |

### Scenario 5: dates

| ID | Check |
|---|---|
| D-21 | Probes: provider level, a real 4x4 daily in one drag, and the real `App`: 105 tickets earned, `startTickets` 105, `dayTickets` 0. Control with one move first: correct |
| D-22 | Probe: `dayTickets` 50, then 0 after one date back and forth |
| D-23 | Probes: (a) no sync call after the solve, the reminder for the solved day stays; (b) the first reminder jumps to the next day. A resume before the hour repairs (a) |
| D-24 | Probe at 00:10: route `daily` for the previous date; `completedDaily` filled |
| D-25 | Probe: best time 0 and the under-a-minute reward |

### Scenario 6: leaderboard

| ID | Check |
|---|---|
| D-26 | Probes: out-of-order answers, and a request applied after the client timeout. Server 3, client 6, 2 requests in one hour |
| D-27 | Probe: 2 requests in six hours. A restart sends again, because `lastSentRef` starts empty |
| D-28 | Probe with a mocked unique-id rule: server keeps the first name. PocketBase itself was not run |
| D-29 | Probe: record keeps the name; the screen shows the old row and the invitation together |
| D-30 | Probe: two launches with a failing read send two new record ids with 0 stars |
| D-31 | Probe: "51. Bruno (you), 0" |
| D-32 | Probe at API level: pending after ten minutes. Changing tabs starts a new request |

### Scenario 7: reminders

| ID | Check |
|---|---|
| D-33 | Probe with 80 ms native calls: 14 scheduled after two quick hour changes; 7 left after a change followed by switching off. If the second cancel comes after the first schedule, the result is right |
| D-34 | Probe: "4-day streak" text for a day whose streak would be 0 |
| D-35 | Reading |

### Scenario 8: play clock

| ID | Check |
|---|---|
| D-36 | Probe: 28,799,800 ms after an 8-hour gap. The gap was simulated by moving the clock |
| D-37 | Probes: weekly 50 ms after ten minutes of study; the daily start is not stored before the first move |

### Outside the Scenarios

| ID | Check |
|---|---|
| D-38 | Probe: 45, then 55 tickets. Possibly intended; the code comment says otherwise |
| D-39 | Probes for weekly and hell; free play uses the same pattern (reading) |
| D-40 | Probe: 2 stars after a reset, 3 after reopening. Which one is intended is unclear |
| D-41 | Probe for the missing save on close; Android's behavior by reading `Modal.js` |

## 5. Excluded candidates

| Candidate | Why it was excluded |
|---|---|
| An older snapshot is stored after a newer one | Writes are serial, and `commit` updates the ref and enters the queue in one step (`ProgressProvider.tsx:153-162`, `progressStorage.ts:621-667`) |
| A failed write is hidden from merged callers | They await the same operation and all get `false`; the next success stores the whole document. Probed |
| Import while a write is in flight mixes documents | The import waits behind it, and later commits start from the imported ref |
| An old score is sent after an import during the 2 s delay | The changed key clears the timer (`LeaderboardSync.tsx:59`). Probed |
| The ticket-day or player-id effect applies old values to an imported save | It needs an import between a render and its effects. React flushes pending effects before the next render, and an import takes several taps. Kept as model question MC-5 |
| Two player ids are created | `setPlayerId` decides against the ref (`ProgressProvider.tsx:525-532`) |
| A completion is recorded twice by `dispatch` and the effect | Both use the same latch (`useGame.ts:184-187,322-331`) |
| Restart removes an earlier success | It only saves a draft; stars and times are merged with the best value |
| Campaign, daily, weekly or hell pay twice | Keyed by id, date or week; hell advances only by the next level (`ProgressProvider.tsx:358-359`) |
| A late failure of an older request clears the newer mark | Guarded (`LeaderboardSync.tsx:54`) |
| Strict-mode double hydration | Neither the app nor Expo's launch code uses `StrictMode`. The same mechanism is covered by D-12 |
| Setters return `true` for a value whose write failed earlier | Real, but no caller reads that result; only `SaveTransfer` reads one, and `replaceProgress` always commits |
| Buying twice, or with too few tickets, through an old confirmation | `buyCosmetic` checks ownership and balance again (`ProgressProvider.tsx:404-412`) |
| Yesterday's unfinished daily draft is lost when today's opens | Documented (`ARCHITECTURE.md:208`) |
| A daily finished after midnight counts for its opening day | Documented (`ARCHITECTURE.md:205`) and expected by the guidance |
| Completed days without a time are removed on load | Deliberate, with a test (`progressStorage.test.ts:132-140`) |
| The last gesture is lost when the process is killed | Documented (`ARCHITECTURE.md:224`) |
| `hellCleared` 9999 becomes 9998 on load | Deliberate cap so that the next level id stays valid (`progressStorage.ts:545-548`); needs 9,999 solved boards |
| Validator rejects the game's own grids | 317 initial grids from all modes survived a round trip. Probed |
| Damaged or truncated save codes are accepted | Rejected as "damaged"; covered by tests |
| ISO weeks, day shifts and the midnight timer target | 12,000 consecutive days agree with an independent calculation. Probed |
| Late answers after changing the leaderboard tab | Ignored through the `active` flag (`LeaderboardScreen.tsx:82-104`) |
| No authentication on the leaderboard | Documented choice, excluded by the guidance |

## 6. Limits

- No phone, emulator or real PocketBase was used. Statements about Android's activity, modal and notification behavior come from library sources; the 400 answer for a duplicate id comes from a mock.
- The session probes replaced the puzzle board with a stub that calls the same callbacks, so they show the logic and not the gestures.
- How often each interleaving happens in practice was not measured. D-12, D-13, D-16, D-28 and D-33 need slow native or network calls.
- Three findings depend on what the author intends: D-27 (no retry), D-38 (archive reward for a solved daily) and D-40 (hint after a win).
