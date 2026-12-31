# Bug Report: TrainTrack, update e2d8cde → ed7b97c

## Summary

- New findings from model checking: 8. The 22 model-checking findings of the previous run no longer occur on their old paths (`previous-findings.md`).
- Every finding also has a real trace: the app's own code took the same path in the harness and the model accepted it. All 8 were reproduced in confirmation (`confirmation-report.md`), which found five more by code review: CR-1, CR-2, CR-3, CR-5 and CR-7. CR-3 and CR-5 have since been added to the model, see below.
- Configurations: `spec/gen_cfgs.py`; logs: `spec/output/<configuration>_bfs.out`. Runs that ended at their time limit are budget-limited searches, not proofs.

| # | Finding | Severity | Ledger |
|---|---|---|---|
| MC-23 | A message equal to the last settled one is not sent while another is under way, so the leaderboard keeps the other name or totals | High | D-42 |
| MC-24 | After a failed first read, opening a board replaces the stored game of that board once the save can be read | High | D-43 |
| MC-25 | Study time is forgotten on leaving when the slot still holds another started board, such as last week's | Medium | D-44 |
| MC-26 | A first submission that reaches the server late is not covered by the revisions: the newer one is refused for good, or a removed name becomes public again | Medium | D-45 |
| MC-27 | A removal answered after the activity was recreated lets the old provider overwrite newer progress | Medium | D-46 |
| MC-28 | After the activity was recreated, the failure of a write that was still pending is not shown | Medium | D-47 |
| MC-29 | An older slow write that lands clears the message that a newer change is not saved | Medium | D-48 |
| MC-30 | A delivery that outlives its component overwrites the newer leaderboard record with an older name | Medium | D-54 |

## Outcomes

