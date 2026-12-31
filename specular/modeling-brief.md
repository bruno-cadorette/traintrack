# Modeling Brief: traintrack, update e2d8cde → ed7b97c

Analyzed source: `bruno-cadorette/traintrack` at `ed7b97c`; paths are relative to the repository root and line numbers are those of the source without instrumentation. The full analysis of the previous version (system overview, exclusions, defects D-1 to D-41) is in the previous run's brief; this document replaces it for the new version and keeps only what still holds.

**Disposition of the update: `MODEL_CHANGE_REQUIRED`.** The commit "Fix the bugs found by the Specular run" rewrites the provider's commit path, reading and retry, the import, the session clock and leaving a game, the way out of a game, the ticket day, the leaderboard delivery and the reminder queue. States, atomic steps and promised properties of the old model change in all of them.

## 1. System Overview

- **System**: TrainTrack, an offline-first Train Tracks puzzle game (TypeScript, React 19.2, React Native 0.86, Expo 57; Android, iOS, web).
- **System category**: **Category A**, unchanged: one JavaScript thread, durable asynchronous writes, timers, HTTP requests that fail or arrive late. No threads or locks.
- **What the update changes** (30 source files, +1615/−667 lines):

| Mechanism | Before | After | Code |
|---|---|---|---|
| Commit | Next document computed by the caller | A *change* (function of the document), kept in `unsavedRef` until a write that holds it lands | `ProgressProvider.tsx:144-164,331-356` |
| Failed read | Nothing saved for the session | Read again after 2 s … 60 s, on resume and on every change; then the session's changes are replayed on the save (`rebase`) | `:233-314` |
| Slow write | No message | "Not saved" after 10 s, until it lands | `:239-259` |
| Remount with a queued write | Older document read | `loadProgress` returns the newest queued one | `progressStorage.ts:646-653` |
| Import | Session goes on; impossible after a bad read | Copy of the unreadable save, then stored; `importCount` changes the session key, open games start again | `ProgressProvider.tsx:637-668`, `useGame.ts:114` |
| Draft slot | Written blindly | Older daily never replaces today's; a board only looked at (`untouched`) never replaces *another* started one | `ProgressProvider.tsx:175-181,385-522` |
| Won board | Saves drafts | Saves nothing more | `useGame.ts:408-412` |
| Way out of a game | `navigate` pushes menus | `popTo`/`popToTop` close games; only the tutorial or achievements stand above one | `GameScreen.tsx:431-453`, `TutorialScreen.tsx:172-181` |
| Play time | Wall clock, saved on moves | Monotonic clock, paused while away, saved on leaving | `useGame.ts:149-163,256-301`, `useScreenActivity.ts` |
| Ticket day | Effect after a change | Started by every change, before it; seven days remembered | `wallet.ts:57-80` |
| Leaderboard | Independent `PATCH`/`POST`, no retry | `GET`, then `PATCH` with the next revision and the higher totals, or `POST`; one delivery at a time; retries; removal when the name is cleared | `LeaderboardSync.tsx:44-126`, `api.ts:57-285` |
| Reminders | Overlapping syncs | One at a time, only the newest plan; again on every resume | `reminders.ts:74-138`, `DailyReminderSync.tsx` |
| Local date | Each reader its own way | `useToday()`: at every render, at midnight, on resume | `useToday.ts` |

**Intended, not to be reported** (project owner): a solved daily pays nothing in the archive (CR-D-38); restarting a won level clears the used hint (CR-D-40); the new version reads old saves and codes, not the reverse; compatibility with the old server protocol does not matter.

## 2. Scenarios

Scenarios 1 to 8 keep the numbers of the previous brief. For each, the old trigger is replayed on the new code and the interactions of the fix with the rest are examined.

### Scenario 1: Writes from a board that is already won (MC-5, MC-6)
**Mechanism now**: a latched session saves nothing; free boards solved are remembered (50). **Question**: can any order of undo, redo, reset and replay still bring a draft back or count a board twice? **Result**: no; complete state spaces and real traces. Confirmation found the gap next to it: a save of the previous version starts with an empty list, so its last solved board can be paid once more (CR-1, not in the model: every run starts from a save of the new version).

