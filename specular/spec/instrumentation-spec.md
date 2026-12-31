# Instrumentation Spec: traintrack

Maps the actions of `base.tla` to code locations, and defines the trace that `Trace.tla` replays. Source: `bruno-cadorette/traintrack` at `ed7b97c`; paths are relative to the repository root. Category A: one linear trace, because the whole client runs on one JavaScript thread.

Rules that apply everywhere:

- One spec action = one event. Emit the event **after** the synchronous code of the action, so that `state` is the post-state.
- "After the call" means after an async provider function has *returned its promise*, not after it settled. `update` changes `progressRef` and enters the queue before its first `await` (`ProgressProvider.tsx:331-355`), so the new state is already visible.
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
| Duration, `startedAtMs` | Clock units: `round(ms / tickMs)`, and `round((startedAtMs - t0) / tickMs)`; scenarios act right after a unit with `t0` the time of the first launch. `tickMs` is chosen per scenario (Section 3) |
| Best time | Clock units; -1 when there is none |
| Player id | 0 for null; 80 and up for ids that come from the stored or imported document; for an id made by `newPlayerId`, the number of the provider instance (1 for the first mount, plus 1 for every `Crash` or `Remount`) |
| Tickets | `modelTickets(doc) = getEarnedTickets(doc) - getAchievementRewards(doc) + (doc.ownedCosmetics.length > 0 ? 20 : 0)`: achievements are left out of the model, except "new-look" |
| Ticket day start | The value of `modelTickets` for the document that `getEarnedTickets(document)` was called with. Maps from `date:startTickets` and `date:tickets` (history) are filled where `startTicketDay` begins a day (`wallet.ts:65-80`) and by the scenario for stored and imported documents |
| `storageError` | `none` = null; `unavailable` = contains "indisponible"; `unreadable` = "illisible" or "pas compatibles"; `partial` = "invalides ont été ignorées"; `notSaved` = "n’a pas pu être sauvegardée" |
| Sound setting | `pref` 0 when `soundEnabled` is true, 1 when false |

### 1.3 Document summary

Used by `state.doc`, `ui.doc`, `written`, `disk.doc`, `loaded.doc` and `imported`.

```json
{"draft":{"daily":{"board":2,"grid":1,"clk":0,"el":0,"hint":false,"u":false}},
 "best":{"daily":[0,-1,-1]}, "stars":[0], "hell":0, "freeN":0, "freeLast":0, "freeSet":[],
 "shop":0, "pref":0, "name":"", "remOn":false, "remHour":18,
 "tday":{"date":1,"start":0}, "hist":[0,0,0], "pid":80, "rmv":false}
```

| Field | Document field | TLA+ |
|---|---|---|
| `draft.<slot>` | `dailyDraft`, `archiveDraft`, `weeklyDraft`, `freeDraft`, `hellDraft`; `camp1`..`camp4` = `campaignDrafts[level]`. No draft: all zeros and `false` | `ref.draft` |
| `clk` | `startedAtMs` for daily and archive, `elapsedMs` for the others | `draft[s].clk` |
| `el`, `u` | `elapsedMs` (0 when absent); `untouched === true` | `draft[s].el`, `.u` |
| `freeSet`, `hist`, `rmv` | `freeSolvedIds`; `ticketHistory` per day, 0 when absent; `leaderboardRemoval` | same names |
| `best.daily` | `dailyBestTimes[date]` when `completedDaily[date]` is set, for days 1..`maxDay` | `ref.best` |
| `best.archive`, `best.weekly` | `archiveBestTimes`; `weeklyBestTimes` at the week number. Always `maxDay` entries. List only modes in use | `ref.best` |
| `stars` | `campaignStars[level] ?? 1` for completed levels, 0 otherwise, for levels 1..`levels` | `ref.stars` |
| `freeN`, `freeLast` | Sum of `freeSolves` (boards of 6x6 or larger only); `freeLastSolvedId`, 0 for null | `ref.freeN`, `ref.freeLast` |
| `shop` | `ownedCosmetics.length` | `ref.shop` |
| `name`, `remOn`, `remHour` | `settings.playerName`, `reminderEnabled`, `reminderHour` | same |
| `tday` | `ticketDay`, or zeros for null | `ref.tday` |

### 1.4 Event envelope

`{"tag":"trace","ts":1766678400000,"event":{"name":"Move","state":{},"sess":{}}}`

`state` is on **every** event and is always compared (`ValidatePostState`):

| Field | Source | TLA+ |
|---|---|---|
| `doc` | `progressRef.current` | `ref'` |
| `loading`, `imports` | Last value given to `setIsLoading`; calls of `setImportCount` | `loading'`, `imp'` |
| `canPersist`, `retryable` | `canPersistRef.current`, `retryableRef.current` | same names |
| `retryTimer` | The handle in `retryTimerRef` is still scheduled | `rtimer'` |
| `reading` | `readingRef.current !== null` | `hyd' /= <<>>` |
| `unsaved` | `unsavedRef.current.length`; compared while a read can still use it (`Tracked`), not at the two write events | `Len(unsaved')` |
| `waiting`, `waitingDoc`, `inflight` | `waitingWrite`, its document, the pending promise of `setItem` | `waiting'`, `inflight'` |
| `now`, `app`, `stack` | Local date, `AppState`, merged navigation stack (Section 3) | same names |

