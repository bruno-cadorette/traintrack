#!/usr/bin/env python3
"""Replays traces with the invariant of a finding switched on.

HOLDS: the scenario takes the path that broke the invariant in the previous version;
the real execution, step by step in the model, must not break it any more.
BREAKS: the scenario takes the path of a finding of this version; TLC must report the
violation at some event.  Traces of ordinary play are the control for the latter.
"""
import pathlib, sys
from concurrent.futures import ThreadPoolExecutor

from validate import jars, replay

# Properties of Update.tla, written out because a replay module extends Trace.tla only.
CURRENT = ('BelievedCurrentIsCurrent', '(SubmitIdle /\\ lbKey /= NoKey) => OnServer(lbKey)')
NO_NAME = ('NoNameNoRecord', '(SubmitIdle /\\ canPersist /\\ ref.pid /= 0 /\\ ref.name = "" /\\ ref.pid \\in DOMAIN server) => server[ref.pid].name = RemovedName')
RECOVERY = ('NoLookedBoardReplacesStoredGame', '"recoverLooked" \\notin viol')
SLOW = ('SlowSaveStaysTold', '(inflight.on /\\ inflight.cur /\\ inflight.slow) => err /= "none"')

HOLDS = [
    ('MC-1', 'Scenario 2', 'archive_old_screen', ('SlotKeepsNewestGame', None)),
    ('MC-2', 'Scenario 2', 'replay_drops_today', ('SlotKeepsNewestGame', None)),
    ('MC-3', 'Scenario 2', 'old_daily_completes', ('SlotKeepsNewestGame', None)),
    ('MC-4', 'Scenario 3', 'import_during_game', ('ImportIsolation', None)),
    ('MC-4', 'Scenario 3', 'import_then_solve', ('ImportIsolation', None)),
    ('MC-5', 'Scenario 1', 'won_board_redo', ('NoDraftForSolvedBoard', None)),
    ('MC-5', 'Scenario 1', 'free_resume_solved', ('NoDraftForSolvedBoard', None)),
    ('MC-6', 'Scenario 1', 'free_counted_twice', ('FreeBoardCountedOnce', None)),
    ('MC-7', 'Scenario 4', 'remount_loses_change', ('HydrationKeepsCommits', None)),
    ('MC-7', 'Scenario 4', 'remount_loses_change', ('AcknowledgedIsKept', None)),
    ('MC-7', 'Scenario 4', 'remount_during_game', ('AcknowledgedIsKept', None)),
    ('MC-8', 'Scenario 4', 'write_never_answers', SLOW),
    ('MC-9', 'Scenario 4', 'read_fails_once', ('StoredNewestOrTold', None)),
    ('MC-9', 'Scenario 4', 'read_fails_then_resume', ('HydrationKeepsCommits', None)),
    ('MC-10', 'Scenario 4', 'unreadable_save_import', ('ConfirmedImportCanBeStored', None)),
    ('MC-11', 'Scenario 4', 'setting_while_loading', ('HydrationKeepsCommits', None)),
    ('MC-12', 'Scenario 5', 'midnight_ticket_day', ('DayTicketsExact', None)),
    ('MC-13', 'Scenario 5', 'clock_goes_back', ('DayTicketsExact', None)),
    ('MC-14', 'Scenario 5', 'reminder_solved_after_midnight', ('ReminderDayAgrees', None)),
    ('MC-14', 'Scenario 5', 'reminder_yesterday_after_midnight', ('ReminderDayAgrees', None)),
    ('MC-15', 'Scenario 5', 'stale_archive', ('StreakOnlyFromTheDay', None)),
    ('MC-16', 'Scenario 6', 'submissions_swap', CURRENT),
    ('MC-16', 'Scenario 6', 'submission_applied_late', CURRENT),
    ('MC-16', 'Scenario 6', 'submission_conflict', CURRENT),
    ('MC-17', 'Scenario 6', 'submission_never_retried', CURRENT),
    ('MC-18', 'Scenario 6', 'first_submission_race', CURRENT),
    ('MC-19', 'Scenario 6', 'name_cleared', NO_NAME),
    ('MC-20', 'Scenario 7', 'reminder_syncs_overlap', ('ScheduledMatchesPlan', None)),
    ('MC-21', 'Scenario 8', 'clock_runs_while_away', ('RecordedTimeIsPlayTime', None)),
    ('MC-22', 'Scenario 8', 'clock_forgets_study_time', ('RecordedTimeIsPlayTime', None)),
]
BREAKS = [
    ('MC-23', 'Scenario 6', 'name_back_and_forth', CURRENT),
    ('MC-23', 'Scenario 6', 'name_cleared_again', NO_NAME),
    ('MC-24', 'Scenario 9', 'read_fails_board_opened', RECOVERY),
    ('MC-24', 'Scenario 9', 'read_fails_game_left_open', RECOVERY),
    ('MC-25', 'Scenario 8', 'study_time_slot_taken', ('NoTimeTooShort', None)),
    ('MC-26', 'Scenario 6', 'first_submission_late', CURRENT),
    ('MC-27', 'Scenario 4', 'removal_after_remount', ('AcknowledgedIsKept', None)),
    ('MC-28', 'Scenario 4', 'remount_write_fails', ('StoredNewestOrTold', None)),
    ('MC-29', 'Scenario 4', 'slow_writes', SLOW),
    ('MC-30', 'Scenario 6', 'old_delivery_after_remount', CURRENT),
    ('CR-3', 'Scenario 3', 'import_from_won_level', ('ImportIsolation', None)),
    ('CR-3', 'Scenario 3', 'import_from_won_weekly', ('ImportIsolation', None)),
    ('CR-5', 'Scenario 5', 'read_fails_over_midnight', ('DayTicketsExact', None)),
]
ROWS = HOLDS + BREAKS
CONTROLS = ['first_launch', 'hell_and_weekly', 'write_fails', 'killed_after_write', 'import_while_saving']

def check(traces):
    """-> [(row, event at which the invariant breaks or None)], [control failures]"""
    classpath = jars()
    def one(job):
        trace, invariant = job
        ok, matched, reason, _ = replay(traces / f'{trace}.ndjson', classpath=classpath, invariant=invariant)
        if ok:
            return None
        return matched if reason == f'Invariant {invariant[0]} is violated.' or invariant[0] in reason else f'unexpected: {reason}'
    with ThreadPoolExecutor(3) as pool:
        reached = list(pool.map(one, [(row[2], row[3]) for row in ROWS]))
        jobs = [(trace, inv) for trace in CONTROLS for inv in dict.fromkeys(row[3] for row in BREAKS)]
        controls = [(job[0], job[1][0], result) for job, result in zip(jobs, pool.map(one, jobs)) if result is not None]
    return list(zip(ROWS, reached)), controls, len(jobs)

def as_expected(row, event):
    return isinstance(event, int) if row in BREAKS else event is None

if __name__ == '__main__':
    traces = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parent.parent / 'traces')
    rows, controls, total = check(traces)
    for row, event in rows:
        name, _, trace, (invariant, _) = row
        print(f"{'ok      ' if as_expected(row, event) else 'NOT SO  '} {name:5} {trace}: {invariant} "
              + ('holds' if event is None else f'breaks at event {event}'))
    print(f'controls: {total - len(controls)}/{total} hold', *controls, sep='\n  ')
    sys.exit(0 if not controls and all(as_expected(row, event) for row, event in rows) else 1)