### Scenario 2: Sessions that share a slot (MC-1, MC-2, MC-3)
**Mechanism now**: closing a game when its menu is reached means that two mounted games never share a slot (`OneSessionPerSlot`). Guards for the daily and for untouched boards. **Question**: which stacks can still hold two games of one slot; what do the guards refuse that should be kept? **Result**: the refusal of untouched drafts has a cost (Scenario 8, D-44). The structure has an exception that the model leaves out: `replace` and `popTo` act on the screen on top, so a won game covered by another screen stays mounted under the next game of its slot (CR-2). Its draft is safe because a won game saves nothing (MASKED).

### Scenario 3: An import while something runs (MC-4)
**Mechanism now**: open games start again from the imported save. **Question**: what else depends on the game being mounted, and what does leaving the restarted game write? **Result**: D-49, D-50 and, with two tabs, D-52. An import from a board that is already won records that win in the imported save (CR-3): found during confirmation, then added to the model, which had left that effect out.

### Scenario 4: Reading, writing and remounting (MC-7 to MC-11)
**Mechanism now**: changes are kept and replayed; the queue survives a remount and is asked first. **Question**: what if the queued write that a new provider trusts fails; which code of an unmounted provider still writes; what does a late answer say to the player? **Result**: the old triggers are safe; D-46, D-47, D-48.

### Scenario 5: The local date (MC-12 to MC-15)
**Mechanism now**: every change starts its day; one hook tells the date. **Result**: all old triggers hold, including a day that comes back. New: tickets won while the save cannot be read count on the day it is read again (CR-5); found during confirmation, because the ghost `earn` made the same mistake as the code. Corrected.

### Scenario 6: Submissions (MC-16 to MC-19)
**Mechanism now**: serialized, revisioned, retried, removable. **Question**: is "settled" the same as "on the server" when messages repeat, answers are lost, or the record does not exist yet? **Result**: no: D-42, D-45, D-54; also D-51 and D-53 for records of the time before.

### Scenario 7: Reminder syncs (MC-20)
**Mechanism now**: a queue that skips replaced plans. **Result**: holds in the complete state space, for reminders that ring on time. When Android delivers late, the sync at the return to the app cancels the pending one (CR-7; late delivery is not modeled).

### Scenario 8: The play clock (MC-21, MC-22)
**Mechanism now**: the time is saved with an `untouched` draft. **Question**: is that draft always accepted? **Result**: not when the slot holds another started board: D-44.

### Scenario 9: Playing before the save could be read (new)
**Mechanism**: after a failed read the session plays on an empty document; its changes are replayed on the save once it is read. **Consequence to check**: a change computed without the save replaces what the save holds. Completions merge (best time, best stars, next level only), drafts do not, and a game that stayed open is not loaded again. **Result**: D-43.

## 3. Modeling Recommendations

### 3.1 Changed in the model
| What | How |
|---|---|
| Changes as data | `Do(doc, c)`, `Apply` (ticket day around it), `Rebase`; `unsaved` holds them while a read can still come |
| Reading | One read at a time; asked again by timer, resume or a change; `queued` answers from the write queue |
| Sessions | Clock parts (`played`, `since`, `start`), `act`, `key` (import), `ret`, `last`, `untouched` drafts; leaving, returning and closing are actions of their own |
| Navigation | `BackToMenu`, `BackToMap`; other modes open from Home only |
| Leaderboard | `job` (timer, turn, sending), deliveries with `get`/`patch`/`post`, revisions, late writes, removal |
| Reminders | Queue with a turn per sync |
| Unmounted provider | `old`: what it can still write through a request under way |

### 3.2 Not modeled
Puzzle rules, rendering, texts and the content of save codes (as before); two browser tabs (D-52) and two devices (D-53); the limits of 50 free boards and 7 remembered days; zones (D-50); a list of solved free boards that starts from an old save (CR-1); a won game left under the next one (CR-2); reminders delivered late (CR-7); phone clock changes of less than a day (CR-D-25, tested); the settings dialog's own state (D-49, CR-D-8, CR-D-41, tested); the server's rules beyond those in `docs/leaderboard-api.md`.