| Group | Fields and source | TLA+ |
|---|---|---|
| `sess` | `key` = import count in `initializedSessionRef`; `grid`, `past`, `fut`, `latched`, `won`, `hint`, `act`, `running` from the refs of `useGame`; `start` = `startedAtRef` (daily, archive); `elapsed` = `elapsedNow()`; `last` = `lastDraftRef` | the session at that position |
| `ui` | `doc`, `loading`, `err`, `canPersist`, `imports` of the rendered context value; `day` of both syncs (must agree) | `ui'` |
| `disk`, `loaded` | As before | `disk'`, `hyd'[1]` |
| reminders | `scheduled`; `syncs` = syncs whose turn is not over | `scheduled'`, `Len(runs')` |
| submissions | `job` = `none`, `delay`, `queued`, `sending`, `retry`: the closure variables of the send effect; `settled` = `settledKeyRef`; `sends` = deliveries under way; `late` = writes given up on that the server still holds | `job'.st`, `settled'`, `Len(snds')`, `Len(orph')` |

A **key** is `{"pid","name","day","total","dayT","rm"}`; `rm` marks a removal. A server **record** is `{"name","day","total","dayT","rev"}`, `rev` -1 when there is none.

## Section 2: Action-to-Code Mapping

The event name equals the action name; "+" lists fields beyond `state`. Emit points are found by symbol (`patches/instrumentation.patch`).

### 2.1 Queue and reading: `progressStorage.ts`, `ProgressProvider.tsx`

| Event | Trigger point | + Fields |
|---|---|---|
| `StartWrite` | `writeAfter`, right after `setItem` was called | `written` |
| `FinishWrite`, `FailWrite` | `writeAfter`, after `newestWrite` was reset | `disk` |
| `SlowWrite` | `write`, in the 10 s timer | `err`, `waits` = the timer belongs to the waiting write |
| `HydrateRead`, `HydrateReadFail` | `loadProgress`, before each `return`; a save still queued is reported right after the event that asked for it | `loaded`, `queued` |
| `HydrateApply` | `read`, end of `attempt` | `err` |
| `RetryRead` | `read` asked by its timer or by the `AppState` listener | — |
| `LateWrite` | `update`, when it goes on with `write()` after `await read()` | — |
| `Crash`, `Remount` | The mount effect of the provider, after `read()` | `applied` (`Crash`), `disk`, `ui`, reminders, submissions |

### 2.2 Render and effects

| Event | Trigger point | + Fields |
|---|---|---|
| `Render` | A layout effect in `DailyReminderSync` on `[context, resumes, today]`, not the first run | `ui` |
| `EffReminder` | Its sync effect, after `syncDailyReminders(...)` returned | `plan`, reminders |
| `EffPlayerId`, `EffTicketDay` | First effect of `LeaderboardSync`, after the call | — |
| `EffSubmit` | Second effect, on both ways out, not the first run | `key`, submissions |

### 2.3 Settings, shop, import: `ProgressProvider.tsx`

`SetPreference`, `CommitOther`, `SetPlayerName` (`playerName`), `SetReminder` (`on`, `hour`), `BuyCosmetic`: after `update(...)` returned its promise, only if the document changed. `ImportBackup` (`imported`): in `replaceProgress`, before `backUpStoredProgress`. `Import` (`imported`, `backup` = kind of what lies under the backup key): after its `update(...)`; it is the action `Import`, or `ImportStore` after an `ImportBackup`.

### 2.4 Navigation

After the navigation call, when `getRootState()` shows the new stack, and only if the merged stack changed: `Back` (`goBack`, system back, `popTo` from the result dialog), `BackToMenu` (`popToTop`), `BackToMap` (`popTo('Campaign')` in the tutorial), `OpenMenu` (tutorial from the help, achievements from a banner). As before: `ReopenMenu`, `OpenDaily`, `OpenArchive` (`from`, `board`, `today`), `OpenWeekly`, `OpenHell`, `OpenFree`, `ResumeFree`, `OpenCampaign` (`board`), `ShowSummary`, `ReplayDaily`, `NextBoard`.

### 2.5 Sessions: `useGame.ts`

| Event | Trigger point | + Fields |
|---|---|---|
| `InitSession` | End of the initialization effect | `at`, `sess` |
| `ReturnKeeps` | The same effect, when the player came back and the board is kept | `at`, `sess` |
| `LeaveSession`, `ReturnSession` | End of `setActive` | `at`, `sess` |
| `LeaveClosed` | `setActive(false)` or the unmount cleanup of a game no longer on the stack, when it saved a draft | `mode`, `board` |
| `Move`, `Undo`, `Redo`, `Restart`, `MarkHintUsed`, `SolvedEffect` | As before. `SolvedEffect` is matched by `SolvedEffect` or, in the flush that loads a won game again after an import, by `StaleSolvedEffect` | `sess` (`at`) |

