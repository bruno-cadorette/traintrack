# Brief Coverage: traintrack

Self-audit of the spec against the requested scope and `modeling-brief.md` §2, §5 and §6.1. The "enabled in" columns were filled by parsing the cfg files. Cfg names leave out the prefix `MC_hunt_`.

**Result**: all 8 Scenarios, all 22 properties and all 18 findings have a cfg that reaches them. The outcomes below were confirmed on the final model during Spec Validation (`changelog.md`, `bug-report.md`; state counts are there). A "violated" outcome means that the *model* reaches the state; confirming a bug in the app is the job of Bug Confirmation.

## 1. Scenarios (brief §2)

| Scenario | Cfg | Outcome |
|---|---|---|
| 1 Writes from a won board | `s1_won_board`, `s1_free_twice` | violated, violated |
| 2 Sessions share one slot | `s2_shared_slot`, `s2_revived`, `s2_daily_open`, `s2_daily_complete` | all violated |
| 3 Import does not end what runs | `s3_import`, `s3_import_solve`; `s3_import_queue`; `s3_import_effects` | violated, violated; **holds**; violated (model-only schedule, see §6) |
| 4 Queue, hydration, storage | `s4_queue`, `s4_remount`, `s4_remount_erase`, `s4_load`, `s4_early_ui`, `s4_hang_live`, `s4_readfail_live`, `s4_settles_live` | `s4_queue` and `s4_settles_live` **hold**, the others are violated |
| 5 Local date | `s5_tickets`, `s5_clock_back`, `s5_streak`, `s5_reminder`, `s5_reminder_missing` | all violated |
| 6 Submissions | `s6_overlap`, `s6_name`, `s6_restart`, `s6_failure_live`, `s6_first_live`, `s6_serial_live` | `s6_restart` and `s6_serial_live` **hold**, the others are violated |
| 7 Reminder syncs | `s7_reminders` | violated |
| 8 Play clock | `s8_clock`, `s8_time_long`, `s8_time_short` | all violated |
| Baseline (MC-18) | `baseline`, `MC.cfg` | **hold** |

A Scenario has several cfgs where it has several breach kinds: BFS stops at the shallowest one, so each kind has a cfg that looks past the others.

## 2. Properties (brief §5)

All are defined in `base.tla`. "Baseline" = enabled in all 31 safety cfgs unless noted.

| Property | Enabled in | Target of | Outcome |
|---|---|---|---|
| `StoredNewestOrTold` | baseline, except `s4_remount_erase` | `s4_queue` | holds without a remount |
| `DiskNeverOlder` | baseline (`PROPERTIES`) | `s4_remount_erase` | holds without a remount |
| `AcknowledgedIsKept` | cfgs with `MaxChange > 0`: `s3_import_queue`, `s3_import_effects`, `s4_*`, `strict_mode` | `s4_remount_erase` | violated there only |
| `FailedLoadNeverOverwrites` | baseline | `baseline` | holds |
| `ConfirmedImportCanBeStored` | `s4_load`, `s4_queue`, `s4_remount`, `s3_import_queue`, `s3_import_effects` | `s4_load` | violated |
| `HydrationKeepsCommits` | `s4_remount`, `s4_early_ui`, `s4_queue`, `s4_load`, `s3_import_queue`, `s3_import_effects`, `strict_mode` | `s4_remount`, `s4_early_ui` | violated |
| `SaveSettlesOrTold` (live) | `s4_hang_live`, `s4_readfail_live`, `s4_settles_live` | same | violated, violated, holds |
| `SuccessIsMonotone` | baseline (`PROPERTIES`) | `baseline` | holds |
| `SolveRecordedOnce` | baseline | `baseline` | holds |
| `NoDraftForSolvedBoard` | `s1_won_board` | same | violated |
| `FreeBoardCountedOnce` | `s1_free_twice`, `s1_won_board` | `s1_free_twice` | violated |
| `SlotKeepsNewestGame` | `s2_shared_slot`, `s1_won_board`, `render_gap`; its parts in `s2_daily_open`, `s2_daily_complete` | `s2_*` | violated |
| `ImportIsolation` | `s3_import`, `s3_import_queue`, `s3_import_effects`, `s4_load`, `render_gap`; its parts in `s3_import_solve` | `s3_*` | violated |
| `DailyKeepsOpeningDate` | baseline | `baseline` | holds |
| `StreakOnlyFromTheDay` | `s5_streak`, `s5_tickets` | `s5_streak` | violated |
| `DayTicketsExact` | `s5_tickets`, `s5_clock_back` | same | violated |
| `ReminderDayAgrees` | `s5_reminder`, `s7_reminders`; its half in `s5_reminder_missing` | `s5_*` | violated |
| `BelievedCurrentIsCurrent` | `s6_overlap` | same | violated |
| `RecordConverges` (live) | `s6_failure_live`, `s6_first_live`, `s6_serial_live` | same | violated, violated, holds |
| `NoNameNoRecord` | `s6_name` | same | violated |
| `ScheduledMatchesPlan` | `s7_reminders`, `s5_reminder`, `s5_reminder_missing` | `s7_reminders` | violated |
| `RecordedTimeIsPlayTime` | `s8_clock`; its halves in `s8_time_long`, `s8_time_short` | same | violated |