### 3.3 Fault model
Unchanged (kill, remount in the same runtime, rejected, slow or hanging writes, rejected reads, lost, late or refused requests, date changes), with one precision used by the new model: AsyncStorage answers in the order it was asked (`SerialExecutor.java`, serial queue on iOS), so a read is never overtaken by a later write.

## 4. Proposed Extensions
See 3.1; focus operators and properties of the update are in `spec/Update.tla`.

## 5. Proposed Invariants
| Invariant | Status | Where | Targets |
|---|---|---|---|
| Baseline and Scenario properties of the previous brief | preserved | `base.tla` | MC-1 to MC-15, MC-20 to MC-22 |
| `DayTicketsExact` | revised: the day the app shows | `base.tla` | Scenario 5 |
| `NoWriteWithoutPermission` | revised as an action property | `base.tla` | Scenario 4 |
| `OneSessionPerSlot`, `OneRead`, `OneDelivery` | new, structural | `base.tla` | Scenarios 2, 4, 6 |
| `RecoveryKeepsStoredGames` | new | `Update.tla` | Scenario 9, D-43 |
| `BelievedCurrentIsCurrent`, `RecordConverges`, `NoNameNoRecord`, `RevisionsGrow` | revised for deliveries and removal | `Update.tla` | Scenario 6, D-42, D-45, D-54 |
| `SaveSettlesOrTold`, `SlowSaveStaysTold`, `OnlyImportReplacesUnreadable` | revised or new | `Update.tla` | Scenario 4, D-47, D-48 |

## 6. Findings Pending Verification

### 6.1 Model-Checkable
D-42 to D-48 and D-54; each has a counterexample (`spec/bug-report.md`) and a real trace of the same path.

### 6.2 Defect Ledger
The same rows are in `defect-ledger.json`.

