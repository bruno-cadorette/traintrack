# Instrumentation Spec: traintrack

Maps the actions of `base.tla` to code locations, and defines the trace that `Trace.tla` replays. Source: `bruno-cadorette/traintrack` at `cef8782`; paths are relative to the repository root. Category A: one linear trace, because the whole client runs on one JavaScript thread.

Rules that apply everywhere:

- One spec action = one event. Emit the event **after** the synchronous code of the action, so that `state` is the post-state.
- "After the call" means after an async provider function has *returned its promise*, not after it settled. `commit` updates `progressRef` and enters the queue before its first `await` (`ProgressProvider.tsx:153-162`), so the new state is already visible.
- Run with jest, fake timers, and stubs for AsyncStorage, `fetch`, `expo-notifications` and `AppState`. `LEADERBOARD_URL` is `http://127.0.0.1:18090`; the stub must answer every request, and no test may reach the production leaderboard.

## Section 1: Trace Event Schema

### 1.1 Config line (first line, exactly one)

```json
{"tag":"config","config":{
  "modes":["daily","hell"], "levels":1, "maxDay":3, "day":1, "gridMax":2,
  "targetTime":0, "cosmeticPrice":120,
  "reminders":true, "notifGranted":true, "leaderboard":true, "strictMode":false,
  "disk":{"kind":"ok","doc":{ "...": "document summary, 1.3" }},
  "record":false }}
```

| Field | Meaning |
|---|---|
| `modes` | Saved modes the scenario may use. Every document summary must list a slot for each of them |
| `levels` | Number of campaign levels used (1 to 4). Use 1 even without the campaign mode |
| `day`, `maxDay` | Day number of the first launch and last day number of the scenario (1.2) |
| `gridMax` | Grid value of a solved board (1.2) |
| `targetTime` | Campaign target in clock units: 0 when `tickMs` is larger than the target of the boards used |
| `cosmeticPrice` | Price of the shop item the scenario buys. All purchases of one scenario need the same price |
| `reminders` | `remindersSupported()`: `FEATURES.dailyReminders` and `Platform.OS` android or ios |
| `leaderboard` | `isLeaderboardConfigured()` |
| `disk` | What AsyncStorage holds at launch: `absent`, `ok`, `partial` (loads with `recovered`), `bad` (unreadable or another version). For `partial`, `doc` is the cleaned document |
| `record` | Whether the server already holds the submission that `disk.doc` gives on `day` (same name and totals); `false` = no record |

### 1.2 Turning real values into numbers

| Real value | Trace value |
|---|---|
| Date key `YYYY-MM-DD` | Day number: 1 for the scenario's base date, 2 for the next day. The base date must be a **Monday** on or after `2025-01-01` (`DAILY_ARCHIVE_START`), because `Trace.cfg` uses 7 days per week |
| Week key | `1 + floor((day - 1) / 7)` |
| Campaign level, hell level | Position in the campaign (1, 2, ...); the hell level itself |
| Free puzzle id | 1, 2, ... in the order `newFreePuzzleId` creates them; 50 and up for ids that come from the stored or imported document |
| Grid | `floor(gridMax * right / total)`: `total` = cells the player must fill, `right` = those that equal the reference route (`tests/routeSolution.ts`). Empty and uncertain marks do not count |
| Duration, `startedAtMs` | Clock units: `floor(ms / tickMs)`, and `floor((startedAtMs - t0) / tickMs)` with `t0` the time of the first launch. `tickMs` is chosen per scenario (Section 3) |
| Best time | Clock units; -1 when there is none |
| Player id | 0 for null; 80 and up for ids that come from the stored or imported document; for an id made by `newPlayerId`, the number of the provider instance (1 for the first mount, plus 1 for every `Crash` or `Remount`) |
| Tickets | `modelTickets(doc) = getEarnedTickets(doc) - getAchievementRewards(doc) + (doc.ownedCosmetics.length > 0 ? 20 : 0)`: achievements are left out of the model, except "new-look" |
| Ticket day start | The value of `modelTickets` for the document that `getEarnedTickets(document)` was called with. Keep a map from `date:startTickets` to it, filled at `LeaderboardSync.tsx:32` and by the scenario for stored and imported documents |
| `storageError` | `none` = null; `unavailable` = contains "indisponible"; `unreadable` = "illisible" or "pas compatibles"; `partial` = "invalides ont été ignorées"; `notSaved` = "n’a pas pu être sauvegardée" |
| Sound setting | `pref` 0 when `soundEnabled` is true, 1 when false |