| Configuration | Result | States generated / distinct / left | Depth |
|---|---|---|---|
| `MC` | no violation, time limit | 2,025,379 / 921,626 / 319,089 | 24 |
| `MC_hunt_baseline` | no violation, time limit | 1,678,463 / 836,314 / 366,882 | 20 |
| `MC_hunt_render_gap` | violated: `SlotKeepsNewestGame` | 271 / 190 / 72 | 14 |
| `MC_hunt_s1_free_twice` | no violation, complete | 15819 / 8356 / 0 | 36 |
| `MC_hunt_s1_won_board` | no violation, complete | 11042 / 7354 / 0 | 41 |
| `MC_hunt_s2_daily` | no violation, complete | 89940 / 52755 / 0 | 56 |
| `MC_hunt_s2_revived` | no violation, complete | 840523 / 466066 / 0 | 65 |
| `MC_hunt_s2_shared_slot` | no violation, time limit | 843,489 / 640,686 / 133,586 | 31 |
| `MC_hunt_s3_import` | violated: `ImportIsolation` | 2173 / 1722 / 621 | 15 |
| `MC_hunt_s3_import_queue` | no violation, complete | 237486 / 152677 / 0 | 36 |
| `MC_hunt_s4_early_ui` | no violation, complete | 23794 / 11626 / 0 | 33 |
| `MC_hunt_s4_load` | no violation, complete | 38826 / 21838 / 0 | 37 |
| `MC_hunt_s4_queue` | no violation, time limit | 1,834,837 / 870,270 / 324,312 | 24 |
| `MC_hunt_s4_remount` | no violation, complete | 265 / 183 / 0 | 20 |
| `MC_hunt_s4_remount_game` | no violation, complete | 895832 / 410294 / 0 | 45 |
| `MC_hunt_s5_clock_back` | no violation, complete | 112846 / 77981 / 0 | 60 |
| `MC_hunt_s5_reminder` | no violation, complete | 10163 / 5451 / 0 | 48 |
| `MC_hunt_s5_streak` | no violation, complete | 339366 / 217267 / 0 | 60 |
| `MC_hunt_s5_tickets` | no violation, complete | 50807 / 32605 / 0 | 44 |
| `MC_hunt_s7_reminders` | no violation, complete | 569654 / 263438 / 0 | 38 |
| `MC_hunt_s8_clock` | no violation, time limit | 1,167,183 / 809,379 / 207,320 | 28 |
| `Update_discharge` | no violation, time limit | 1,010,969 / 489,928 / 217,420 | 22 |
| `Update_focus` | no violation, time limit | 790,652 / 453,556 / 164,069 | 26 |
| `Update_full` | violated: `RecoveryKeepsStoredGames` | 457 / 280 / 109 | 12 |
| `Update_full_rest` | no violation, time limit | 965,521 / 477,173 / 178,695 | 25 |
| `Update_s3_import_rest` | no violation, complete | 173600 / 107560 / 0 | 51 |
| `Update_s4_hang_live` | no violation, complete | 76 / 50 / 0 | 17 |
| `Update_s4_readfail_live` | no violation, complete | 5058 / 2492 / 0 | 34 |
| `Update_s4_remount_fail` | violated: `StoredNewestOrTold` | 127 / 90 / 19 | 13 |
| `Update_s4_settles_live` | no violation, complete | 404 / 276 / 0 | 20 |
| `Update_s4_slow` | violated: `SlowSaveStaysTold` | 110 / 80 / 19 | 15 |
| `Update_s5_late_read` | violated: `DayTicketsExact` | 2324 / 1386 / 431 | 18 |
| `Update_s5_late_read_rest` | no violation, time limit | 2,234,495 / 825,317 / 66,127 | 57 |
| `Update_s6_failure_live` | violated: `RecordConverges` | 8834 / 3876 / 0 | 34 |
| `Update_s6_failure_rest_live` | no violation, complete | 46130 / 19477 / 0 | 48 |
| `Update_s6_faults` | violated: `NoNameNoRecord` | 11621 / 5794 / 1287 | 21 |
| `Update_s6_faults_rest` | no violation, complete | 55919 / 22871 / 0 | 46 |
| `Update_s6_first` | violated: `NoNameNoRecord` | 6835 / 3474 / 763 | 25 |
| `Update_s6_first_live` | no violation, complete | 2156 / 1089 / 0 | 40 |
| `Update_s6_first_rest` | no violation, complete | 30634 / 12645 / 0 | 50 |
| `Update_s6_names` | violated: `BelievedCurrentIsCurrent` | 16710 / 8919 / 1371 | 26 |
| `Update_s6_names_rest` | no violation, complete | 61649 / 29388 / 0 | 59 |
| `Update_s6_old_delivery` | violated: `CurrentPastKnown` | 4872 / 2441 / 294 | 25 |
| `Update_s6_old_provider` | violated: `StoredNewestOrTold` | 828 / 517 / 99 | 18 |
| `Update_s6_old_provider_kept` | violated: `AcknowledgedIsKept` | 1258 / 773 / 131 | 20 |
| `Update_s6_post` | violated: `BelievedCurrentIsCurrent` | 1094 / 569 / 64 | 25 |
| `Update_s6_restart` | violated: `StoredNewestOrTold` | 78797 / 38649 / 10749 | 25 |
| `Update_s6_restart_rest` | no violation, complete | 619660 / 300008 / 0 | 79 |
| `Update_s6_serial_live` | no violation, complete | 608 / 307 / 0 | 31 |
| `Update_s8_slot` | violated: `NoTimeTooShort` | 1063 / 830 / 213 | 19 |
| `Update_s9_left_open` | violated: `RecoveryKeepsStoredGames` | 186 / 125 / 30 | 11 |
| `Update_s9_recover` | violated: `RecoveryKeepsStoredGames` | 356 / 256 / 101 | 10 |
| `Update_s9_recover_played` | violated: `NoPlayedBoardReplacesStoredGame` | 754 / 534 / 199 | 11 |

Simulation follow-up of the searches that ended at their time limit (traces of up to 90 steps, 2 minutes each):

| Configuration | Result | States checked | Traces | Mean length |
|---|---|---|---|---|
| `MC_hunt_baseline` | no violation | 323088 | 7385 | 42 |
| `MC_hunt_s2_shared_slot` | no violation | 192796 | 4177 | 47 |
| `MC_hunt_s4_queue` | no violation | 363453 | 11047 | 30 |
| `MC_hunt_s8_clock` | no violation | 289120 | 6535 | 40 |
| `MC` | no violation | 387193 | 9261 | 36 |
| `Update_discharge` | no violation | 462036 | 11211 | 41 |
| `Update_focus` | no violation | 302490 | 5130 | 49 |
| `Update_full_rest` | no violation | 267743 | 4441 | 57 |

Reachability canaries (`Update_wit_*`): 12 of 12 are violated, as they must be: the paths of the update are reached.

## Causes found during confirmation, then added to the model