### 2.6 Reminders: `reminders.ts`

`SyncTurn` (`skipped`) at the start of the queued callback; `CancelDone`, `ScheduleDone` in `replaceReminders`. All carry `plan` = `{on, hour}` and the reminders group.

### 2.7 Leaderboard: `LeaderboardSync.tsx`, `api.ts`, stub server

`send` = position among the deliveries under way before the event; `op` = `get`, `patch` or `post`.

| Event | Trigger point | + Fields |
|---|---|---|
| `TimerFires` | Start of `send()` | `key` |
| `SendStarts` | `send()` after `await sendingRef.current`, whether it delivers or finds the message settled | `key` |
| `ServerHandles` | The stub carries out the request a delivery waits for | `send`, `op`, `key`, `answer`, `record` |
| `ServerHandlesLate` | The stub carries out a write nobody waits for any more | `op`, `pid`, `body`, `record` |
| `ClientSees` | After the `GET` in `submitScore`/`removeScore` when another request follows; otherwise at the end of `deliver()` | `send`, `op`, `key`, `answer` |
| `ClientTimeout`, `NetworkFails` | End of the `catch` in `deliver()`, told apart by the 10 s timer of `request` | `send`, `op`, `key` |

### 2.8 Environment

Emitted by the harness: `Midnight`, `DateStepBack`, `ReminderHourPasses` (reminders), `Tick` (`clock`), `HangWrite` (`disk`), and `GoAway`, `Resume` from an `AppState` listener that is registered before the app's own, so that what the app does about them follows.

### 2.9 State that exists only in the model

`nchg`, `res`, `epoch`, `lastImp`, `disk0`, `viol`, `spent`, `expect`, `lbClean`; `chg`, `ep`, `earn`, `freeIds` in documents; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over` in stack entries; `effq`, `flushing`, `dirty`, `refr`, `remForce` (React's schedule, checked by the order of events); `closing`, `lateW`, `old`, `cov` (seen through `LeaveClosed`, `LateWrite` and the writes that follow); `zu` (seen through `u` of the drafts).

## Section 3: Special Considerations

1. **Merged stack.** Map `Game` (any mode but `tutorial`) to `game` and `DailySummary` to `summary` with mode `daily`; every other screen, including the tutorial, is `hub` with mode `""` and board 0. Then merge neighbouring `hub` entries into one. The first entry is always `hub`.
2. **Order inside one React flush.** `act()` gives: `Render`, `EffReminder`, `EffPlayerId`, `EffTicketDay`, `EffSubmit`, `InitSession`, then the `CommitOther` of `AchievementToaster`, then the next `Render`. This is the order of `App.tsx:19-28`. A trace in another order is a finding about the model, so do not sort events.
3. **Discrete events.** Leaving, returning and closing a game happen in the flush of the event that caused them, before anything else.
   **First run of effects.** After a mount or `Remount`, the first runs of the `Render` layout effect and of the submission effect describe the initial state and must not be emitted.
4. **Achievements.** A win usually makes `AchievementToaster` commit: that is the extra `CommitOther`. Because the model leaves out most rewards, `BuyCosmetic` needs a document whose *model* tickets cover the price.
5. **Language.** `DailyReminderSync` also depends on the language, which is not modeled. Do not change the language in a scenario.
6. **Grid values.** Every gesture must change the grid value of 1.2, because `Move` requires a new value. Lay whole parts of the route with `drawPath`, not single marks. `gridMax` is the same for all boards of a trace; 2 is enough (start, partly laid, solved).
7. **Clock units.** The debounce (2 s), the request timeout (10 s) and small steps must add up to less than one `tickMs` over the whole scenario. If the scenario does not study play time, use a `tickMs` larger than its whole duration: every duration is then 0 and no `Tick` is needed. Otherwise emit one `Tick` per `tickMs` that passes, **before** a `Midnight` that the same jump causes, and use a `tickMs` larger than the campaign target so that `targetTime` is 0. For `DateStepBack`, change the time zone rather than the clock, or use the very large `tickMs`.
8. **Microtasks between commit and `StartWrite`.** `writeAfter` awaits even an idle queue, so two commits in one flush give one `StartWrite` that carries the newer document. `waiting` is true in between.
9. **Settled but not told.** Between `FinishWrite` and the `Render` that shows or clears the message, `storageError` is not in `state`. It is compared in `ui.err`.
10. **StrictMode.** Not used by the app; `strictMode` must be false.
11. **Known limits of the model.** A trace cannot use: locked campaign zones, a fifth campaign level, free boards smaller than 6x6, achievement rewards, or two apps on one storage.

### Checks of `Trace.tla`

`harness/mutation_check.py` changes one captured value at a time in the real traces and expects a rejection; the result is in `harness/mutation_check.txt`.
