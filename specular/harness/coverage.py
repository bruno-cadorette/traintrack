#!/usr/bin/env python3
"""Recounts the coverage and writes trace-coverage.md.

Actions come from the Next relation of spec/base.tla. An action is covered when
a trace that TLC accepts in full contains one of its events; ledger rows are
checked by reach.py. The texts below only say how each action was driven.
"""
import collections, json, pathlib, re, sys
from concurrent.futures import ThreadPoolExecutor

import reach
from validate import events, jars, replay

HERE = pathlib.Path(__file__).resolve().parent
TRACES = HERE.parent / 'traces'

EXCLUDED = {
    'Midnight': 'Passing of time. What the code does about it is `Render`, `EffTicketDay`, `EffReminder` and `Resume`',
    'DateStepBack': 'The phone changes its time zone. The harness changes `TZ` of the process',
    'ReminderHourPasses': 'Passing of time: the phone rings',
    'GoAway': 'The phone puts the app in the background; what a game does about it is `LeaveSession`',
    'Tick': 'Passing of time',
    'HangWrite': 'The storage engine never answers. The harness holds a real lock on the database file (`traces/write_never_answers.ndjson`)',
    'ServerHandles': 'The PocketBase server, which the repository does not contain; the events come from the stub, which applies the rules of `docs/leaderboard-api.md`',
    'ServerHandlesLate': 'The same server, for a write whose sender gave up or was killed',
}

HOW = {
    'StartWrite': "`writeAfter`, reached through the app's own commits; in flight = the state of the very promise `writeAfter` awaits",
    'FinishWrite': "AsyncStorage's own JavaScript over a real SQLite file; `disk` read back from the file",
    'FailWrite': 'A second connection really locks the database: SQLite answers `database is locked`, `setItem` rejects',
    'HydrateRead': '`loadProgress` on a missing, good, partly invalid and unreadable save',
    'HydrateReadFail': 'The database file is really locked at launch: `getItem` rejects with SQLite\'s error',
    'HydrateApply': '`hydrateProgress`, also after a relaunch and after the player acted while the save was loading',
    'LateWrite': '`update` after `await read()`: the changes of a session whose first read failed',
    'RetryRead': "The provider's own retry timer, and its `AppState` listener",
    'SlowWrite': 'The 10 s timer of `write`, for the write under way and for the one that waits',
    'Render': 'A layout effect in `DailyReminderSync` compares the context value React rendered',
    'EffReminder': 'The effect of `DailyReminderSync`; a sync counts until its turn is over',
    'EffPlayerId': 'The first effect of `LeaderboardSync` on a save without an id',
    'EffTicketDay': 'The same effect on a new day, and on a day that comes back',
    'EffSubmit': 'The second effect of `LeaderboardSync`; `job` follows the variables of the effect: timer set, waiting for its turn, sending, retry due',
    'Crash': 'Real `SIGKILL` of the process; the event is emitted by the first mount of `ProgressProvider` in the new process. Killed before and after the write reached the file, with a request on its way, with a write that hangs',
    'Remount': 'The tree is unmounted and mounted again in the same JavaScript runtime while one write runs and one waits',
    'SetPreference': 'Sound switch of the settings dialog, also while the save is loading',
    'CommitOther': 'Achievements, tutorial, theme, vibration, 3D board, drag setting',
    'BuyCosmetic': 'A purchase in the shop, confirmed in the alert',
    'SetPlayerName': 'The name field of the settings dialog, also emptied',
    'SetReminder': 'Reminder switch and hour buttons',
    'Import': 'Settings > Import: pasted code, confirmation, `replaceProgress`; from the menu and inside a game, with and without a player id',
    'ImportBackup': '`replaceProgress` on a save that could not be read, before it is copied',
    'ImportStore': 'The same call after the copy, reported as `Import`',
    'OpenDaily': 'Home and archive buttons; to the game and to the summary; while the save is loading',
    'OpenArchive': 'A past day in the archive',
    'OpenWeekly': 'Home button',
    'OpenHell': 'Home button',
    'OpenFree': 'Free play start button',
    'ResumeFree': 'Free play resume button',
    'OpenCampaign': 'A station on the campaign map',
    'Back': 'Back buttons, the system back button (`hardwareBackPress`) and the result dialog (`popTo`)',
    'BackToMenu': 'Menu buttons of the result dialog, the summary and the tutorial (`popToTop`)',
    'BackToMap': 'Campaign button of the tutorial above a level (`popTo`)',
    'ReopenMenu': 'The archive opened from Home',
    'OpenMenu': 'Help > tutorial above a game',
    'ShowSummary': "The train's own animation reaches the exit",
    'ReplayDaily': 'Replay button of the summary',
    'NextBoard': 'Result dialog in campaign, free play and hell',
    'InitSession': "`useGame`'s initialization effect, in the screen's first render, after loading and after an import",
    'ReturnKeeps': 'The same effect when the player comes back and the board was not played elsewhere',
    'LeaveSession': '`setActive(false)`: a screen above the game, or the app in the background',
    'ReturnSession': '`setActive(true)`: back on the game, or back in the app',
    'LeaveClosed': 'A game closed while it was on top saves on blur or in its cleanup',
    'SolvedEffect': 'The second effect of `useGame`, on a stored daily draft that is already solved. The game loads such a save but never writes one, so the test supplies it',
    'StaleSolvedEffect': 'The same effect in the flush that loads a won game again after an import; it still sees the solved board (CR-3). Reported by the app as `SolvedEffect`, told apart by the unsolved grid of the session',
    'Move': 'Strokes of the finger on the board (`pressIn`, `touchMove`, `touchEnd`) and cells set by a hint',
    'Undo': 'Toolbox button, also on a won board',
    'Redo': 'Toolbox button, also on a won board',
    'Restart': 'Settings > reset level, and Replay in the result dialog',
    'MarkHintUsed': 'Hint button in the campaign',
    'Resume': 'React Native\'s real `AppState`; reported before the listeners of the app run',
    'SyncTurn': 'The turn of a sync in the queue of `syncDailyReminders`, carried out or skipped',
    'CancelDone': '`replaceReminders` through expo-notifications\' own JavaScript; reminders on, off and refused by the system',
    'ScheduleDone': 'The same function after its `Promise.all`',
    'TimerFires': "The effect's own timers: 2 s, 15 s retry, and the return to the app",
    'ClientSees': 'Real HTTP answers from the loopback server to GET, PATCH and POST: 200, 404 (nothing there, or an older revision), 400',
    'SendStarts': '`deliver`, after the delivery before it has ended',
    'ClientTimeout': "The app's own 10 s timer aborts the real request, before and after the server applied it",
    'NetworkFails': 'The server side really cuts the connection, and answers 503',
}