Both were missed by the first campaign because the model was wrong, not because the search was too short. Their status comes from the confirmation (`finding-confirmation/`), not from these runs.

- **CR-3**, `MC_hunt_s3_import` violates `ImportIsolation`: a board is won, a save is imported from that game, `InitSession` loads the board of the imported save, and `StaleSolvedEffect` (the completion effect of the same flush, `useGame.ts:446-463`) still sees the solved board and records the win in the imported save. The old model had no such step and reported this configuration as complete without a violation; it rejected the real traces `import_from_won_level` and `import_from_won_weekly`. `Update_s3_import_rest` finds no other cause.
- **CR-5**, `Update_s5_late_read` violates `DayTicketsExact`: a daily is won while the save cannot be read, midnight passes, the save is read, and `Rebase` credits the tickets to the new day. The ghost `earn` counted a replayed change on the day of the replay, as the code does; it now counts it on the day the change was made. Real trace: `read_fails_over_midnight`. `Update_s5_late_read_rest` found no other cause within its 6 minutes.

CR-1, CR-2 and CR-7 lie outside the model (`brief-coverage.md`, Gaps) and rest on their tests.

## Violated, but not findings

- `MC_hunt_render_gap` (`BatchedRender` and `EagerReact` off): a board is opened again before React has rendered the save made on leaving it. Two presses would have to fall into the gap; React renders the state of one press before it handles the next. Same disposition as in the previous run.
- `Update_s6_old_provider`, `Update_s6_restart`: the first visible symptom of MC-27 (the removal flag differs between memory and disk); `Update_s6_old_provider_kept` shows the loss itself.
- `Update_s6_faults`, `Update_s6_failure_live`, `Update_s6_post`: MC-26 and MC-23 by other routes. The `_rest` runs mark exactly these two causes in the ghost set and find no other one in their complete state spaces; with a remount there is one more, MC-30.
- `Update_s6_restart_rest` first showed a message that is sent before the change behind it is stored: a save that is rejected, or slower than the 2 s delay, and a kill leave a record the device does not know. The previous version sends in the same way, and losing the last change to a kill is documented as accepted (`ARCHITECTURE.md:224`); not caused by the update. The configuration now prunes it (`StoredBeforeSent`).
- `Update_full`: MC-24, the shallowest of the known causes, in the complete `MCNext`. `Update_full_rest` looks past all of them.

## Model corrections made on the way

- Storage answers in the order it was asked (`ReadFirst`); without it a save read again could be applied after a later write, which `SerialExecutor.java` rules out.
- Timers and answers wait for the render of a press (`Prompt` in `MC.tla`), because React renders discrete events before the task ends.
- `DayTicketsExact` speaks about the day the app shows.
- A replay on which nothing was drawn starts a new attempt when it is opened again; the code says so, and Reset clears the clock at any time.
- Earlier runs of the same configurations, before the last refinements of ghost state and gates, went further without another cause: `MC` 8.2 million states generated, `MC_hunt_baseline` 7.4, `MC_hunt_s4_queue` 7.2, `Update_discharge` 6.0, `Update_full_rest` 5.1, `Update_focus` 4.9, `MC_hunt_s2_shared_slot` 3.1 (`spec/output/superseded/`, or the campaign log for those rerun since).


---

## MC-23: A message equal to the last settled one is not sent while another is under way, so the leaderboard keeps the other name or totals

- **Scenario**: Scenario 6
- **Severity**: High
- **Property violated**: `BelievedCurrentIsCurrent`
- **Configuration**: `Update_s6_names.cfg`
- **Counterexample**: 26 states, `spec/output/Update_s6_names_bfs.out`
- **Ledger**: D-42

### Trace summary

1. 'ann' is settled or being sent; the name is cleared, the removal is sent (`GET`, `PATCH`).
2. While the removal is under way 'ann' is typed again: the message equals `settled`, so `job` stays `none`.
3. The removal lands: the record is emptied and `settled` becomes the removal. Nothing is scheduled; the named player is off the boards.
4. Other forms: name A, B, A (trace `name_back_and_forth`); B reached the server but its answer was lost.

### Root cause

