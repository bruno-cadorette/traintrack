#!/usr/bin/env python3
"""Writes MC.cfg, MC_hunt_*.cfg and Update_*.cfg from one table, so that every
configuration lists every constant.  Run it in spec/ after changing the table.
Files named Update_* need the module Update.tla, the others MC.tla."""
import pathlib

DEFAULT = dict(
    Modes='{"daily"}', Levels='{1}', MaxDay=2, DaysPerWeek=1, GridMax=1, TargetTime=1, CosmeticPrice=20,
    Names='{""}', Hours='{18}', DaysAhead=2,
    RemindersSupported='FALSE', NotifGranted='TRUE', LeaderboardConfigured='FALSE', StrictMode='FALSE', BatchedRender='TRUE',
    InitialDisks='<- MCDisksAll', ImportDocs='<- MCImportsNone', MaxChange=0,
    EagerReact='TRUE', EagerIO='FALSE', EarlyUI='FALSE', StaleMenus='FALSE', FastPlayer='FALSE',
    MaxDepth=4, MaxOpen=2, MaxMenu=1, MaxMove=2, MaxImport=0, MaxPref=0, MaxOther=0, MaxName=0, MaxReminder=0, MaxBuy=0,
    MaxMidnight=1, MaxStepBack=0, MaxHour=0, MaxAway=0, MaxTick=0,
    MaxCrash=1, MaxRemount=0, MaxReadFail=1, MaxWriteFail=1, MaxHang=0, MaxNetFail=0, MaxTimeout=0, MaxSlow=0)
GROUPS = [
    ('Board and calendar', 'Modes Levels MaxDay DaysPerWeek GridMax TargetTime CosmeticPrice'),
    ('Settings', 'Names Hours DaysAhead'),
    ('Platform', 'RemindersSupported NotifGranted LeaderboardConfigured StrictMode BatchedRender'),
    ('Documents', 'InitialDisks ImportDocs'),
    ('Ghost: commits tracked one by one', 'MaxChange'),
    ('Scheduling gates (MC.tla header)', 'EagerReact EagerIO EarlyUI StaleMenus FastPlayer'),
    ('Player workload', 'MaxDepth MaxOpen MaxMenu MaxMove MaxImport MaxPref MaxOther MaxName MaxReminder MaxBuy'),
    ('Dates and time', 'MaxMidnight MaxStepBack MaxHour MaxAway MaxTick'),
    ('Faults', 'MaxCrash MaxRemount MaxReadFail MaxWriteFail MaxHang MaxNetFail MaxTimeout MaxSlow')]
SAFETY = 'StoredNewestOrTold AcknowledgedIsKept FailedLoadNeverOverwrites SolveRecordedOnce DailyKeepsOpeningDate'.split()
STRUCT = 'TypeOK BottomIsHub FlushHasEffects OwnerIsUnique PersistOnlyWhenLoaded UnsavedOnlyWhileRead OneRead OneDelivery OneSessionPerSlot'.split()
PROPS = 'NoWriteWithoutPermission DiskNeverOlder SuccessIsMonotone NoSolvedDraftSaved'.split()
ALL6 = '{"campaign", "daily", "archive", "weekly", "free", "hell"}'
Q = dict(MaxCrash=0, MaxReadFail=0, MaxWriteFail=0)                    # no storage fault
IDLE = dict(MaxOpen=0, MaxMenu=0, MaxMove=0)                           # no game
NODAY = dict(MaxDay=1, MaxMidnight=0)
LB = dict(GridMax=2, LeaderboardConfigured='TRUE', EagerIO='TRUE', **IDLE)
PLAIN, NAMED, NEW, STARTED = ('<- MCDisks' + n for n in ('Plain', 'Named', 'Newcomer', 'Started'))
IMP2, IMP1 = '<- MCImportsTwo', '<- MCImportsOne'