### 1.3 Document summary

Used by `state.doc`, `ui.doc`, `written`, `disk.doc`, `loaded.doc` and `imported`.

```json
{"draft":{"daily":{"board":2,"grid":1,"clk":0,"hint":false},"hell":{"board":0,"grid":0,"clk":0,"hint":false}},
 "best":{"daily":[0,-1,-1]}, "stars":[0], "hell":0, "freeN":0, "freeLast":0,
 "shop":0, "pref":0, "name":"", "remOn":false, "remHour":18,
 "tday":{"date":1,"start":0}, "pid":80}
```

| Field | Document field | TLA+ |
|---|---|---|
| `draft.<slot>` | `dailyDraft`, `archiveDraft`, `weeklyDraft`, `freeDraft`, `hellDraft`; `camp1`..`camp4` = `campaignDrafts[level]`. No draft: all zeros and `false` | `ref.draft` |
| `clk` | `startedAtMs` for daily and archive, `elapsedMs` for the others | `draft[s].clk` |
| `best.daily` | `dailyBestTimes[date]` when `completedDaily[date]` is set, for days 1..`maxDay` | `ref.best` |
| `best.archive`, `best.weekly` | `archiveBestTimes`; `weeklyBestTimes` at the week number. Always `maxDay` entries. List only modes in use | `ref.best` |
| `stars` | `campaignStars[level] ?? 1` for completed levels, 0 otherwise, for levels 1..`levels` | `ref.stars` |
| `freeN`, `freeLast` | Sum of `freeSolves` (boards of 6x6 or larger only); `freeLastSolvedId`, 0 for null | `ref.freeN`, `ref.freeLast` |
| `shop` | `ownedCosmetics.length` | `ref.shop` |
| `name`, `remOn`, `remHour` | `settings.playerName`, `reminderEnabled`, `reminderHour` | same |
| `tday` | `ticketDay`, or zeros for null | `ref.tday` |

### 1.4 Event envelope

```json
{"tag":"trace","ts":1766678400000,"event":{"name":"Move","state":{},"sess":{}}}
```

`state` is on **every** event and is always compared (`ValidatePostState`):

| Field | Source | TLA+ |
|---|---|---|
| `doc` | `progressRef.current` | `ref'` |
| `loading` | Last value given to `setIsLoading` (true at mount) | `loading'` |
| `canPersist` | `canPersistRef.current` | `canPersist'` |
| `waiting` | `waitingWrite !== null` (`progressStorage.ts:619`) | `waiting'.on` |
| `waitingDoc` | Summary of `waitingWrite.document`; only when `waiting` is true | `waiting'.doc` |
| `inflight` | A `setItem` call has started and has not settled | `inflight'.on` |
| `now` | Day number of the mocked date | `now'` |
| `app` | `"active"` or `"away"` (mocked `AppState`) | `app'` |
| `stack` | `navigationRef.getRootState()`, mapped and merged (Section 3): `{"kind","mode","board"}` | `stack'` |

Other groups, each compared whenever the event carries it:

| Group | Fields and source | TLA+ |
|---|---|---|
| `sess` | `grid` = `stateRef.current.grid`; `past`, `fut` = lengths of the undo and redo lists; `latched` = `completionRequestedRef.current`; `hint` = `hintUsedRef.current`; `start` = `startedAtRef.current` | the session at that stack position |
| `ui` | `doc`, `loading`, `err` from the rendered context value; `today` of `DailyReminderSync`; `day` of `LeaderboardSync` | `ui'` |
| `disk` | `kind` and `doc` of what the storage stub holds. `doc` is compared only for `ok` and `partial` | `disk'` |
| `loaded` | Result of `loadProgress`: `canPersist`, `err` (from `warning`), `doc` | `hyd'[load]` |
| reminders | `scheduled` = list of `[day, hour]` with duplicates; `syncs` = number of syncs still running | `scheduled'`, `Len(runs')` |
| submissions | `timer` = the 2 s timer is pending; `lastSent` = `lastSentRef.current` as a key; `reqs` = submissions still alive | `timer'.on`, `lastSent'`, `Len(reqs')` |

A **key** is `{"pid","name","day","total","dayT"}`, with `total` and `dayT` in model tickets: `total = modelTickets(document)`, `dayT = max(0, total - tday.start)` when `tday.date` is `day`, else 0. A null key is `{"pid":0,"name":"","day":0,"total":0,"dayT":0}`. Fill a map from the JSON key string to this record in `LeaderboardSync` (the document is in scope there), and use it for requests and server records.

