# Instrumentation guide: traintrack

For adjusting the harness when trace validation reveals a problem. Which actions are covered is in [trace-coverage.md](trace-coverage.md).

## Commands

Run from `.specular-output/`.

| Task | Command |
|---|---|
| Everything: instrument, typecheck, run, replay, recount, clean up (4 to 5 minutes) | `bash harness/run.sh` |
| Only some scenarios (name contains the word), without the recount | `bash harness/run.sh reminder` |
| Keep the checkout instrumented afterwards | `KEEP=1 bash harness/run.sh reminder` |
| Instrument / take out again | `harness/apply.sh` / `harness/clean.sh` |
| Replay traces; `-v` prints the last state TLC reached | `python3 harness/validate.py -v traces/x.ndjson` |
| Recount coverage, write `trace-coverage.md` | `python3 harness/coverage.py` |
| Ledger rows only | `python3 harness/reach.py` |
| Does the spec notice a wrong value? (8 minutes) | `python3 harness/mutation_check.py` |

The source is `specular/.checkout`; set `TRAINTRACK_SRC` for another checkout. Ports 18090 and 18091 must be free.

`validate.py` accepts a trace only if TLC reports no error **and** visited one state per event. The MCP tool `run_trace_validation` returns `"success": true` even when TLC found a mismatch: read its `status`.

## Parts

| File | What it does |
|---|---|
| `patches/instrumentation.patch` | Emit points in 17 source files of the app |
| `src/app/trace.ts` → `src/specular/trace.ts` | `traceEvent(name, detail)` and `probes`: the app's own refs, promises and timer handles. Does nothing without a recorder |
| `src/tests/` → `tests/specular/` | `recorder.ts` builds each line; `values.ts` maps dates, ids, grids and tickets to numbers; `app.tsx` drives the app; `scenarios/` has one file per trace |
| `src/tests/device/` | Stand-ins for native modules: SQLite storage thread, notifications, alert dialog, app state |
| `src/server/leaderboard-stub.mjs` | The server on 127.0.0.1:18090. It holds every request until the scenario says what happens |
| `src/run-scenarios.mjs` | One jest process per app process. After a `kill()` (real SIGKILL) it starts the next phase, which continues the trace |

Everything written in JavaScript is real: the app, React Navigation, AsyncStorage's and expo-notifications' own code, `AppState`, `BackHandler`, `Alert`. `fetch` refuses any address but the stub, and `apply.sh` refuses a checkout whose `config.ts` points elsewhere.

## Emit points (line numbers after `apply.sh`)

| Event | Where |
|---|---|
| `StartWrite`, `FailWrite`, `FinishWrite` | `src/storage/progressStorage.ts:639`, `:643`, `:646` |
| `HydrateRead`; `HydrateReadFail` | `progressStorage.ts:581`, `:590`, `:597`; `:572` |
| `HydrateApply` | `src/state/ProgressProvider.tsx:151` |
| `Crash`, `Remount` | `ProgressProvider.tsx:138` emits `ProviderMount`; the recorder names it `Crash` in the first mount of a relaunched process, `Remount` in a later mount of the same one, nothing at the first launch |
| `SetReminder`, `BuyCosmetic`, `SetPlayerName`, `Import`, `SetPreference` | `ProgressProvider.tsx:389`, `:426`, `:523`, `:545`, `:589` |
| `CommitOther` | `ProgressProvider.tsx:439`, `:454`, `:467`, `:496`, `:509`, `:572`, `:601`, `:612` |
| `Render`, `Resume`, `EffReminder` | `src/state/DailyReminderSync.tsx:34`, `:47`, `:66` |
| `CancelDone`, `ScheduleDone` | `src/app/reminders.ts:84` (will schedule) or `:87` (returns), `:115` |
| `EffPlayerId`, `EffTicketDay`, `EffSubmit`, `TimerFires` | `src/leaderboard/LeaderboardSync.tsx:31`, `:37`, `:59`, `:69` |
| `ClientSees` | `LeaderboardSync.tsx:71` (ok), `:79` (400); `src/leaderboard/api.ts:137` (404) |
| `ClientTimeout`, `NetworkFails` | `LeaderboardSync.tsx:79`, told apart by `rejectionEvent` in `trace.ts` |
| `InitSession`, `Move`/`Undo`/`Redo`/`Restart`, `MarkHintUsed`, `SolvedEffect` | `src/game/useGame.ts:178`, `:311`, `:338`, `:358` |
| `OpenDaily` | `src/screens/HomeScreen.tsx:258`, `:267`; `DailyArchiveScreen.tsx:213` |
| `OpenWeekly`, `OpenHell` | `HomeScreen.tsx:298`, `:367` |
| `OpenArchive`, `ReopenMenu` | `DailyArchiveScreen.tsx:217`, `:199` |
| `OpenFree`, `ResumeFree`; `OpenCampaign` | `FreePlayScreen.tsx:255`, `:198`; `CampaignScreen.tsx:355` |
| `ShowSummary`, `NextBoard`, `OpenMenu` | `GameScreen.tsx:235`; `:386`, `:404`, `:416`; `:428`, `:441`, `:617` |
| `ReplayDaily`, `OpenMenu` | `DailySummaryScreen.tsx:556`; `:469`, `:567` |
| `Back` | Each `goBack()` button; the system back button at `src/app/navigation.tsx:61` |
| `Midnight`, `DateStepBack`, `ReminderHourPasses`, `GoAway`, `Tick`, `HangWrite`, `ServerHandles` | Not in the app: `recorder.ts`, called by `app.tsx` |