C = {}
CONSTRAINT, WITHOUT = {}, {}
def cfg(name, text, inv='', props=None, spec='MCSpec', constraint=None, without='', **const):
    WITHOUT[name] = without.split()
    if constraint:
        CONSTRAINT[name] = constraint
    C[name] = (text, inv.split(), PROPS if props is None else props.split(), spec, {**DEFAULT, **const})

# --- standard round -------------------------------------------------------------------------
cfg('MC', 'Standard safety and structural invariants (spec convergence): provider, queue, reading and\nreading again, daily sessions, menus and one new day, with one kill, one rejected read and\none rejected write.')
# --- inherited hunts: the defects of the previous run, now expected to hold --------------------
cfg('MC_hunt_baseline', 'Baseline guarantees with two modes. Expected to hold.', Modes='{"daily", "weekly"}', GridMax=2, EagerIO='TRUE', MaxMenu=0, MaxMove=3)
cfg('MC_hunt_render_gap', 'useGame <-> ProgressProvider: a session loaded from a render that is older than progressRef\n(BatchedRender and EagerReact = FALSE). React batches these updates in the shipped app, so a\nviolation needs that check before it counts.',
    'ImportIsolation CompletedDraftStaysRemoved SlotKeepsNewestGame', Modes='{"hell"}', GridMax=2, BatchedRender='FALSE', InitialDisks=PLAIN, EagerReact='FALSE', EagerIO='TRUE', MaxMenu=0, **NODAY, **Q)