| ID | Location | Trigger | Wrong behavior | Evidence | Category | Verification | Scenario | Known |
|----|----------|---------|----------------|----------|----------|--------------|----------|-------|
| D-42 | `src/leaderboard/LeaderboardSync.tsx:75-79`<br>`src/leaderboard/LeaderboardSync.tsx:92-101` | A named player's submission A is settled. The name or a total changes and message B is being sent (or its answer was lost and it waits for a retry); then the message becomes A again: the old name is typed back, or a name is cleared and typed again, or typed and cleared again. | The send effect returns at once because key === settledKeyRef.current, so A is never sent, and B reaches (or has reached) the server. Other players keep seeing the other name, a player who cleared the name stays listed, or a named player's record stays emptied, until the next ranked change or launch. | settledKeyRef holds the last message settled, not what the server will hold once the delivery under way lands. The previous version compared with the last message sent (lastSentRef) and would have sent A. Counterexamples and real traces name_back_and_forth, name_cleared_again. | concurrency | MC | Scenario 6 | none |
| D-43 | `src/state/ProgressProvider.tsx:233-237`<br>`src/state/ProgressProvider.tsx:270-292`<br>`src/state/ProgressProvider.tsx:385-396`<br>`src/game/useGame.ts:217-230`<br>`src/game/useGame.ts:250-253` | The first read of the save fails (as in MC-9). Before a later read succeeds the player opens a board that has a started game in the stored save. | (1) Daily and archive: opening saves an empty draft, which is replayed on the save once it is read and replaces the stored grid and start time; other modes after one move. (2) A game that is still open when the save is read is not loaded again: its next move, or leaving it, saves its empty board over the stored game. The started game is lost without a message; the previous version stored nothing in such a session and kept it. | rebase applies draft changes to a document they have not seen; keepsDraft protects only against another board; the session key does not change when the save is read at last. Real traces read_fails_board_opened, read_fails_game_left_open. | protocol | MC | Scenario 9 | none |
| D-44 | `src/state/ProgressProvider.tsx:175-181`<br>`src/state/ProgressProvider.tsx:436-451`<br>`src/game/useGame.ts:256-274` | The weekly slot still holds a started board of an earlier week (it can no longer be opened). Open this week's board, study it without a move, leave, open it again and solve it. The same with a started archive day or Inferno level in the slot. | The untouched draft that carries the play time is refused, so the time restarts at zero and the stored best time is too short. This is the trigger of MC-22 with an occupied slot. | keepsDraft refuses every untouched draft when the slot holds another started board; the time is stored only in that draft. Real trace study_time_slot_taken: one unit on the board, 0 recorded. | protocol | MC | Scenario 8 | none |
| D-45 | `src/leaderboard/api.ts:57-67`<br>`src/leaderboard/api.ts:223-238`<br>`src/leaderboard/api.ts:267-278` | First submission of a player: the creating POST gets no answer within 10 s and reaches the server later. Meanwhile the name or totals change (a second POST meets the new record), or the name is cleared (the removal's GET still answers 404). After an activity re-creation the two creations overlap without any timeout. | The second POST is refused with 400, which counts as settled for good: the older name or totals stay. After a removal the late POST publishes the name the player had given up, and nothing removes it. | Only updates carry a revision; a creation has none, and isTemporaryError treats 400 as final. Real trace first_submission_late. | concurrency | MC | Scenario 6 | none |
| D-46 | `src/leaderboard/LeaderboardSync.tsx:85-93`<br>`src/state/ProgressProvider.tsx:239-259`<br>`src/state/ProgressProvider.tsx:331-356` | The name was cleared and its removal is on its way when Android recreates the activity in the same JavaScript runtime. The new provider loads the save and the player makes progress; then the removal is answered. | The delivery of the unmounted component calls markLeaderboardRemoved of the unmounted provider, whose update() writes its old document into the shared write queue: newer progress already stored, and acknowledged, is overwritten until the next change; it is lost if the app closes first. | update() and write() do not check mountedRef, and deliver() does not check that its component is still mounted. The previous version had no provider call after an awaited request. Real trace removal_after_remount. | concurrency | MC | Scenario 4 | none |
| D-47 | `src/storage/progressStorage.ts:649-653`<br>`src/state/ProgressProvider.tsx:241-256` | The activity is recreated while a write is pending, and that write is then rejected (storage full or locked). | The new provider shows the queued document as loaded and saved, the old one is unmounted and cannot show the error: the player is not told that the last change is not stored. It is lost if the app closes before another change. | loadProgress trusts newestWrite before it has settled; setError is skipped when mountedRef is false. Real trace remount_write_fails. | concurrency | MC | Scenario 4 | none |
| D-48 | `src/state/ProgressProvider.tsx:239-259` | A write takes longer than 10 s while a second change waits behind it for more than 10 s as well; the first write lands. | The landing of the older write clears the 'not saved' message although the newer change, already announced as not saved, is still not stored. If its own write then hangs or the app is closed, the player was last told that all is well. | setError(null) runs for any finished write; the comment on SLOW_SAVE_MS promises the message 'until it lands'. Real trace slow_writes. | concurrency | MC | Scenario 4 | none |
| D-49 | `src/screens/GameScreen.tsx:466-477`<br>`src/game/useGame.ts:114`<br>`src/game/useGame.ts:473`<br>`src/components/SaveTransfer.tsx:65-81` | Open a game, Settings, Import, confirm Replace. | The import changes the session key, isReady is false for one render, GameContent draws its loading view and unmounts the settings dialog with SaveTransfer in it. The dialog comes back empty: 'Game imported!', 'it could not be saved on this device' and 'reminders are off because the phone refused' are never shown. | setMessage runs on the unmounted SaveTransfer. In the previous version the session was not reloaded and the message appeared. | low-level | CR | — | none |
| D-50 | `src/game/useGame.ts:256-284`<br>`src/game/campaignProgress.ts:39-57`<br>`src/game/achievements.ts:104-112` | Inside a campaign level of a zone that is locked in the imported save: Settings, Import, Replace, then leave the game without drawing anything. | Leaving saves an untouched draft for that level into the imported save. getUnlockedZones counts any draft as progress, so the locked zone opens for good, and the 'new-horizons' achievement pays 50 tickets. | saveOnLeave stores an untouched campaign draft; campaignProgress.ts:47 does not use isUnderWay. In the previous version leaving without a move was safe (prior ledger, D-7). | protocol | CR | — | none |
| D-51 | `src/storage/progressStorage.ts:599`<br>`src/leaderboard/LeaderboardSync.tsx:58-68` | A player cleared the leaderboard name in the previous version (MC-19: the record stayed online), then updates the app. | The old save has an empty name, a player id and no leaderboardRemoval field, which is read as false: the record with the old name stays public and the app never removes it. The only way out is to type a name again and clear it. | The removal flag is set only when the name is cleared in the new version. An empty removal is harmless for players who were never listed (the GET answers 404). | protocol | CR | — | none |
| D-52 | `src/state/ProgressProvider.tsx:316-335`<br>`src/state/ProgressProvider.tsx:651`<br>`src/game/useGame.ts:217-230` | Web only, two tabs: a game is open in tab A; a save is imported in tab B; back in tab A the player goes on. | Tab A takes the imported document but importCount changes only in tab B, so the open game goes on. If the imported save has no draft for that board, playedElsewhere is false as well: the next move writes the old grid into the imported save, and a solve is credited to it. | The storage listener calls rebase without ending the sessions. Same consequence as MC-4, but it needs two tabs (outside the one-instance assumption). | concurrency | CR | — | none |
| D-53 | `src/state/ProgressProvider.tsx:653-667`<br>`src/leaderboard/api.ts:240-255` | (a) Import a save that has another player id on a device whose player is on the leaderboard. (b) After a transfer, rename the player on the new copy, then open the older copy. | (a) The former record of the device stays on the boards under its old name for good, next to the transferred one. (b) The older copy sends its older name (and lists again a player who had left the boards); totals are now protected, the name is not. | replaceProgress asks for a removal only when the player id stays the same; submitScore keeps the higher totals but always writes its own name. Second half of the consequence of CR-D-9. | protocol | CR | — | none |
| D-54 | `src/leaderboard/LeaderboardSync.tsx:73`<br>`src/leaderboard/LeaderboardSync.tsx:85-113`<br>`src/leaderboard/api.ts:223-255` | The GET of a delivery is slow. The name changes and Android recreates the activity in the same JavaScript runtime; the new component sends the new name. Then the old GET is answered. | The delivery of the unmounted component goes on: its late GET reads the newest revision, so its PATCH with the older name is accepted and overwrites the newer record. The new component believes its message is settled and sends nothing more until the next ranked change or launch. | sendingRef, which keeps sends in order, belongs to one mounted component; the cleanup sets `replaced`, which deliver() does not look at between its requests. Real trace old_delivery_after_remount. | concurrency | MC | Scenario 6 | none |

Looked at and not listed:
- *A second read after recovery*: the retry timer is not cleared when a read succeeds by another way (`ProgressProvider.tsx:287-291`), so the save is read once more. Harmless: storage answers in order and unsaved changes are replayed; complete state space of `MC_hunt_s4_load.cfg` and `Update_s4_readfail_live.cfg`.
- *A daily draft dated after today is replaced* (`:387-392`): written that way on purpose, for a clock that ran ahead; same as before.
- *Time of a replay that was only looked at is not kept*: stated in the code (`useGame.ts:213,268`); Reset would clear it as well.
- *Totals or the Historian reward go down when a daily is solved that was solved in the archive before*: needs the date to go back; follows from the rule the owner confirmed for CR-D-38.
- *On the day of the update the ticket count of that day can be too low* (seen in the confirmation of CR-5): the lower totals of CR-D-38 meet the start count stored by the old version. That day only; follows from the intended rule.
- *"Reset level" on an untouched or solved free board replaces the trip under way with an empty board* (seen in the confirmation of CR-2): `saveFreeDraft` has no guard for untouched boards (`ProgressProvider.tsx:469`). The previous version does the same.
- *Reminder syncs stop if a native call never answers*: no evidence that such a call exists.

## 7. Reference Pointers
- Analysis: `analysis-report.md`. Model: `spec/base.tla`, `spec/MC.tla`, `spec/Update.tla`. Real traces: `traces/`, `harness/trace-coverage.md`.
- Documents: `docs/leaderboard-api.md` (changed by the update), `ARCHITECTURE.md` §§ 6–8.
- `LEADERBOARD_URL` points to `http://127.0.0.1:18090` in this checkout. Use a mocked `fetch` or a local stub; never contact the production leaderboard. Treat GitHub as read-only.