## Differences from `instrumentation-spec.md`

- `StartWrite` is emitted right after `setItem` was called, not before, in the same synchronous turn. The promise then exists and can be read for `inflight`.
- `ClientSees` with `ok` is emitted in a `then` on the submission's promise, not inside `submitScore`, so that `reqs` counts promises that are really settled.
- Added fields, all compared in `Trace.tla`: `state.waitingDoc` (when a write waits), `ui.day`, `today` on `Resume`, `loads` on the three loading events, `err` on `HydrateApply`, and `ui`, reminders and submissions on `Crash` and `Remount`.
- Capture is full everywhere: one thread, so every event carries the whole `state`.

## How to change things

**Add a field to an event.** Pass the raw value at the emit point: `traceEvent('Import', { imported: next, foo })`. Turn it into a trace value in the event's `case` in `recorder.ts` (`receive`). Compare it in the event's wrapper in `Trace.tla`. For all events: extend `state()` in `recorder.ts` and `ValidatePostState`.

**Add a value that lives in the app.** Hand the ref, promise or handle to `probes` where the app creates it and read it in `recorder.ts`. Do not keep a copy.

**Add an event.** Copy a neighbour: `traceEvent('Name')` after the action's synchronous code. `recorder.ts` needs a `case` only for extra fields. Then add the wrapper to `Trace.tla`, `TraceNext`, and the texts in `coverage.py`.

**Move a capture point.** Move the `traceEvent` line. The snapshot is taken when it runs, so before or after a mutation decides what it shows. In `commit` functions the ref is already new when `commit(...)` returns its promise.

**Keep a change to the emit points.** `KEEP=1 bash harness/run.sh x`, edit the app's files in the checkout, then `harness/refresh-patch.sh`. `clean.sh` refuses while such edits are not saved. Edit everything under `src/` in `harness/`, not the copies.

**Add a scenario.** Copy a file in `src/tests/scenarios/`; file name, scenario name and trace name are the same. List the modes it uses; anything a document holds outside them is an error, never dropped.

## Good to know

- **Time.** The app runs on jest's clock, promises and I/O are real, `ts` is real time. `pass` lets time go by with timers, `sleep` without them (app in the background). Both report midnights, reminder hours and clock units themselves.
- **Storage faults.** `holdWrites`, `holdAll`, `breakWrites` and `breakAll` lock the database file from a second connection, `release` unlocks it.
- **Order of effects.** React runs under `act()`: a render and its effects are one turn. A schedule with an event between them cannot be produced here.
- **Grid values.** A gesture that only sets marks does not change the model's grid value, and `Move` cannot match it. Hint scenarios therefore start from a stored board whose next hint lays a rail (`gridBeforeRailHint`).
- **Frozen screens.** Covered screens are suspended; when they come back, React runs their layout effects again. A "first render" emit point needs a ref (see `ReopenMenu`).
- **Solved draft.** `solved_draft` starts from a stored draft that is already solved. The game never writes one, but it loads one; this is the only way to reach `SolvedEffect`.
- **Failures.** The runner prints the log and keeps the work directory; an incomplete trace never reaches `traces/`.