The send effect of LeaderboardSync returns without scheduling anything when key === settledKeyRef.current (LeaderboardSync.tsx:76-78). settledKeyRef is the last message the server took, not what the server will hold when the delivery under way lands. Sequence: message A is settled; the name changes and B is being sent (it needs a GET and a PATCH, up to 10 s each); the name goes back and the message is A again; the effect finds it settled and returns; B lands and settledKeyRef becomes B, but the effect does not run again because key did not change. The record keeps B until the next ranked change or launch. The same happens when B reached the server but its answer was lost (counterexample spec/output/Update_s6_faults_rest_bfs.out before the constraint NoStaleSkip), with a cleared name typed again (the named player's record stays emptied) and with a name typed and cleared again (a player who left stays listed, NoNameNoRecord). The previous version compared with the last message sent and sent A. Real traces on the same path: traces/name_back_and_forth.ndjson, traces/name_cleared_again.ndjson. Ledger row D-42.

### Affected code

- `src/leaderboard/LeaderboardSync.tsx:76`
- `src/leaderboard/LeaderboardSync.tsx:92-96`
- `src/leaderboard/LeaderboardSync.tsx:104-113`

### Recommendation

Decide after `await sendingRef.current` whether the message is already on the server, and forget `settledKeyRef` when another delivery starts.

---

## MC-24: After a failed first read, opening a board replaces the stored game of that board once the save can be read

- **Scenario**: Scenario 9
- **Severity**: High
- **Property violated**: `RecoveryKeepsStoredGames`
- **Configuration**: `Update_s9_recover.cfg`
- **Counterexample**: 10 states, `spec/output/Update_s9_recover_bfs.out`
- **Ledger**: D-43

### Trace summary

1. The read at launch fails; the game goes on with an empty document.
2. Today's daily is opened: an untouched draft is saved, which asks for the save again.
3. The read succeeds and holds a started game of today. `rebase` puts the empty board in its place; the write stores it.
4. Second path (`Update_s9_left_open_bfs.out`): a weekly board is opened and left open, the save is read and shown, and leaving the board saves it empty over the stored game.

### Root cause

The repair of MC-9 lets the player go on while the save cannot be read and reads it again later. Two paths then destroy a started game that the stored save holds. (1) Replay: the changes of the session are applied to the loaded save (rebase, ProgressProvider.tsx:233-237,280-285), and a draft change replaces whatever the slot holds. Opening today's daily or an archive day at once saves a draft marked untouched (useGame.ts:250-253); saveDailyDraft checks only for a newer date and keepsDraft protects only another board (:179-181), so the started game of the same day becomes an empty board with a new start time. In the other modes one move is enough (Update_s9_recover_played.cfg). (2) The game left open: a game opened before the read succeeded is not loaded again afterwards, because neither importCount nor the return check changes (useGame.ts:217-230); its next move, or just leaving it, saves its own empty or older board over the recovered one (Update_s9_left_open.cfg). The result is written to storage without a message. The previous version stored nothing in such a session, so the stored game survived. Real traces on the same paths: traces/read_fails_board_opened.ndjson and traces/read_fails_game_left_open.ndjson (half-played weekly board loaded and stored, then replaced by an untouched one on leaving). Ledger row D-43. Condition: getItem rejects at launch, as in MC-9, and the board is opened before a later read succeeds.

### Affected code

- `src/state/ProgressProvider.tsx:233-237`
- `src/state/ProgressProvider.tsx:270-292`
- `src/state/ProgressProvider.tsx:385-396`
- `src/state/ProgressProvider.tsx:358-365`
- `src/game/useGame.ts:217-230`
- `src/game/useGame.ts:250-253`

### Recommendation

Load open games again when the save is read at last. When a read succeeds after a failed one, keep the stored draft unless the session's own one has more on it, and load open games again (as after an import).

---

## MC-25: Study time is forgotten on leaving when the slot still holds another started board, such as last week's

- **Scenario**: Scenario 8
- **Severity**: Medium
- **Property violated**: `NoTimeTooShort`
- **Configuration**: `Update_s8_slot.cfg`
- **Counterexample**: 19 states, `spec/output/Update_s8_slot_bfs.out`
- **Ledger**: D-44

### Trace summary

1. The save holds last week's started weekly board; the new week begins.
2. This week's board is opened, one unit of time passes, the player leaves: the untouched draft with the time is refused.
3. The board is opened again at 0 and solved: 0 is recorded for 1 unit played.

### Root cause

The repair of MC-22 stores the play time of a board on which nothing is drawn in a draft marked untouched. keepsDraft refuses such a draft when the slot holds another board that was started. For the weekly challenge that other board can be last week's unfinished one, which can never be opened again and stays in the slot until this week's first move. Opening this week's board, thinking, leaving and opening it again therefore restarts the clock at zero, and the best time is stored too short, exactly as in MC-22. The same holds for an archive day or an Inferno level next to a started one. Real trace on the same path: traces/study_time_slot_taken.ndjson (one unit on the board, 0 stored). Ledger row D-44.

### Affected code

- `src/state/ProgressProvider.tsx:175-181`
- `src/state/ProgressProvider.tsx:436-451`
- `src/state/ProgressProvider.tsx:412-421`
- `src/state/ProgressProvider.tsx:495-509`
- `src/game/useGame.ts:250-274`

### Recommendation

Let an untouched draft replace a board that can no longer be opened (another week), or keep the play time apart from the draft.

---

## MC-26: A first submission that reaches the server late is not covered by the revisions: the newer one is refused for good, or a removed name becomes public again

- **Scenario**: Scenario 6
- **Severity**: Medium
- **Property violated**: `NoNameNoRecord`
- **Configuration**: `Update_s6_first.cfg`
- **Counterexample**: 25 states, `spec/output/Update_s6_first_bfs.out`
- **Ledger**: D-45

### Trace summary

1. First submission: `GET` 404, `POST` on its way; the name is cleared meanwhile.
2. The client gives the `POST` up after 10 s and starts the removal: `GET` 404, so nothing to remove, done.
3. The late `POST` creates the record with the name the player gave up.
4. With another name instead of none, the second `POST` gets 400 and counts as settled (`Update_s6_post_bfs.out`).

### Root cause

Updates carry a revision, so a late one is refused. The creating POST has none. If it gets no answer within 10 s the client gives up, but the server may still carry it out. (a) The name or totals change, the next delivery's GET still answers 404, the late POST creates the record, and the second POST is refused with 400; isTemporaryError counts 400 as final (api.ts:57-67), so settledKeyRef is set and the older values stay (BelievedCurrentIsCurrent, Update_s6_post.cfg; liveness RecordConverges, Update_s6_failure_live.cfg). (b) The name is cleared, the removal's GET answers 404 and counts as done (api.ts:275-277), then the late POST publishes the name. After a remount of the provider two creations can overlap without any timeout (Update_s6_restart). Real trace on path (a): traces/first_submission_late.ndjson. Ledger row D-45.

### Affected code

- `src/leaderboard/api.ts:57-67`
- `src/leaderboard/api.ts:231-238`
- `src/leaderboard/api.ts:275-277`
- `src/leaderboard/LeaderboardSync.tsx:94-96`

### Recommendation

Treat 400 on the creation as a conflict (read again); after a creation without an answer, keep the removal pending for some time or check again at the next launch.

---

## MC-27: A removal answered after the activity was recreated lets the old provider overwrite newer progress

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Property violated**: `AcknowledgedIsKept`
- **Configuration**: `Update_s6_old_provider_kept.cfg`
- **Counterexample**: 20 states, `spec/output/Update_s6_old_provider_kept_bfs.out`
- **Ledger**: D-46

### Trace summary

1. A removal is being sent when the provider is mounted again.
2. The new provider loads the save; a change is stored and its caller gets `true`.
3. The removal is answered: the old provider writes its old document. The stored change is gone from the disk.

### Root cause

After a removal, deliver() calls markLeaderboardRemoved() of the provider it was rendered under (LeaderboardSync.tsx:89-92), without looking whether the component is still mounted. update() and write() of ProgressProvider do not check mountedRef either: they apply the change to the progressRef of the unmounted provider and hand that old document to the shared write queue. Sequence: the name was cleared and its removal is under way; Android recreates the activity in the same JavaScript runtime (the case of MC-7); the new provider loads the save, the player makes progress and it is stored and acknowledged; the removal is answered; the old document is written over it, or replaces it in the waiting write. The newer progress exists only in memory until the next change and is lost if the app closes first. The previous version called no provider function after an awaited request. Real trace on the same path: traces/removal_after_remount.ndjson (setting 1 stored, then 0). Ledger row D-46.

### Affected code

- `src/leaderboard/LeaderboardSync.tsx:85-93`
- `src/state/ProgressProvider.tsx:331-356`
- `src/state/ProgressProvider.tsx:239-259`
- `src/state/ProgressProvider.tsx:629-635`

### Recommendation

Do nothing in `update` when the provider is unmounted, and check `replaced`/mounted before `markLeaderboardRemoved`.

---

## MC-28: After the activity was recreated, the failure of a write that was still pending is not shown

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Property violated**: `StoredNewestOrTold`
- **Configuration**: `Update_s4_remount_fail.cfg`
- **Counterexample**: 13 states, `spec/output/Update_s4_remount_fail_bfs.out`
- **Ledger**: D-47

### Trace summary

1. A setting is changed; its write is under way.
2. The provider is mounted again and starts from the queued document.
3. The write is rejected. Disk: old save. Memory: new value, no message, nothing pending.

### Root cause

The repair of MC-7 lets a new provider start from the newest queued save (loadProgress, progressStorage.ts:649-653) before that write has settled. If the write is then rejected, the error belongs to a caller of the unmounted provider, whose setError does nothing (ProgressProvider.tsx:241-245). The new provider shows the document as loaded, has no unsaved change and no message, while the storage holds the older save. The change is lost if the app closes before another change is made. Real trace on the same path: traces/remount_write_fails.ndjson. Ledger row D-47. Condition: two faults together, a recreated activity and a rejected write.

### Affected code

- `src/storage/progressStorage.ts:649-653`
- `src/state/ProgressProvider.tsx:241-256`
- `src/state/ProgressProvider.tsx:270-292`

### Recommendation

Let the new provider wait for the queued write or subscribe to its result.

---

## MC-29: An older slow write that lands clears the message that a newer change is not saved

- **Scenario**: Scenario 4
- **Severity**: Medium
- **Property violated**: `SlowSaveStaysTold`
- **Configuration**: `Update_s4_slow.cfg`
- **Counterexample**: 15 states, `spec/output/Update_s4_slow_bfs.out`
- **Ledger**: D-48

### Trace summary

1. One write is under way, a second change waits.
2. The timers of both fire: 'not saved' is shown.
3. The first write lands and clears the message; the second change is still not stored.

### Root cause

Each write() announces its change as not saved after 10 s, 'until it lands' (ProgressProvider.tsx:142-143,246). setError(null) runs for every write that finishes (:251), whichever change it held. With one write under way and one waiting, both older than 10 s, the end of the first clears the message although the second change is still not stored and its own timer has already fired. If the second write then hangs or the app is closed, the player was last told that all is well. Real trace on the same path: traces/slow_writes.ndjson. Ledger row D-48.

### Affected code

- `src/state/ProgressProvider.tsx:142-143`
- `src/state/ProgressProvider.tsx:239-259`

### Recommendation

Clear the message only when no change is left in `unsavedRef`.

---

## MC-30: A delivery that outlives its component overwrites the newer leaderboard record with an older name

- **Scenario**: Scenario 6
- **Severity**: Medium
- **Property violated**: `CurrentPastKnown`
- **Configuration**: `Update_s6_old_delivery.cfg`
- **Counterexample**: 25 states, `spec/output/Update_s6_old_delivery_bfs.out`
- **Ledger**: D-54

### Trace summary

1. A delivery of 'ann' waits for its `GET`; the name becomes 'bob'.
2. The provider and `LeaderboardSync` are mounted again; the new component sends 'bob', which is settled.
3. The old `GET` is answered with the newest revision; the old component writes 'ann' with the next one. Nothing is scheduled any more.

### Root cause

LeaderboardSync sends one message at a time, but the promise that orders the sends (sendingRef, LeaderboardSync.tsx:73,104-113) belongs to one mounted component. When Android recreates the activity in the same JavaScript runtime, the delivery under way goes on: the cleanup only sets `replaced`, which deliver() checks for the retry, not between its GET and its PATCH. If its GET is answered after the new component has sent a newer message, it reads the newest revision and its PATCH with the older name is accepted (api.ts:188-255). The new component has its message settled and does not send again until the next ranked change or launch; other players see the older name. Totals are protected by the maximum. CurrentPastKnown is BelievedCurrentIsCurrent without the causes of MC-23 and MC-26. Real trace on the same path: traces/old_delivery_after_remount.ndjson. Ledger row D-54.

### Affected code

- `src/leaderboard/LeaderboardSync.tsx:73`
- `src/leaderboard/LeaderboardSync.tsx:85-113`
- `src/leaderboard/api.ts:223-255`

### Recommendation

Check in `deliver` after the read whether the component is still mounted, and keep the promise that orders the sends at module level.