cfg('MC_hunt_s1_won_board', 'Scenario 1 (MC-5): undo, redo and restart after a win; six saved modes, one session.', 'NoDraftForSolvedBoard FreeBoardCountedOnce SlotKeepsNewestGame', Modes=ALL6, GridMax=2, InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=1, MaxMenu=0, **Q)
cfg('MC_hunt_s1_free_twice', 'Scenario 1 (MC-6): several free boards, resumed, replayed and reset.', 'FreeBoardCountedOnce NoDraftForSolvedBoard CompletedDraftStaysRemoved', Modes='{"free"}', InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=3, MaxMove=4, **NODAY, **Q)
cfg('MC_hunt_s2_shared_slot', 'Scenario 2 (MC-1): menus above mounted games, five single-slot modes, two past archive days.', 'SlotKeepsNewestGame CompletedDraftStaysRemoved NoDraftForSolvedBoard', Modes='{"archive", "weekly", "hell", "free", "campaign"}', MaxDay=3, GridMax=2, InitialDisks=PLAIN, EagerIO='TRUE', MaxMove=3, MaxMidnight=2, **Q)
cfg('MC_hunt_s2_daily', 'Scenario 2 (MC-2, MC-3): daily games, summaries and replays across midnight.', 'SlotKeepsNewestGame CompletedDraftStaysRemoved StreakOnlyFromTheDay', Modes='{"daily", "archive"}', GridMax=2, InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=3, MaxMove=3, **Q)
cfg('MC_hunt_s2_revived', 'Scenario 2 (MC-1, last variant): a completed board gets its draft back.', 'CompletedDraftStaysRemoved SlotKeepsNewestGame', Modes='{"weekly", "campaign"}', GridMax=2, InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=3, MaxMove=4, MaxMenu=2, **NODAY, **Q)
cfg('MC_hunt_s3_import', 'Scenario 3 (MC-4): import while a session is mounted, then play on; six modes.\nExpected violation: ImportIsolation (CR-3).', 'ImportIsolation ConfirmedImportCanBeStored NoDraftForSolvedBoard', Modes=ALL6, GridMax=2, InitialDisks=PLAIN, ImportDocs=IMP2, EagerIO='TRUE', MaxOpen=1, MaxMenu=1, MaxImport=1, **Q)
cfg('Update_s3_import_rest', 'MC_hunt_s3_import past CR-3: the win of the old board recorded by the flush that loads the game again.', 'ImportIsolationPastKnown ConfirmedImportCanBeStored NoDraftForSolvedBoard', constraint='NoStaleWin', Modes=ALL6, GridMax=2, InitialDisks=PLAIN, ImportDocs=IMP2, EagerIO='TRUE', MaxOpen=1, MaxMenu=1, MaxImport=1, **Q)
cfg('MC_hunt_s3_import_queue', 'Scenarios 3 and 4: imports against a write in flight, a waiting one, a rejected one, a kill\nand a new day.', 'ImportIsolation ConfirmedImportCanBeStored HydrationKeepsCommits', GridMax=2, Names='{"", "ann"}', InitialDisks=PLAIN, ImportDocs=IMP2, MaxChange=4, MaxImport=2, MaxPref=2, **IDLE, MaxReadFail=0)
cfg('MC_hunt_s4_early_ui', 'Scenario 4 (MC-11): the player acts while the save is still loading.', 'HydrationKeepsCommits', GridMax=2, MaxChange=3, EarlyUI='TRUE', MaxPref=2, **IDLE, **NODAY, MaxWriteFail=0)
cfg('MC_hunt_s4_load', 'Scenario 4 (MC-10): import after an unreadable load, a rejected read, or none of these.', 'ConfirmedImportCanBeStored HydrationKeepsCommits ImportIsolation', GridMax=2, ImportDocs=IMP1, MaxChange=3, MaxImport=1, MaxPref=1, **IDLE, **NODAY)
cfg('MC_hunt_s4_queue', 'Scenario 4: rejected and slow writes, a kill, one session. Expected to hold.', 'HydrationKeepsCommits', GridMax=2, InitialDisks='<- MCDisksLoadable', MaxChange=4, MaxOpen=1, MaxMenu=0, MaxPref=1, MaxWriteFail=2, **NODAY)
cfg('MC_hunt_s4_remount', 'Scenario 4 (MC-7): the provider is mounted again while writes are pending.', 'HydrationKeepsCommits', GridMax=2, InitialDisks=PLAIN, MaxChange=4, MaxPref=3, MaxRemount=1, **IDLE, **NODAY, **Q)
cfg('MC_hunt_s4_remount_game', 'Scenario 4 (MC-7): the same with a game that saves while it unmounts.', 'HydrationKeepsCommits', Modes='{"weekly"}', GridMax=2, InitialDisks=PLAIN, MaxChange=4, MaxMenu=0, MaxRemount=1, MaxTick=1, **NODAY, **Q)
cfg('MC_hunt_s5_tickets', 'Scenario 5 (MC-12): the first change of a new day earns tickets.', 'DayTicketsExact StreakOnlyFromTheDay', Modes='{"daily", "campaign"}', GridMax=2, InitialDisks=NAMED, EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxBuy=1, MaxAway=1, **Q)
cfg('Update_s5_late_read', 'Scenarios 5 and 9: the player wins while the save cannot be read; it is read the next day.\nExpected violation: DayTicketsExact (CR-5).', 'DayTicketsExact', InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=1, MaxCrash=0, MaxWriteFail=0)
cfg('Update_s5_late_read_rest', 'Update_s5_late_read past CR-5.', 'DayTicketsPastKnown StreakOnlyFromTheDay', InitialDisks=PLAIN, EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=1, MaxCrash=0, MaxWriteFail=0)
cfg('MC_hunt_s5_clock_back', 'Scenario 5 (MC-13): the date goes back over midnight and forward again.', 'DayTicketsExact', Modes='{"daily", "archive"}', InitialDisks=PLAIN, EagerIO='TRUE', StaleMenus='TRUE', MaxMenu=0, MaxPref=2, MaxMidnight=2, MaxStepBack=1, **Q)
cfg('MC_hunt_s5_reminder', 'Scenario 5 (MC-14): reminders planned for the wrong day.', 'ReminderDayAgrees ScheduledMatchesPlan', DaysAhead=3, RemindersSupported='TRUE', InitialDisks='<- MCDisksReminder', EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=1, MaxHour=1, MaxAway=1, **Q)
cfg('MC_hunt_s5_streak', 'Scenario 5 (MC-15): an archive screen that still shows another date.', 'StreakOnlyFromTheDay', Modes='{"daily", "archive"}', MaxDay=3, InitialDisks=PLAIN, EagerIO='TRUE', StaleMenus='TRUE', MaxMenu=0, MaxMidnight=2, MaxStepBack=1, MaxAway=1, **Q)
cfg('MC_hunt_s7_reminders', 'Scenario 7 (MC-20): overlapping syncs, started by the launch, the settings or a resume.', 'ScheduledMatchesPlan ReminderDayAgrees', GridMax=2, Hours='{18, 20}', DaysAhead=3, RemindersSupported='TRUE', InitialDisks='<- MCDisksReminder', MaxReminder=3, MaxAway=1, **IDLE, **Q)
cfg('MC_hunt_s8_clock', 'Scenario 8 (MC-21, MC-22): recorded time against the time played; an empty slot.', 'RecordedTimeIsPlayTime', Modes='{"campaign", "daily", "weekly"}', GridMax=2, InitialDisks=PLAIN, EagerIO='TRUE', MaxAway=1, MaxTick=3, **NODAY, **Q)
# --- update configurations -------------------------------------------------------------------
UPD = 'RecoveryKeepsStoredGames BelievedCurrentIsCurrent NoNameNoRecord SlowSaveStaysTold OnlyImportReplacesUnreadable'
UPD_REST = 'CurrentPastKnown NoNamePastKnown OnlyImportReplacesUnreadable SlotKeepsNewestGame ImportIsolationPastKnown DayTicketsPastKnown NoDraftForSolvedBoard'
cfg('Update_full', 'Update properties over the complete MCNext: one of everything, small.', UPD + ' SlotKeepsNewestGame ImportIsolation DayTicketsExact NoDraftForSolvedBoard',
    Modes='{"daily", "weekly"}', Names='{"", "ann"}', LeaderboardConfigured='TRUE', RemindersSupported='TRUE', InitialDisks='<- MCDisksStarted', ImportDocs=IMP1, EagerIO='TRUE', MaxOpen=2, MaxImport=1, MaxName=1, MaxSlow=1, MaxCrash=0)