Added beyond the brief: `NoWriteWithoutPermission` and `SerialSubmissionsAreCurrent` (baseline), `CompletedDraftStaysRemoved` (an old session re-creates the draft of a board that another session completed, the last variant of D-4), and structural invariants.

**Fairness** (`LiveSpec` in `MC.tla`): weak fairness on three independent processes: the JavaScript event loop (all its non-fault steps), AsyncStorage settling its promises, and the server handling requests it received. No strong fairness, and none on a fault. The property gets its own run without `SYMMETRY`, `VIEW` or `CONSTRAINT`. Both controls finish, and their premises are reachable (`NoCommitInv` and `NoSubmissionInv` are violated), so the passes are not vacuous.

## 3. Findings (brief §6.1)

| ID | Ledger | Cfg | What the model shows |
|---|---|---|---|
| MC-1 | D-1 | `s1_won_board` | Reached. Undo then Redo is not the only way: changing the solved board and undoing that change does it too |
| MC-2 | D-2 | `s1_free_twice` | Reached with two boards in the stack. A control run without stacked screens also reached the variant the ledger has "by reading" (resume the draft that D-1 brought back) |
| MC-3 | D-4, D-5, D-6 | `s2_*` | All three reached separately. Validation split D-4 by cause: same board, another archive day, hell level or free board, campaign grid (`output/cfg/MC_var_s2_*.cfg`) |
| MC-4 | D-7 | `s3_import`, `s3_import_solve` | Draft and completion variants reached |
| MC-5 | — | `s3_import_queue`, `s3_import_effects` | The queue never mixes documents. The ticket-day effect can, but only if an import runs between a render and its effects |
| MC-6 | — | `s4_queue`, `s4_settles_live` | Holds: 5.1 million states, complete |
| MC-7 | D-12 | `s4_remount`, `s4_remount_erase` | Both steps reached: the change is missing in memory, then erased from storage after its caller got `true` |
| MC-8 | D-13, D-15 | `s4_hang_live`, `s4_readfail_live` | Both reached. For D-15 this depends on the reading that "unavailable for the moment" does not tell the player that later changes are lost |
| MC-9 | D-14, D-16 | `s4_load`, `s4_early_ui` | Both reached |
| MC-10 | D-21, D-22 | `s5_tickets`, `s5_clock_back` | Both reached; D-21 with a solve or a first purchase |
| MC-11 | D-24 | `s5_streak` | Reached |
| MC-12 | D-23 | `s5_reminder`, `s5_reminder_missing` | Both directions reached |
| MC-13 | D-26 | `s6_overlap` | Reached; one change that overlaps with the submission made at launch is enough |
| MC-14 | D-27, D-28 | `s6_failure_live`, `s6_first_live`, `s6_restart`, `s6_serial_live` | D-27 and D-28 reached. A process without overlap or failure always ends on the current submission, which covers a restart (1.6 million states, complete) |
| MC-15 | D-29 | `s6_name` | Reached |
| MC-16 | D-33 | `s7_reminders` | Reached. Resuming on a new day while the launch sync runs is a further trigger |
| MC-17 | D-36, D-37 | `s8_*` | Both directions reached |
| MC-18 | — | `baseline`, `MC.cfg` | Holds, both complete (see `bug-report.md`) |

## 4. Requested scope

**Priority questions of the guidance**

| Question | Where |
|---|---|
| 1 Quick commits, slow or failing writes | `s4_queue`, `s4_settles_live`, `s4_hang_live`, `s4_remount*` |
| 2 Progress before or without a good load | `s4_early_ui`, `s4_load`, `s4_readfail_live`; every load outcome is in `MCDisksAll` |
| 3 Solve, restart, undo, redo, replay, leave | `baseline`, `s1_*`, `s2_*`, `s8_*` |
| 4 Date changes | `s5_*`, `s2_daily_*`, `baseline` |
| 5 Import while something runs | `s3_*`, `s4_load`, `s6_restart` |
| 6 Submissions | `s6_*` |
| 7 Reminder syncs | `s7_reminders`, `s5_reminder*` |

