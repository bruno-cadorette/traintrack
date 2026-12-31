#!/usr/bin/env python3
"""Shows that a trace reaches the state a ledger row is about.

Every row names the invariant its defect breaks. Replaying the accepted trace
with that invariant switched on must make TLC report a violation: the model,
driven step by step by the real execution, is then in the bad state. Traces of
ordinary play are the control: they must not break any of the invariants.
"""
import pathlib, sys
from concurrent.futures import ThreadPoolExecutor

from validate import jars, replay

# Three rows break a liveness property; a finite trace shows the stuck state instead.
STUCK_WRITE = ('NoSilentStuckWrite', '~(inflight.hung /\\ waiting.on /\\ ui.err = "none" /\\ ReactIdle)')
UNSAVED_SESSION = ('NoUnsavedWins', '~(ReactIdle /\\ ~loading /\\ ~canPersist /\\ err = "unavailable" /\\ Earned(ref) > 0)')
NOT_SENT = ('QuietMeansSent', '(SubmitIdle /\\ lbKey /= NoKey) => OnServer(lbKey)')

ROWS = [
    ('D-1', 'Scenario 1', 'won_board_redo', ('NoDraftForSolvedBoard', None)),
    ('D-1', 'Scenario 1', 'free_resume_solved', ('NoDraftForSolvedBoard', None)),
    ('D-2', 'Scenario 1', 'free_counted_twice', ('FreeBoardCountedOnce', None)),
    ('D-4', 'Scenario 2', 'archive_old_screen', ('NoOlderMoveReplacesDraft', None)),
    ('D-5', 'Scenario 2', 'replay_drops_today', ('NoOpeningDropsNewerDraft', None)),
    ('D-6', 'Scenario 2', 'old_daily_completes', ('NoCompletionDropsOtherDraft', None)),
    ('D-7', 'Scenario 3', 'import_during_game', ('NoOldGridInImportedSave', None)),
    ('D-7', 'Scenario 3', 'import_then_solve', ('NoOldSolveInImportedSave', None)),
    ('D-12', 'Scenario 4', 'remount_loses_change', ('HydrationKeepsCommits', None)),
    ('D-12', 'Scenario 4', 'remount_loses_change', ('AcknowledgedIsKept', None)),
    ('D-13', 'Scenario 4', 'write_never_answers', STUCK_WRITE),
    ('D-14', 'Scenario 4', 'unreadable_save_import', ('ConfirmedImportCanBeStored', None)),
    ('D-15', 'Scenario 4', 'read_fails_once', UNSAVED_SESSION),
    ('D-16', 'Scenario 4', 'setting_while_loading', ('HydrationKeepsCommits', None)),
    ('D-21', 'Scenario 5', 'midnight_ticket_day', ('DayTicketsExact', None)),
    ('D-22', 'Scenario 5', 'clock_goes_back', ('DayTicketsExact', None)),
    ('D-23', 'Scenario 5', 'reminder_solved_after_midnight', ('NoReminderForSolvedDay', None)),
    ('D-23', 'Scenario 5', 'reminder_yesterday_after_midnight', ('NoReminderMissing', None)),
    ('D-24', 'Scenario 5', 'stale_archive', ('StreakOnlyFromTheDay', None)),
    ('D-26', 'Scenario 6', 'submissions_swap', ('BelievedCurrentIsCurrent', None)),
    ('D-26', 'Scenario 6', 'submission_applied_late', ('BelievedCurrentIsCurrent', None)),
    ('D-27', 'Scenario 6', 'submission_never_retried', NOT_SENT),
    ('D-28', 'Scenario 6', 'first_submission_race', NOT_SENT),
    ('D-29', 'Scenario 6', 'name_cleared', ('NoNameNoRecord', None)),
    ('D-33', 'Scenario 7', 'reminder_syncs_overlap', ('ScheduledMatchesPlan', None)),
    ('D-36', 'Scenario 8', 'clock_runs_while_away', ('NoTimeTooLong', None)),
    ('D-37', 'Scenario 8', 'clock_forgets_study_time', ('NoTimeTooShort', None)),
]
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
        jobs = [(trace, inv) for trace in CONTROLS for inv in dict.fromkeys(row[3] for row in ROWS)]
        controls = [(job[0], job[1][0], result) for job, result in zip(jobs, pool.map(one, jobs)) if result is not None]
    return list(zip(ROWS, reached)), controls, len(jobs)

if __name__ == '__main__':
    traces = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parent.parent / 'traces')
    rows, controls, total = check(traces)
    for (row, _, trace, (name, _)), event in rows:
        print(f"{'reached ' if isinstance(event, int) else 'MISSING '} {row:5} {trace}: {name} breaks at event {event}")
    print(f'controls: {total - len(controls)}/{total} hold', *controls, sep='\n  ')
    sys.exit(0 if not controls and all(isinstance(event, int) for _, event in rows) else 1)