cfg('Update_full_rest', 'Update_full past the known causes, with a kill and more moves.', UPD_REST, constraint='PastKnownStored',
    Modes='{"daily", "weekly"}', Names='{"", "ann"}', LeaderboardConfigured='TRUE', RemindersSupported='TRUE', InitialDisks='<- MCDisksStarted', ImportDocs=IMP1, EagerIO='TRUE', MaxOpen=2, MaxImport=1, MaxName=1)
cfg('Update_focus', 'The focused spec: Update_full_rest with AffectedActions and InteractionActions only.', UPD_REST, spec='FocusSpec', constraint='PastKnownStored',
    Modes='{"daily", "weekly"}', Names='{"", "ann"}', LeaderboardConfigured='TRUE', RemindersSupported='TRUE', InitialDisks='<- MCDisksStarted', ImportDocs=IMP1, EagerIO='TRUE', MaxOpen=2, MaxImport=1, MaxName=1, MaxSlow=1, MaxCrash=0)
cfg('Update_discharge', 'Omitted context actions satisfy their rely, and nothing else is omitted.', '', props='DischargeContext FocusIsComplete',
    Modes='{"daily"}', RemindersSupported='TRUE', InitialDisks='<- MCDisksReminder', DaysAhead=2, MaxOther=1, MaxHang=1, MaxHour=1, MaxOpen=1, MaxPref=1, MaxCrash=0)