## Section 2: Action-to-Code Mapping

The event name equals the spec action name. "+" lists the fields beyond `state`.

### 2.1 Write queue: `src/storage/progressStorage.ts`

| Event | Trigger point | + Fields | Notes |
|---|---|---|---|
| `StartWrite` | `:633`, right after `entry.storage.setItem` was called, in the same synchronous turn; `waitingWrite` was cleared before (`:630-632`) | `written` = summary of the text handed to `setItem` | `inflight` = the promise it returned is pending |
| `FinishWrite` | `:636`, after the awaited `setItem` resolved | `disk` | The stub must store the value when it resolves, not when it is called. The error message changes a few microtasks later and is checked by the next `Render` |
| `FailWrite` | same `await`, when it throws; emit, then rethrow | `disk` (unchanged) | FAULT, driven by the stub |

### 2.2 Loading: `loadProgress` and `ProgressProvider.tsx`

| Event | Trigger point | + Fields | Notes |
|---|---|---|---|
| `HydrateRead` | `progressStorage.ts:578-601`, before each `return` that follows a successful `getItem` | `load`, `loads`, `loaded` | `load` = position among the loads not applied yet, oldest first; 1 unless StrictMode is used. `loads` = their number after the event. Do not settle a `setItem` between the moment the stub reads its value and this event |
| `HydrateReadFail` | `:570`, before the `return` in `catch` | `load`, `loads`, `loaded` | FAULT |
| `HydrateApply` | `ProgressProvider.tsx:143`, after `setIsLoading(false)` | `load`, `loads`, `err` = the message given to `setStorageError` | Not emitted when `mountedRef.current` is false |

### 2.3 Render and passive effects

| Event | Trigger point | + Fields | Notes |
|---|---|---|---|
| `Render` | A `useLayoutEffect` added to `DailyReminderSync.tsx` with dependencies `[context value of useProgress(), today]` | `ui` | Skip its first run after a mount. This component renders for both causes of the action: a new context value and its own `setToday` |
| `EffReminder` | `DailyReminderSync.tsx:38-44`, after `syncDailyReminders(...)` returned its promise | `plan` = `{on, hour, streak, today, done}`; reminders | Also emitted when reminders are not supported (`syncs` 0). Not emitted while loading |
| `EffPlayerId` | `LeaderboardSync.tsx:28`, after the call | — | Only when the `if` of `:27` is taken |
| `EffTicketDay` | `LeaderboardSync.tsx:32`, after the call | — | Only when the `if` of `:31` is taken |
| `EffSubmit` | `LeaderboardSync.tsx:46-58`, on both ways out of the effect | `key`; submissions | Skip the first run after a mount (null key) |

### 2.4 Settings, shop and import: `ProgressProvider.tsx`

In each function, keep the promise of `commit(...)`, emit, then return the promise. No event when the function returns before `commit`.

| Event | Code | + Fields |
|---|---|---|
| `SetPreference` | `setSoundEnabled` `:560` | — |
| `CommitOther` | `markAchievementsSeen` `:439`, `markTutorialSeen` `:570`, `markTerrainSeen` `:579`, `equipCosmetic` `:426`, `setThemeMode` `:450`, `setVibrationEnabled` `:477`, `setBoard3d` `:488`, `setReverseDragErases` `:542` | — |
| `SetPlayerName` | `:500` | `playerName` = normalized name |
| `SetReminder` | `:380` | `on`, `hour` |
| `BuyCosmetic` | `:413` | — |
| `Import` | `replaceProgress` `:520` | `imported` = summary of `next`, before the player id is added |

### 2.5 Navigation

Emit after the navigation call, when `getRootState()` already shows the new stack.

| Event | Code | + Fields |
|---|---|---|
| `ReopenMenu` | `DailyArchiveScreen.tsx:182`, on the first render of the screen when it was opened from another menu (`HomeScreen.tsx:378`); emit from a layout effect that runs on mount | `today` = the `today` of that render |
| `OpenDaily` | `HomeScreen.tsx:252,260`; `DailyArchiveScreen.tsx:198,200` | `from` = `"home"` or `"archive"`; `board` = day opened; `today` = `today` of the archive's last render (any value for `"home"`) |
| `OpenArchive` | `DailyArchiveScreen.tsx:204` | `board`, `today` = as above |
| `OpenWeekly` | `HomeScreen.tsx:290` | — |
| `OpenHell` | `HomeScreen.tsx:359` | — |
| `OpenFree` | `FreePlayScreen.tsx:249` | — |
| `ResumeFree` | `FreePlayScreen.tsx:193` | — |
| `OpenCampaign` | `CampaignScreen.tsx:347` | `board` |
| `Back` | `GameScreen.tsx:473`, back buttons of the menus, system back | — |
| `OpenMenu` | `GameScreen.tsx:422,432` and `:606` (help, tutorial); `DailySummaryScreen.tsx:466,558` | — |
| `ShowSummary` | `GameScreen.tsx:229` | — |
| `ReplayDaily` | `DailySummaryScreen.tsx:550` | — |
| `NextBoard` | `GameScreen.tsx:383,400,408` | — |

