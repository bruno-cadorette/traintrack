# Instrumentation guide: traintrack

For adjusting the harness when trace validation reveals a problem. Which actions are covered is in [trace-coverage.md](trace-coverage.md).

## Commands

Run from `specular/`, after `prepare.sh`.

| Task | Command |
|---|---|
| Everything: instrument, typecheck, run, replay, recount, clean up (about 10 minutes) | `bash harness/run.sh` |
| Only some scenarios (name contains the word), without the recount | `bash harness/run.sh reminder` |
| Keep the checkout instrumented afterwards | `KEEP=1 bash harness/run.sh reminder` |
| Instrument / take out again | `harness/apply.sh` / `harness/clean.sh` |
| Replay traces; `-v` prints the last state TLC reached | `python3 harness/validate.py -v traces/x.ndjson` |
| Recount coverage, write `trace-coverage.md` | `python3 harness/coverage.py` |
| Finding rows only: old triggers must hold, new ones must break | `python3 harness/reach.py` |
| Does the spec notice a wrong value? (20 minutes) | `python3 harness/mutation_check.py` |

The source is `specular/.checkout`, made by `prepare.sh`; set `TRAINTRACK_SRC` for another checkout. Ports 18090 and 18091 must be free.

`validate.py` accepts a trace only if TLC reports no error **and** visited one state per event. The MCP tool `run_trace_validation` returns `"success": true` even when TLC found a mismatch: read its `status`.

## Parts

| File | What it does |
|---|---|
| `patches/instrumentation.patch` | Emit points in 18 source files of the app. Rebased on `ed7b97c` by symbol; `config.ts` (local leaderboard address) is not part of it |
| `src/app/trace.ts` → `src/specular/trace.ts` | `traceEvent(name, detail)` and `probes`: the app's own refs, promises and timer handles. Does nothing without a recorder |
| `src/tests/` → `tests/specular/` | `recorder.ts` builds each line; `values.ts` maps dates, ids, grids and tickets to numbers; `app.tsx` drives the app; `scenarios/` has one file per trace |
| `src/tests/device/` | Stand-ins for native modules: SQLite storage thread, notifications, alert dialog, app state |
| `src/server/leaderboard-stub.mjs` | The server on 127.0.0.1:18090. It holds every request until the scenario says what happens |
| `src/run-scenarios.mjs` | One jest process per app process. After a `kill()` (real SIGKILL) it starts the next phase, which continues the trace |

Everything written in JavaScript is real: the app, React Navigation, AsyncStorage's and expo-notifications' own code, `AppState`, `BackHandler`, `Alert`. `fetch` refuses any address but the stub, and `apply.sh` refuses a checkout whose `config.ts` points elsewhere.

## Emit points

Listed by symbol in `spec/instrumentation-spec.md`, section 2; the patch is the reference. New for `ed7b97c`: reading again (`RetryRead`, `LateWrite`), `SlowWrite`, `ImportBackup`, leaving and returning (`LeaveSession`, `ReturnSession`, `ReturnKeeps`, `LeaveClosed`), `BackToMenu`, `BackToMap`, `SyncTurn`, `SendStarts`, `ServerHandlesLate`, and `newTicketDay`, which only registers a number.

- `GoAway` and `Resume` come from an `AppState` listener of the recorder that is registered before the app's own.
- The send effect keeps its state in closure variables. `probes.job` and `probes.sends` are set at the lines that change them.
- `ClientSees` is emitted after the `GET` when a write follows, otherwise at the end of `deliver()`, when `settledKeyRef` has its new value.
- Capture is full everywhere: one thread, so every event carries the whole `state`.

## How to change things

**Add a field to an event.** Pass the raw value at the emit point: `traceEvent('Import', { imported: next, foo })`. Turn it into a trace value in the event's `case` in `recorder.ts` (`receive`). Compare it in the event's wrapper in `Trace.tla`. For all events: extend `state()` in `recorder.ts` and `ValidatePostState`.

**Add a value that lives in the app.** Hand the ref, promise or handle to `probes` where the app creates it and read it in `recorder.ts`. Do not keep a copy.

**Add an event.** Copy a neighbour: `traceEvent('Name')` after the action's synchronous code. `recorder.ts` needs a `case` only for extra fields. Then add the wrapper to `Trace.tla`, `TraceNext`, and the texts in `coverage.py`.

**Move a capture point.** Move the `traceEvent` line. The snapshot is taken when it runs, so before or after a mutation decides what it shows. In `commit` functions the ref is already new when `commit(...)` returns its promise.

**Keep a change to the emit points.** `KEEP=1 bash harness/run.sh x`, edit the app's files in the checkout, then `harness/refresh-patch.sh`. `clean.sh` refuses while such edits are not saved. Edit everything under `src/` in `harness/`, not the copies.

**Add a scenario.** Copy a file in `src/tests/scenarios/`; file name, scenario name and trace name are the same. List the modes it uses; anything a document holds outside them is an error, never dropped.

## Good to know

- **Time.** The app runs on jest's clock (`Date`, timers and `performance.now`, which the play clock uses), promises and I/O are real, `ts` is real time. `pass` lets time go by with timers, `sleep` without them (app in the background). Both report midnights, reminder hours and clock units themselves.
- **Storage faults.** `holdWrites`, `holdAll`, `breakWrites` and `breakAll` lock the database file from a second connection, `release` unlocks it.
- **Leaderboard steps.** `step()` carries out one request and answers it, `exchange()` a whole delivery, `nextRequest()` returns the one on its way. A request must be listed (`nextRequest`, `sendDelay`) before the client gives it up, or the recorder does not know what is late.
- **Remount.** Unmounting lets the game on top save; this is part of `Remount` and gives no event of its own.
- **Order of effects.** React runs under `act()`: a render and its effects are one turn. A schedule with an event between them cannot be produced here.
- **Grid values.** A gesture that only sets marks does not change the model's grid value, and `Move` cannot match it. Hint scenarios therefore start from a stored board whose next hint lays a rail (`gridBeforeRailHint`).
- **Frozen screens.** Covered screens are suspended; when they come back, React runs their layout effects again. A "first render" emit point needs a ref (see `ReopenMenu`).
- **Solved draft.** `solved_draft` starts from a stored draft that is already solved. The game never writes one, but it loads one; this is the only way to reach `SolvedEffect`. The variant after an import (`StaleSolvedEffect`) comes from ordinary play: `import_from_won_level`, `import_from_won_weekly`.
- **Failures.** The runner prints the log and keeps the work directory; an incomplete trace never reaches `traces/`.
