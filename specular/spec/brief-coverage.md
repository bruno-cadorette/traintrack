# Brief Coverage: traintrack, update e2d8cde → ed7b97c

Audit of the spec against `modeling-brief.md`. Outcomes and state counts are in `bug-report.md`; every configuration comes from `gen_cfgs.py`. `Update_*` needs the module `Update.tla`, the others `MC.tla`.

## 1. Scenarios

| Scenario | Configurations | Reached (canary or real trace) |
|---|---|---|
| 1 Won board | `MC_hunt_s1_won_board`, `MC_hunt_s1_free_twice` | Traces `won_board_redo`, `free_counted_twice` |
| 2 Shared slot | `MC_hunt_s2_shared_slot`, `MC_hunt_s2_daily`, `MC_hunt_s2_revived` | Traces `archive_old_screen`, `tutorial_over_level`, `old_daily_completes` |
| 3 Import | `MC_hunt_s3_import`, `Update_s3_import_rest`, `MC_hunt_s3_import_queue` | `Update_wit_reload`; traces `import_from_won_level`, `import_from_won_weekly` |
| 4 Reading, writing, remounting | `MC_hunt_s4_*`, `Update_s4_*`, `Update_s6_old_provider*` | `Update_wit_import_store`, `Update_wit_load_queued` |
| 5 Local date | `MC_hunt_s5_*`, `Update_s5_late_read*` | `Update_wit_day_back`; trace `read_fails_over_midnight` |
| 6 Submissions | `Update_s6_*` | `Update_wit_retry`, `Update_wit_conflict`, `Update_wit_refused_post`, `Update_wit_removal` |
| 7 Reminder syncs | `MC_hunt_s7_reminders`, `MC_hunt_s5_reminder` | `Update_wit_skipped_sync` |
| 8 Play clock | `MC_hunt_s8_clock`, `Update_s8_slot` | `Update_wit_leave_saves`, `Update_wit_kept_draft` |
| 9 Playing before the save is read | `Update_s9_recover`, `Update_s9_recover_played` | `Update_wit_recovered` |
| Everything together | `MC`, `Update_full`, `Update_full_rest`, `Update_focus`, `MC_hunt_baseline` | |
| Omitted context | `Update_discharge` (`DischargeContext`, `FocusIsComplete`) | |

## 2. Properties

| Property | Module | Enabled in |
|---|---|---|
| `StoredNewestOrTold`, `AcknowledgedIsKept`, `FailedLoadNeverOverwrites`, `SolveRecordedOnce`, `DailyKeepsOpeningDate` | base | every safety configuration (`StoredNewestOrTold` off in `Update_s6_old_provider_kept`; `AcknowledgedIsKept` means something where `MaxChange > 0`) |
| `DiskNeverOlder`, `SuccessIsMonotone`, `NoSolvedDraftSaved`, `NoWriteWithoutPermission` | base | `MC`, `MC_hunt_*`, `Update_full*`, `Update_s4_*`, `Update_s8_*`, `Update_s9_*`; `DiskNeverOlder` also in the submission runs |
| `OneSessionPerSlot`, `OneRead`, `OneDelivery`, `OwnerIsUnique` and the other structural invariants | base | every safety configuration |
| Scenario properties 1 to 5, 7, 8 | base | the `MC_hunt_*` configuration of the Scenario; several again in `Update_full*` |
| `RecoveryKeepsStoredGames` | Update | `Update_s9_*`, `Update_full` |
| `ImportIsolationPastKnown`, `DayTicketsPastKnown` | Update | `Update_s3_import_rest`, `Update_s5_late_read_rest`, `Update_full_rest`, `Update_focus` |
| `BelievedCurrentIsCurrent`, `NoNameNoRecord`; `CurrentPastKnown`, `NoNamePastKnown` | Update | `Update_s6_*`, `Update_full*`, `Update_focus` |
| `RevisionsGrow` | Update | `Update_s6_names*`, `_faults*`, `_first*`, `_restart*` |
| `RecordConverges`, `ConvergesPastKnown`, `SaveSettlesOrTold` | Update | `*_live` |
| `SlowSaveStaysTold`, `OnlyImportReplacesUnreadable` | Update | `Update_s4_slow`, `Update_full*` |

Retired: `NoOldEffectInImportedSave` (the ticket day is no longer computed from a rendered document), `SerialSubmissionsAreCurrent` (part of `CurrentPastKnown`), `MC_hunt_strict_mode` (the app does not use StrictMode, and two mounts of one provider now share one read).

## 3. Update actions

Every action changed by the update is in `AffectedActions` of `Update.tla`; the unchanged ones that establish or read its state are in `InteractionActions`; the four omitted ones are covered by `EnvUpdate`. `UPDATE-MAP` comments in `base.tla` name the focus operator, and each focus operator names the reference actions and code.

## 4. Gaps

- Three confirmed findings lie outside the model and rest on tests alone: CR-1 (an old save without the list of solved boards), CR-2 (a won game left under the next one; `OneSessionPerSlot` holds only because the model opens the summary and the next board from the top of the stack), CR-7 (a reminder that Android delivers late).
- Two more were outside it until confirmation showed them and are now covered: CR-3 (`StaleSolvedEffect`) and CR-5 (ghost `earn`).

- Not modeled, tested or read instead: see the brief, § 3.2.
- `MaxChange` is 0 in the large configurations, so `AcknowledgedIsKept` is only checked in the storage and remount runs.
- The configurations that reached their time limit are listed in `bug-report.md`.