`Back` and `OpenMenu` are emitted only when the merged stack changes. Going from one menu to another is not an event, except opening the archive screen (`ReopenMenu`), because that screen keeps the date it was drawn with. When a game or summary leads to the archive directly (`GameScreen.tsx:432`), emit `OpenMenu` only.

### 2.6 Sessions: `src/game/useGame.ts`

| Event | Trigger point | + Fields | Notes |
|---|---|---|---|
| `InitSession` | `:153`, end of the initialization effect (past the early return of `:105`) | `at` = position in the merged stack; `sess` | Includes the commit of `prepareDailySession` |
| `Move` | `:285`, end of `dispatch`, for `paintCell`, `drawPath`, `setCell`, `fillLine` | `sess` | Not when `next === current` (`:241`) |
| `Undo`, `Redo` | same place, action types `undo`, `redo` | `sess` | same |
| `Restart` | same place, action type `restart` | `sess` | Reset and Replay both end here |
| `MarkHintUsed` | `:311`, after `saveDraft` | `sess` | The cell the hint sets comes next, as a `Move` |
| `SolvedEffect` | `:330`, after `recordCompletion()` | `at`, `sess` | Only for a draft that is already solved when loaded; the game never writes one |

### 2.7 Reminder syncs: `src/app/reminders.ts`

| Event | Trigger point | + Fields |
|---|---|---|
| `CancelDone` | After the `await` of `:81`; for a plan that is switched off or not permitted, after the `return` decision of `:82-84` | `sync` = position among the running syncs, oldest first, before this event; `plan` = `{on, hour}`; reminders |
| `ScheduleDone` | After the `await Promise.all` of `:92-109` | same |

The stub keeps the list of scheduled reminders. It must carry out calls in the order they were made, and must let all `scheduleNotificationAsync` calls of one sync take effect together.

### 2.8 Leaderboard: `LeaderboardSync.tsx`, `api.ts`, stub server

`req` = position among the live submissions, oldest first, before the event. A submission keeps its place from its PATCH to its POST. It leaves the list when the client has its final answer or, after a timeout or a kill, when the server has handled it. Every event below also carries `key`, `method` (`"patch"` or `"post"`, not on `TimerFires`) and the submissions group.

| Event | Trigger point | + Fields |
|---|---|---|
| `TimerFires` | `LeaderboardSync.tsx:52`, after `submitScore(...)` returned its promise | `key` = the key sent |
| `ServerHandles` | In the stub, when it carries out the request | `req`, `answer` = `ok`, `404` (PATCH without a record) or `400` (POST with an existing id), `record` = key now stored for that player id, or the null key |
| `ClientSees` | `api.ts`: `ok`, when the promise of `submitScore` has resolved; `404`, `:130-133` before the POST. `400`: `LeaderboardSync.tsx:56`, at the end of the catch handler | `req`, `answer` |
| `ClientTimeout` | `LeaderboardSync.tsx:56`, when the 10 s abort caused the rejection | `req` |
| `NetworkFails` | `LeaderboardSync.tsx:56`, for any other rejection (offline, 5xx) | `req` |

To tell the last three apart, mark the error in `request` (`api.ts:71-75`), where `controller.signal.aborted` and the status are known. The request stub must **not** drop a request on abort when the scenario wants the server to handle it later (D-26).

### 2.9 Actions without a code counterpart

The harness emits these when it changes the environment. Leave them out of the action coverage count. `ServerHandles` (2.8) belongs here too: it is the external PocketBase server, and the harness emits it when the stub carries out a request.

| Event | What the harness does | + Fields |
|---|---|---|
| `Midnight` | Moves the mocked clock to the next day and lets the timer of `HomeScreen` run | reminders |
| `DateStepBack` | Moves the local date back one day | reminders |
| `ReminderHourPasses` | Moves the time past the reminder hour; the stub removes today's reminders | reminders |
| `GoAway` | `AppState` leaves `active` | — |
| `Tick` | Lets `tickMs` pass | `clock` = number of `Tick` events so far |
| `HangWrite` | The storage never settles the current `setItem` | `disk` |

