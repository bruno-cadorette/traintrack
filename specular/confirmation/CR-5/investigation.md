# CR-5 investigation (Scenario 5: changes of the local date), ed7b97c

## Code audit
- `src/state/ProgressProvider.tsx:160-164` `applyChange` reads the local date **when it runs** and starts that ticket day before and after the change.
- `:340-345` `update` applies a change at once and keeps it in `unsavedRef` until a write holds it. Only the function is kept, not the date it was made on.
- `:234-237` `rebase` applies every unsaved change again, with `applyChange`, on a document that was not made here. The date is read again, so it is the date of the re-application.
- Callers of `rebase`: `read` (`:266-295`, a save that becomes readable after a failed read), and on the web `onStorage` (`:318-326`) and `update` (`:334-339`), when another tab wrote.
- `src/game/wallet.ts:64-81` `startTicketDay` closes the stored day with what the stored document had earned, so without the unsaved changes.

## Trigger
1. The app starts on day D and `AsyncStorage.getItem` rejects. `loadProgress` answers `retryable`, the player plays "without saving".
2. The player wins the daily puzzle of D. The change waits in `unsavedRef`.
3. The save becomes readable on D+1: a resume (`:300-304`) or the provider's own retry, at most 60 s apart (`:287-291`).
4. `rebase`: the ticket day D is closed without the win, D+1 starts, the win is applied: its tickets count on D+1.

Reachable through normal use plus one platform fault (failing reads), which the code handles on purpose.
Safeguards looked at: `canPersist` keeps LeaderboardSync silent meanwhile, so D is never sent. `submitScore` keeps the higher `dayTickets` of the same day, so it does not correct the value. Nothing moves tickets between days later.

## Developer knowledge
- `ProgressProvider.tsx:618`: "Every change starts the day it is made on".
- `:148-152`: a change "is applied again when the save turns out to be another one, read late or written by another tab": the date is not mentioned.
- `docs/leaderboard-api.md`: `dayTickets` = "tickets earned on `day`".
- `tests/state/ProgressProvider.test.tsx` "reads the save again after a failed read..." stays within one day. "today's tickets" tests have a readable save.

## Known status
- GitHub REST, read-only, 2026-12-28: no issues; pull requests 1 to 8, all merged. None reports this. The code was added by 352be9e (PR #8).
- Findings registry: MC-12 (late start of the day) and MC-13 (date going back) are other mechanisms; MC-9 (nothing saved after one failed read) is what PR #8 fixed here.
- Novelty: NEW.

## Other paths of the Scenario, storage working: correct
- Daily opened before midnight and won after: recorded on D, streak kept, tickets on D+1, replay opens as archive, menu offers D+1.
- One-hour clock step across midnight and back: count of D found again.
- Seven remembered days: D's count is lost only after eight other dates were visited before D comes back. Documented limit, not reported.

## Separate observation, not part of the verdict
The update lowers `getEarnedTickets` for dailies replayed from the archive (intended, CR-D-38), but keeps the `startTickets` the old version stored that same day. A save made by the old code (3 dailies, 2 replayed, opened on 6 November: start 155) read by the new one has 135 tickets; winning 100 tickets that day shows 80. It lasts for the day of the update only. Probe: `notes/update_day_probe_*.test.tsx`.
