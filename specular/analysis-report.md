# Analysis Report: traintrack, update e2d8cde → ed7b97c

Audit trail for `modeling-brief.md` and `defect-ledger.json`. Old source: `e2d8cde` (the application code analyzed as `cef8782`); new source: `ed7b97c`. The report on the previous version belongs to the previous run and is not repeated.

## 1. Inputs and coverage

| Item | Count |
|---|---|
| Changed files | 53: 30 under `src/` (+1615/−667 lines), 20 under `tests/`, `docs/leaderboard-api.md`, `jest.config.js`, `tsconfig.json` |
| Changed functions read in both versions, with callers and consumers | all under `src/` |
| Prior findings re-examined | 39 unresolved records, each on the new source |
| Checkout differences that are not part of the update | `LEADERBOARD_URL` points to `127.0.0.1:18090`; the `specular/` folder was removed |

## 2. Decision: `MODEL_CHANGE_REQUIRED`

Projection of the changed branches on the old model. One difference would be enough; there is one in every part.

| Changed code | Old model | Difference |
|---|---|---|
| `ProgressProvider.tsx:331-356` `update` | `commit` with a finished document | Changes while unread are kept and replayed; new post-states of `HydrateApply` |
| `:266-314` `read` | One load per mount | New action (retry), new states |
| `progressStorage.ts:646-653` | `HydrateRead` reads the disk | Result comes from the queue |
| `wallet.ts:65-80` | Separate effect sets the day | The day starts inside every commit; new field |
| `useGame.ts:193-301` | Start time only; nothing on leaving | New commits on leaving and opening; new clock state |
| `GameScreen.tsx:431-453`, `TutorialScreen.tsx:172-181` | `navigate` pushes | Games are closed |
| `LeaderboardSync.tsx:75-126`, `api.ts:167-285` | Two-step requests, no order | Three-step deliveries, one at a time, retry, revision, removal |
| `reminders.ts:83-92` | Syncs interleave | Queue |
| `DailySummaryScreen.tsx:551-560`, `DailyArchiveScreen.tsx:195-206` | Mode from the rendered day | Mode from the current day |

Outside the model at its granularity, checked by reading and tests: `AppAlert.tsx`, `SaveTransfer.tsx`, `SettingsDialog.tsx`, `saveCode.ts`, `LeaderboardScreen.tsx`, `ShopScreen.tsx`, `stats.ts`, `achievements.ts`, `dailyProgress.ts` (time 0), `locale.ts`.

## 3. How the changes interact with the rest

| Question | Answer | Result |
|---|---|---|
| Who else reads a draft that is only `untouched`? | Home, campaign map and archive use `isUnderWay`; `getUnlockedZones` does not (`campaignProgress.ts:46-47`) | D-50 |
| When does `keepsDraft` refuse a draft that carries play time? | Slot with another started board; a weekly board of a past week stays there for good | D-44 |
| Which changes are wrong on a document they have not seen? | Completions merge; settings are absolute; drafts replace | D-43 |
| Is a message equal to `settledKeyRef` always on the server? | Not while another one is under way or unanswered | D-42 |
| What orders the sends of two mounted components? | Nothing; a late `GET` reads the newest revision | D-54 |
| Which requests have no revision? | The creation | D-45 |
| What can an unmounted provider still do? | `update` has no `mountedRef` check; only the removal calls it after an await | D-46 |
| What does a new provider assume about a queued write? | That it will succeed | D-47 |
| Which message does a finished write clear? | Any | D-48 |
| What is mounted inside the game that an import reloads? | The dialog that started the import | D-49 |
| Do old saves carry the new flags? | No removal flag | D-51 |
| Who else learns that an import happened? | Only the tab that made it | D-52 |
| Which leaderboard fields are protected from an older copy? | Totals, not the name; and the former record of a device is not removed | D-53 |
| Can the retry timer do harm after another read succeeded? | No, storage answers in order | not a finding |
| Can two games of one slot still be mounted? | Yes, in one case: a won game covered by the tutorial or the achievements stays under the summary or the next board, because `replace` and `popTo` act on the screen on top (`GameScreen.tsx:240,387-453`). It saves nothing (`useGame.ts:409`). The first answer here was "no" | CR-2, MASKED |
| What do the other effects of the flush see when an import restarts a game? | The completion effect still sees the old board; if it is solved, the win goes into the imported save (`useGame.ts:446-463`). Missed here, found during confirmation | CR-3 |
| Which date does a change get that is replayed later? | The date of the replay (`ProgressProvider.tsx:159-164,233-237`). Missed here, found during confirmation | CR-5 |
| What does a full sync at every return cancel? | Also today's reminder that Android has not delivered yet (`reminders.ts:37,100`). Missed here, found during confirmation | CR-7 |
| Do old saves and `TRAINTRACK1.` codes load without a false warning? | Yes, tested with a full save exported by the old code (`harness/regression/`) | not a finding |
| Are the new fields of an old save filled correctly? | Not `freeSolvedIds`: it starts empty and `freeLastSolvedId` is overwritten by the next counted board (`ProgressProvider.tsx:489`), so the last solved board can count twice. The first answer here was that it still counts | CR-1 |

## 4. Fix of each prior finding

Evidence per record: `spec/previous-findings.md`.

## 5. Limits

- No phone or emulator. The stub applies the rules written in `docs/leaderboard-api.md`; only the confirmation of MC-26 also used a local PocketBase.
- Activity re-creation is an unmount and a mount in one JavaScript runtime. Whether a request or write is under way at that moment depends on the phone.
- Two tabs and two devices were read, not modeled.