cfg('Update_s9_recover', 'Scenario 9: the first read fails, the player opens a board, the save is read at last.', 'RecoveryKeepsStoredGames', Modes=ALL6, GridMax=2, InitialDisks='<- MCDisksStarted', EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=1, **NODAY, MaxCrash=0, MaxWriteFail=0)
cfg('Update_s9_recover_played', 'Scenario 9: the same, past the boards that were only looked at.', 'NoPlayedBoardReplacesStoredGame', Modes=ALL6, GridMax=2, InitialDisks='<- MCDisksStarted', EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=1, **NODAY, MaxCrash=0, MaxWriteFail=0)
cfg('Update_s9_left_open', 'Scenario 9: nothing is saved before the save is read; the game that stayed open writes later.', 'RecoveryKeepsStoredGames', Modes='{"weekly", "hell"}', GridMax=2, InitialDisks='<- MCDisksStarted', EagerIO='TRUE', MaxOpen=1, MaxMenu=0, MaxMove=0, **NODAY, MaxCrash=0, MaxWriteFail=0)
cfg('Update_s6_names', 'Scenario 6 (MC-16): names changed back and forth, nothing fails.', 'BelievedCurrentIsCurrent NoNameNoRecord', props='DiskNeverOlder RevisionsGrow', Names='{"", "ann", "bob"}', InitialDisks=NAMED, MaxName=3, MaxBuy=1, **LB, **NODAY, **Q)
cfg('Update_s6_faults', 'Scenario 6 (MC-16, MC-17): two changes, one lost and one late request.', 'BelievedCurrentIsCurrent NoNameNoRecord', props='DiskNeverOlder RevisionsGrow', Names='{"", "ann", "bob"}', InitialDisks=NAMED, MaxName=1, MaxBuy=1, MaxNetFail=1, MaxTimeout=1, **LB, **NODAY, **Q)
cfg('Update_s6_first', 'Scenario 6 (MC-18): first submissions of a new player, one late or lost request.', 'BelievedCurrentIsCurrent NoNameNoRecord', props='DiskNeverOlder RevisionsGrow', Names='{"", "ann", "bob"}', InitialDisks=NEW, MaxName=1, MaxBuy=1, MaxNetFail=1, MaxTimeout=1, **LB, **NODAY, **Q)
cfg('Update_s6_restart', 'Scenario 6: a kill or a remount during a delivery, an import, a new day.', 'NoNameNoRecord', props='DiskNeverOlder RevisionsGrow', Names='{"", "ann"}', InitialDisks=NEW, ImportDocs=IMP2, MaxImport=1, MaxName=1, MaxCrash=1, MaxRemount=1, MaxReadFail=0, MaxWriteFail=0, **LB)
cfg('Update_s6_old_provider', 'Scenario 6 and 4: a removal is answered after the provider was mounted again.', 'HydrationKeepsCommits', Names='{"", "ann"}', InitialDisks='<- MCDisksRemoval', MaxChange=3, MaxPref=2, MaxRemount=1, **{**LB, 'EagerIO': 'FALSE'}, **NODAY, **Q)
cfg('Update_s6_old_provider_kept', 'The same, up to the loss of a change whose caller got true (StoredNewestOrTold is off: it\nfails earlier on the same path).', '', props='', without='StoredNewestOrTold', Names='{"", "ann"}', InitialDisks='<- MCDisksRemoval', MaxChange=3, MaxPref=2, MaxRemount=1, **{**LB, 'EagerIO': 'FALSE'}, **NODAY, **Q)
cfg('Update_s4_remount_fail', 'Scenario 4: a remount while a write is pending, and that write is rejected.', '', InitialDisks=PLAIN, MaxChange=3, MaxPref=2, MaxRemount=1, MaxCrash=0, MaxReadFail=0, MaxWriteFail=1, **IDLE, **NODAY)
cfg('Update_s4_slow', 'Scenario 4 (MC-8): slow writes and their 10 s timers.', 'SlowSaveStaysTold', InitialDisks=PLAIN, MaxChange=3, MaxPref=3, MaxSlow=3, MaxHang=1, **IDLE, **NODAY, **Q)
cfg('Update_s8_slot', 'Scenario 8 (MC-22): study time while the slot holds a started game of another week, day or level.', 'NoTimeTooShort NoTimeTooLong', Modes='{"weekly", "archive"}', InitialDisks='<- MCDisksStarted', EagerIO='TRUE', MaxMenu=0, MaxMove=1, MaxTick=2, **Q)
# follow-ups past the known causes
PAST = 'CurrentPastKnown NoNamePastKnown'
cfg('Update_s6_names_rest', 'Update_s6_names past MC-23.', PAST, props='DiskNeverOlder RevisionsGrow', constraint='Unmarked', Names='{"", "ann", "bob"}', InitialDisks=NAMED, MaxName=3, MaxBuy=1, **LB, **NODAY, **Q)
cfg('Update_s6_faults_rest', 'Update_s6_faults past MC-23 and MC-26.', PAST, props='DiskNeverOlder RevisionsGrow', constraint='Unmarked', Names='{"", "ann", "bob"}', InitialDisks=NAMED, MaxName=2, MaxNetFail=1, MaxTimeout=1, **LB, **NODAY, **Q)
cfg('Update_s6_first_rest', 'Update_s6_first past MC-23 and MC-26.', PAST, props='DiskNeverOlder RevisionsGrow', constraint='Unmarked', Names='{"", "ann", "bob"}', InitialDisks=NEW, MaxName=1, MaxBuy=1, MaxNetFail=1, MaxTimeout=1, **LB, **NODAY, **Q)
cfg('Update_s6_restart_rest', 'Update_s6_restart past MC-23, MC-26, MC-27 and MC-30.', PAST, props='DiskNeverOlder RevisionsGrow', constraint='PastKnownStored', Names='{"", "ann"}', InitialDisks=NEW, ImportDocs=IMP2, MaxImport=1, MaxName=1, MaxCrash=1, MaxRemount=1, MaxReadFail=0, MaxWriteFail=0, **LB)
cfg('Update_s6_old_delivery', 'A delivery that outlives its component (MC-30), without a removal.', 'CurrentPastKnown', props='', constraint='Unmarked', Names='{"ann", "bob"}', InitialDisks=NAMED, MaxName=1, MaxRemount=1, **LB, **NODAY, **Q)
cfg('Update_s6_post', 'MC-26 alone: the creation is refused for good, no removal.', 'BelievedCurrentIsCurrent', props='', Names='{"ann", "bob"}', InitialDisks=NEW, MaxName=1, MaxTimeout=1, **LB, **NODAY, **Q)
# liveness
LV = dict(props='SaveSettlesOrTold', spec='LiveSpec', GridMax=2, InitialDisks=PLAIN, MaxChange=2, MaxPref=2, **IDLE, **NODAY)
cfg('Update_s4_hang_live', 'Scenario 4 (MC-8), liveness: one setItem call never settles; the player is told after 10 s.', **LV, MaxCrash=0, MaxReadFail=0, MaxWriteFail=0, MaxHang=1)
cfg('Update_s4_readfail_live', 'Scenario 4 (MC-9), liveness: reads fail twice, then storage works.', **LV, MaxCrash=0, MaxReadFail=2, MaxWriteFail=0)
cfg('Update_s4_settles_live', 'Scenario 4, liveness control: two rejected writes, one kill.\nPremise check: INVARIANT NoCommitInv must be violated.', **LV, MaxCrash=1, MaxReadFail=0, MaxWriteFail=2)
LL = dict(props='RecordConverges', spec='LiveSpec', LeaderboardConfigured='TRUE', EagerIO='TRUE', **IDLE, **NODAY)
cfg('Update_s6_failure_live', 'Scenario 6 (MC-17), liveness: one submission fails, one times out, then the network works.', **LL, Names='{"ann", "bob"}', InitialDisks=NAMED, MaxName=1, MaxNetFail=1, MaxTimeout=1, **Q)
cfg('Update_s6_failure_rest_live', 'Update_s6_failure_live past MC-23 and MC-26.', **{**LL, 'props': 'ConvergesPastKnown'}, Names='{"ann", "bob"}', InitialDisks=NAMED, MaxName=2, MaxNetFail=2, MaxTimeout=1, **Q)
cfg('Update_s6_first_live', 'Scenario 6 (MC-18), liveness: first submissions, two changes, no failure.', **LL, Names='{"ann", "bob"}', InitialDisks=NEW, MaxName=1, MaxBuy=1, **Q)
cfg('Update_s6_serial_live', 'Scenario 6, liveness control: no change after launch, one kill.\nPremise check: INVARIANT NoSubmissionInv must be violated.', **LL, Names='{"ann", "bob"}', InitialDisks=NEW, MaxCrash=1, MaxReadFail=0, MaxWriteFail=0)
# witnesses: every one must be violated
def witness(name, inv, like, **more):
    base = C[like][4]
    C['Update_wit_' + name] = ('Reachability canary: %s must be VIOLATED (constants of %s.cfg).' % (inv, like), [inv], [], 'MCSpec', {**base, **more})