NOT_COVERED = {}

UNOBSERVABLE = [
    ('`nchg`, `res`, `epoch`, `lastImp`, `disk0`; `chg`, `ep`, `earn`, `freeIds` in documents', 'History of commits, imports and earned tickets, kept only for invariants'),
    ('`viol`, `spent`; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over`, `blind` in stack entries', 'Bookkeeping of the Scenario invariants'),
    ('`expect`, `lbClean`', 'Result of the latest plan; process without a failed request'),
    ('`effq`, `flushing`, `dirty`; `drawn` in stack entries', "React's internal schedule; the order of the events checks it"),
    ('`gen`, `usedFree`', 'Counters behind random ids; visible as player id and free board number, which are compared'),
    ('`waiting.who`, `waiting.cur`, `inflight.who`, `inflight.cur`, `inflight.hung`, `cov`, `late`, `lateW`, `old`', 'Which commit or provider an entry belongs to, what an unmounted provider or a waiting caller still holds, a promise that will never settle, whether the reminder hour is past: no such value exists in the code'),
]

def count(number):
    return f'{number} event' + ('' if number == 1 else 's')

def actions():
    text = (HERE.parent / 'spec/base.tla').read_text()
    body = re.search(r'^Next ==\n(.*?)\n\n', text, re.M | re.S).group(1)
    defined = set(re.findall(r'^(\w+)(?:\([^)]*\))? ==', text, re.M))
    return [name for name in dict.fromkeys(re.findall(r'\b[A-Z]\w+', body)) if name in defined and name not in ('Names', 'Hours', 'Days')]