Three events answer to such a change but come from the app's own code, so they count (corrected after the harness was built):

| Event | Trigger point | + Fields |
|---|---|---|
| `Resume` | `DailyReminderSync.tsx:28`, after `setToday`, when `AppState` becomes `active` | `today` = the date given to `setToday` |
| `Crash` | `ProgressProvider.tsx:133`, first mount in the process started after a SIGKILL | `applied` = the `setItem` under way was carried out; `disk`, `ui`, reminders, submissions |
| `Remount` | The same place, when the tree is mounted again in a running process | `disk`, `ui`, reminders, submissions |

### 2.10 State that exists only in the model

Left out of the post-state comparison:

| Variable or field | Reason |
|---|---|
| `nchg`, `res`, `epoch`, `lastImp`, `disk0`; `chg`, `ep`, `earn`, `freeIds` in documents | Ghost history of commits, imports and earned tickets |
| `viol`, `spent`; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over` in stack entries | Ghost bookkeeping for the Scenario invariants |
| `expect`, `lbClean` | Ghost: result of the latest plan; process without failure or overlap |
| `effq`, `flushing`, `dirty` | React's internal schedule. The order of the events checks it |
| `gen`, `usedFree`, `late` | Counters and environment, visible through `pid`, the free board numbers and `scheduled` |
| `seen` of a menu | Checked through `today` of `ReopenMenu`, `OpenDaily` and `OpenArchive` |

## Section 3: Special Considerations

1. **Merged stack.** Map `Game` (any mode but `tutorial`) to `game` and `DailySummary` to `summary` with mode `daily`; every other screen, including the tutorial, is `hub` with mode `""` and board 0. Then merge neighbouring `hub` entries into one. The first entry is always `hub`.
2. **Order inside one React flush.** `act()` gives: `Render`, `EffReminder`, `EffPlayerId`, `EffTicketDay`, `EffSubmit`, `InitSession`, then the `CommitOther` of `AchievementToaster`, then the next `Render`. This is the order of `App.tsx:19-28`. A trace in another order is a finding about the model, so do not sort events.
3. **First run of effects.** After a mount or `Remount`, the first runs of the `Render` layout effect and of the submission effect describe the initial state and must not be emitted.
4. **Achievements.** A win usually makes `AchievementToaster` commit: that is the extra `CommitOther`. Because the model leaves out most rewards, `BuyCosmetic` needs a document whose *model* tickets cover the price.
5. **Language.** `DailyReminderSync` also depends on the language, which is not modeled. Do not change the language in a scenario.
6. **Grid values.** Every gesture must change the grid value of 1.2, because `Move` requires a new value. Lay whole parts of the route with `drawPath`, not single marks. `gridMax` is the same for all boards of a trace; 2 is enough (start, partly laid, solved).
7. **Clock units.** The debounce (2 s), the request timeout (10 s) and small steps must add up to less than one `tickMs` over the whole scenario. If the scenario does not study play time, use a `tickMs` larger than its whole duration: every duration is then 0 and no `Tick` is needed. Otherwise emit one `Tick` per `tickMs` that passes, **before** a `Midnight` that the same jump causes, and use a `tickMs` larger than the campaign target so that `targetTime` is 0. For `DateStepBack`, change the time zone rather than the clock, or use the very large `tickMs`.
8. **Microtasks between commit and `StartWrite`.** `writeAfter` awaits even an idle queue, so two commits in one flush give one `StartWrite` that carries the newer document. `waiting` is true in between.
9. **Settled but not told.** Between `FinishWrite` and the `Render` that shows or clears the message, `storageError` is not in `state`. It is compared in `ui.err`.
10. **StrictMode.** The app does not use it. Set `strictMode` to true only for a test that wraps the tree in `React.StrictMode`; there are then two loads, and `load` tells them apart.
11. **Known limits of the model.** A trace cannot use: locked campaign zones, a fifth campaign level, free boards smaller than 6x6, achievement rewards, or two apps on one storage.

### Self-test of `Trace.tla`

`Trace.tla` was checked before any harness existed: 30 random runs of the model were converted to this format and replayed. All were accepted, and together they contain every event except `SolvedEffect`. In 97 further replays one captured value was changed; all were rejected, except those that changed `disk.doc` while `disk.kind` was `absent` or `bad`, where there is no document to compare. This shows that the format and the wrappers agree with the base spec. It says nothing about the implementation; that needs real traces.