**Must-cover interactions**

| Interaction | Where |
|---|---|
| `useGame` ↔ `ProgressProvider`, React state versus `progressRef` | `ref` and `ui` are separate; `InitSession` reads `ui`, then `prepareDailySession` reads `ref`. `render_gap` drops the assumption that a new screen renders all pending updates |
| `commit` ↔ write queue | `EnterCommit`, `StartWrite`, `FinishWrite`, `FailWrite`, `Crash(applied)`; `s4_*` |
| `LeaderboardSync` ↔ provider: id, ticket day, import | `EffPlayerId`, `EffTicketDay`, `EffSubmit`; `s6_restart` starts without an id and combines import, new day and kill |
| Slow or rejected `setItem`; kill at any point | `FailWrite`, `HangWrite`, `Crash` in any state between two JavaScript turns |
| React effect order | One action per effect, in tree order, not interruptible |
| Strict-mode remounts | `strict_mode`: a change made between the two loads is lost. The app does not use StrictMode, so this is a warning for the future, not a finding |
| In-flight HTTP requests | "Server handles" and "client sees" are two steps; a timed-out request can still be applied |

## 5. Not covered, and why

| What | Reason |
|---|---|
| Ledger rows with verification `CR` (D-3, D-8 to D-11, D-17 to D-20, D-25, D-30 to D-32, D-34, D-35, D-38 to D-41) | Go to Bug Confirmation directly (brief §6.2) |
| Two browser tabs (D-20), two devices (D-9) | Outside the one-instance assumption |
| Zone locks, achievement rewards other than the first purchase, language, puzzle rules | Brief §3.2; pure functions of the document |
| Commits that touch only unmodeled fields | `CommitOther` exists for trace validation; its budget is 0 in the cfgs |
| `SolvedEffect` outside `MC.cfg`, `baseline`, `s4_early_ui`, `s4_load` | Needs a draft that is already solved, which the game never writes (`NoSolvedDraftSaved`). Those four cfgs start from such a save (`SolvedDraftDoc` in `MCDisksAll`), added during validation |
| Notification permission refused | Constant `NotifGranted`; always TRUE in the cfgs (D-10 is `CR`) |

## 6. Reading the results

- **Scheduling gates.** `EagerReact`, `EagerIO`, `EarlyUI`, `StaleMenus` and `WaitTicketDay` (header of `MC.tla`) limit *when* the player acts, never what an action does. A cfg that holds, holds for its gates and bounds only.
- **Three cfgs allow schedules that the shipped app probably cannot produce**: `s3_import_effects`, `render_gap` and `strict_mode`. Their violations need that check first.
- **`s4_early_ui`** assumes a visible menu while the save loads. On phones the splash screen normally covers it.
- **Trivially true invariants.** `AcknowledgedIsKept` needs `MaxChange > 0`, and `SerialSubmissionsAreCurrent` needs the leaderboard. The cfgs say so where they are idle.
- **No combined exhaustive run.** No complete run has every part switched on. A random simulation did (all modes, import, dates, leaderboard, reminders, kills and storage faults, without remounts): 27,404 behaviors of about 127 steps, no baseline violation.

## 7. Checks of the spec itself

| Check | Result |
|---|---|
| Variable assignment analysis on `base.tla` | Clean, except one false alarm on the temporal property `SuccessIsMonotone` |
| Controls: the trigger of a Scenario removed | The invariant then holds, over complete state spaces. No menu above a game: `SlotKeepsNewestGame`, `CompletedDraftStaysRemoved`, `StreakOnlyFromTheDay`. One free board: `FreeBoardCountedOnce`. Never leaving the board: `RecordedTimeIsPlayTime`. Ticket day started before playing: `DayTicketsExact`. No new day and no overlapping sync: `ReminderDayAgrees`, `ScheduledMatchesPlan`. Batched rendering: `render_gap` without its violation. For Scenario 3, `s3_import_queue` (imports without a mounted game) is the control |
| `Trace.tla` on synthetic traces | See `instrumentation-spec.md`, end of Section 3 |
| Trace validation on the real app | 40 of 40 traces accepted (`harness/trace-coverage.md`) |

The control cfgs of spec generation were temporary; validation kept its own in `output/cfg/MC_var_ctl_*.cfg`. Each one is a hunt cfg with the trigger's budget set to 0 (`MaxMenu`, `MaxAway`, `MaxMidnight`) or its gate closed.