def main():
    classpath = jars()
    files = sorted(TRACES.glob('*.ndjson'))
    with ThreadPoolExecutor(3) as pool:
        results = dict(zip(files, pool.map(lambda f: replay(f, classpath=classpath), files)))
    where = collections.defaultdict(collections.Counter)
    for file, (accepted, matched, reason, _) in results.items():
        print(f"{'accepted' if accepted else 'REJECTED'} {file.name}: {matched} events{'; ' + reason if reason else ''}")
        if accepted:
            waits = False
            grid_max = json.loads(open(file, encoding='utf8').readline())['config']['gridMax']
            for event in events(file):
                name = event['name']
                # An import after a backup goes on in the action ImportStore.
                if name == 'Import' and waits:
                    name = 'ImportStore'
                if name == 'SolvedEffect' and event['sess']['grid'] < grid_max:
                    name = 'StaleSolvedEffect'
                waits = name == 'ImportBackup' or (waits and name != 'ImportStore')
                where[name][file.stem] += 1

    names = actions()
    unknown = set(where) - set(names) | (set(HOW) | set(EXCLUDED)) ^ set(names)
    if unknown:
        sys.exit(f'actions and texts disagree: {sorted(unknown)}')
    counted = [name for name in names if name not in EXCLUDED]
    covered = [name for name in counted if where[name]]
    share = 100 * len(covered) / len(counted)
    first = f'Real coverage: {len(covered)}/{len(counted)} ({share:.1f}%)' + ('' if share >= 90 else ' - below the 90% target')
    print(first)

    out = [first, '']
    total_events = sum(sum(c.values()) for c in where.values())
    good = sum(1 for r in results.values() if r[0])
    out += [f'{good} of {len(files)} traces in `traces/` are accepted by the current `spec/Trace.tla` from the first event to the last, {total_events} events in all. '
            'Recount: `python3 harness/coverage.py` (writes this file). Every action writes at least one compared field.', '']
    rejected = [f.name for f, r in results.items() if not r[0]]
    if rejected:
        out += ['Rejected traces, which count for nothing: ' + ', '.join(rejected), '']

    out += ['## Actions', '', '| Action | Status | Driven and observed by | Reason if not covered |', '|---|---|---|---|']
    for name in names:
        if name in EXCLUDED:
            out.append(f'| {name} | excluded | | {EXCLUDED[name]} |')
        elif where[name]:
            best = [trace for trace, _ in where[name].most_common()]
            shown = ', '.join(f'`{trace}`' for trace in sorted(best[:2]))
            more = f' and {len(best) - 2} more' if len(best) > 2 else ''
            out.append(f'| {name} | covered | {HOW[name]} ({count(sum(where[name].values()))}: {shown}{more}) | |')
        else:
            out.append(f"| {name} | not covered | | {NOT_COVERED.get(name, 'No accepted trace has it')} |")

    out += ['', '## How close the readings are to the code', '',
            'The whole `App.tsx` runs: provider, navigation, all screens, effects. Replaced are only the phone and the server around it. What is compared and is not simply a ref or state of the app:', '',
            '| Field | Where it comes from |', '|---|---|',
            '| `loading` | The value handed to `useState(true)` and `setIsLoading`, noted at the call; React does not expose a state that is set but not rendered. At every `Render` the harness fails if it differs from the rendered `isLoading` |',
            '| `inflight` | State of the promise of `setItem`, read from the engine |',
            '| `job`, `sends`, `late` | The send effect keeps timer, `replaced` and `retrying` in closure variables; the emit points note them where they change. `late` counts writes the stub still holds after the client gave up |',
            '| `disk` | The SQLite file, read through a separate connection and the app\'s own `parseProgress` |',
            '| `scheduled` | The list kept by the stand-in for the phone\'s notification service. The app cannot read it; it holds the effect of the native calls that expo-notifications made |',
            '| `now`, time | The app\'s `getLocalDateKey()` on a clock the harness moves. `ts` is real time |',
            '| `record`, `answer` | The stand-in server |',
            '| `sess.grid` | Cells equal to the board\'s own route, counted on the live grid. The harness fails if the value for "solved" and the app\'s `isSolved` disagree |']

    mutations = HERE / 'mutation_check.txt'
    if mutations.exists():
        lines = mutations.read_text().strip().split('\n')
        out += ['', '`mutation_check.py` changes one captured value at a time in real traces and expects TLC to reject the result (about 20 minutes, not part of `run.sh`). '
                f'Last run: {lines[0]}. Not noticed are values the replay leaves out on purpose: `state.unsaved` when no read can use it any more, `sess.start` in modes that have no start time, `sync` of a reminder event (there is only one running sync), `from`/`today` of a daily opened from Home, `queued` of a failed read, `backup` of an import that needed none, and `state.retryTimer` right after the save was asked for again (the model also allows that without the timer). All are listed in `mutation_check.txt`.']

    out += ['', '## Unobservable Fields', '', '| Field | Why it has no code counterpart |', '|---|---|']
    out += [f'| {field} | {why} |' for field, why in UNOBSERVABLE]
    out += ['', '`err` after `FinishWrite` and `FailWrite` is observable but set a few microtasks after the event; the next `Render` compares it. `seen` of a menu is compared through `today` of the next `ReopenMenu`, `OpenDaily` or `OpenArchive`.']

    rows, controls, total = reach.check(TRACES)
    wrong = [row for row, event in rows if not reach.as_expected(row, event)]
    print(f'finding rows: {len(rows) - len(wrong)}/{len(rows)} as expected, controls {total - len(controls)}/{total}')
    for title, table, text in (
        ('Paths of the previous findings', reach.HOLDS, 'Each trace takes the path that broke the invariant in the previous version. Replayed with the invariant switched on, it must hold now.'),
        ('Paths of this version', reach.BREAKS, f'Each trace takes the path of a finding of this version: TLC reports the violation at the given event. Control: the same invariants hold in {len(reach.CONTROLS)} traces of ordinary play ({total - len(controls)} of {total} checks). This is not a bug confirmation.')):
        out += ['', f'## {title}', '', text + ' (`python3 harness/reach.py`)', '', '| Finding | Trace | Invariant | Result |', '|---|---|---|---|']
        for row, event in rows:
            if row in table:
                result = 'holds' if event is None else f'breaks at event {event}'
                out.append(f"| {row[0]} | `traces/{row[2]}.ndjson` | `{row[3][0]}` | {result}{'' if reach.as_expected(row, event) else ' (unexpected)'} |")
    if '--dry-run' not in sys.argv:
        (HERE / 'trace-coverage.md').write_text('\n'.join(out) + '\n')
    return bool(rejected) or bool(controls) or bool(wrong)

if __name__ == '__main__':
    sys.exit(main())