witness('recovered', 'WitnessRecovered', 'Update_s9_recover', MaxChange=3)
witness('retry', 'WitnessRetry', 'Update_s6_faults')
witness('removal', 'WitnessRemoval', 'Update_s6_names')
witness('conflict', 'WitnessConflict', 'Update_s6_faults')
witness('refused_post', 'WitnessRefusedPost', 'Update_s6_first')
witness('import_store', 'WitnessImportStore', 'MC_hunt_s4_load')
witness('reload', 'WitnessReload', 'MC_hunt_s3_import')
witness('leave_saves', 'WitnessLeaveSaves', 'MC_hunt_s8_clock')
witness('kept_draft', 'WitnessKeptDraft', 'Update_s8_slot')
witness('day_back', 'WitnessDayBack', 'MC_hunt_s5_clock_back')
witness('skipped_sync', 'WitnessSkippedSync', 'MC_hunt_s7_reminders')
witness('load_queued', 'WitnessLoadQueued', 'MC_hunt_s4_remount')

here = pathlib.Path(__file__).resolve().parent
for old in list(here.glob('MC_hunt_*.cfg')) + list(here.glob('Update_*.cfg')):
    old.unlink()
for name, (text, inv, props, spec, const) in C.items():
    live, wit = spec == 'LiveSpec', '_wit_' in name
    out = ['\\* ' + line for line in text.split('\n')] + [f'SPECIFICATION {spec}', '', 'CONSTANTS']
    for title, keys in GROUPS:
        out.append(f'    \\* {title}')
        for key in keys.split():
            value = str(const[key])
            out.append(f'    {key} {value}' if value.startswith('<-') else f'    {key} = {value}')
    assert set(const) == {k for _, ks in GROUPS for k in ks.split()}, set(const) ^ {k for _, ks in GROUPS for k in ks.split()}
    invs = inv if wit else inv + ([] if name == 'Update_discharge' else ['TypeOK'] if live else [i for i in SAFETY + STRUCT if i not in inv and i not in WITHOUT.get(name, [])])
    if name in CONSTRAINT:
        out += ['', f'CONSTRAINT {CONSTRAINT[name]}']
    if invs:
        out += ['', 'INVARIANTS'] + [f'    {i}' for i in invs]
    if props and not wit:
        out += ['', 'PROPERTIES'] + [f'    {p}' for p in props]
    (here / f'{name}.cfg').write_text('\n'.join(out + ['', 'CHECK_DEADLOCK FALSE', '']))
print(len(C), 'configurations')
