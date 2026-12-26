#!/usr/bin/env python3
"""Recounts the coverage and writes trace-coverage.md.

Actions come from the Next relation of spec/base.tla. An action is covered when
a trace that TLC accepts in full contains one of its events; ledger rows are
checked by reach.py. The texts below only say how each action was driven.
"""
import collections, pathlib, re, sys
from concurrent.futures import ThreadPoolExecutor

import reach
from validate import events, jars, replay

HERE = pathlib.Path(__file__).resolve().parent
TRACES = HERE.parent / 'traces'

EXCLUDED = {
    'Midnight': 'Passing of time. What the code does about it is `Render`, `EffTicketDay`, `EffReminder`, `ReopenMenu` and `Resume`',
    'DateStepBack': 'The phone changes its time zone. The harness changes `TZ` of the process',
    'ReminderHourPasses': 'Passing of time: the phone rings',
    'GoAway': 'The phone puts the app in the background; the app\'s two `AppState` listeners ignore that status',
    'Tick': 'Passing of time',
    'HangWrite': 'The storage engine never answers. The harness holds a real lock on the database file (`traces/write_never_answers.ndjson`)',
    'ServerHandles': 'The PocketBase server, which the repository does not contain. `instrumentation-spec.md` had it in its action table; the events come from the stub',
}

HOW = {
    'StartWrite': "`writeAfter`, reached through the app's own commits; in flight = the state of the very promise `writeAfter` awaits",
    'FinishWrite': "AsyncStorage's own JavaScript over a real SQLite file; `disk` read back from the file",
    'FailWrite': 'A second connection really locks the database: SQLite answers `database is locked`, `setItem` rejects',
    'HydrateRead': '`loadProgress` on a missing, good, partly invalid and unreadable save',
    'HydrateReadFail': 'The database file is really locked at launch: `getItem` rejects with SQLite\'s error',
    'HydrateApply': '`hydrateProgress`, also after a relaunch and after the player acted while the save was loading',
    'Render': 'A layout effect in `DailyReminderSync` compares the context value React rendered',
    'EffReminder': 'The effect of `DailyReminderSync`; running syncs = pending promises of `syncDailyReminders`',
    'EffPlayerId': 'The first effect of `LeaderboardSync` on a save without an id',
    'EffTicketDay': 'The same effect on a new day, and on a day that comes back',
    'EffSubmit': 'The second effect of `LeaderboardSync`; timer = whether its own `setTimeout` handle is still queued',
    'Crash': 'Real `SIGKILL` of the process; the event is emitted by the first mount of `ProgressProvider` in the new process. Killed before and after the write reached the file, with a request on its way, with a write that hangs',
    'Remount': 'The tree is unmounted and mounted again in the same JavaScript runtime while one write runs and one waits',
    'SetPreference': 'Sound switch of the settings dialog, also while the save is loading',
    'CommitOther': 'Achievements, tutorial, theme, vibration, 3D board, drag setting',
    'BuyCosmetic': 'A purchase in the shop, confirmed in the alert',
    'SetPlayerName': 'The name field of the settings dialog, also emptied',
    'SetReminder': 'Reminder switch and hour buttons',
    'Import': 'Settings > Import: pasted code, confirmation, `replaceProgress`; from the menu and inside a game, with and without a player id',
    'OpenDaily': 'Home and archive buttons; to the game and to the summary; while the save is loading',
    'OpenArchive': 'A past day in the archive',
    'OpenWeekly': 'Home button',
    'OpenHell': 'Home button',
    'OpenFree': 'Free play start button',
    'ResumeFree': 'Free play resume button',
    'OpenCampaign': 'A station on the campaign map',
    'Back': 'Back buttons and the system back button (`hardwareBackPress`)',
    'ReopenMenu': 'The archive opened from Home',
    'OpenMenu': 'Result dialog, summary and help > tutorial',
    'ShowSummary': "The train's own animation reaches the exit",
    'ReplayDaily': 'Replay button of the summary',
    'NextBoard': 'Result dialog in campaign, free play and hell',
    'InitSession': "`useGame`'s initialization effect, in the screen's first render and in the flush after loading",
    'SolvedEffect': 'The second effect of `useGame`, on a stored daily draft that is already solved. The game loads such a save but never writes one, so the test supplies it',
    'Move': 'Strokes of the finger on the board (`pressIn`, `touchMove`, `touchEnd`) and cells set by a hint',
    'Undo': 'Toolbox button, also on a won board',
    'Redo': 'Toolbox button, also on a won board',
    'Restart': 'Settings > reset level, and Replay in the result dialog',
    'MarkHintUsed': 'Hint button in the campaign',
    'Resume': 'The listener of `DailyReminderSync` on React Native\'s real `AppState`',
    'CancelDone': '`syncDailyReminders` through expo-notifications\' own JavaScript; reminders on, off and refused by the system',
    'ScheduleDone': 'The same function after its `Promise.all`',
    'TimerFires': "The effect's own 2 s timer",
    'ClientSees': 'Real HTTP answers from the loopback server: 200, 404 (then the POST), 400',
    'ClientTimeout': "The app's own 10 s timer aborts the real request, before and after the server applied it",
    'NetworkFails': 'The server side really cuts the connection, and answers 503',
}

NOT_COVERED = {}

UNOBSERVABLE = [
    ('`nchg`, `res`, `epoch`, `lastImp`, `disk0`; `chg`, `ep`, `earn`, `freeIds` in documents', 'History of commits, imports and earned tickets, kept only for invariants'),
    ('`viol`, `spent`; `opened`, `ep`, `hep`, `rec`, `own`, `stale`, `over` in stack entries', 'Bookkeeping of the Scenario invariants'),
    ('`expect`, `lbClean`', 'Result of the latest plan; process without failure or overlap'),
    ('`effq`, `flushing`, `dirty`', "React's internal schedule; the order of the events checks it"),
    ('`gen`, `usedFree`', 'Counters behind random ids; visible as player id and free board number, which are compared'),
    ('`waiting.who`, `waiting.cur`, `inflight.who`, `inflight.cur`, `inflight.hung`, `late`', 'Which commit or provider an entry belongs to, a promise that will never settle, whether the reminder hour is past: no such value exists in the code'),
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
            for event in events(file):
                where[event['name']][file.stem] += 1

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
            'Recount: `python3 harness/coverage.py` (writes this file). Every action writes at least one compared field, so none is "event only".', '']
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

    out += ['', '### Changes to the list of `instrumentation-spec.md`, section 2.9', '',
            '`Crash`, `Remount` and `Resume` were listed there as actions without a code counterpart. They have one and are counted: the mount of the provider and of both sync components, their unmount cleanups, and the `AppState` listener (`DailyReminderSync.tsx:25-32`). '
            '`ServerHandles` was in the action table; it is the external server and is left out. Without these changes the count would be '
            f'{len([n for n in covered if n not in ("Crash", "Remount", "Resume")])}/{len(counted) - 3}, or one more on each side with `ServerHandles`.']

    out += ['', '## How close the readings are to the code', '',
            'The whole `App.tsx` runs: provider, navigation, all screens, effects. Replaced are only the phone and the server around it. What is compared and is not simply a ref or state of the app:', '',
            '| Field | Where it comes from |', '|---|---|',
            '| `loading` | The value handed to `useState(true)` and `setIsLoading`, noted at the call; React does not expose a state that is set but not rendered. At every `Render` the harness fails if it differs from the rendered `isLoading` |',
            '| `inflight`, `syncs`, `reqs` | State of the promises the code itself created, read from the engine; `reqs` adds the requests the server still holds after the client gave up |',
            '| `disk` | The SQLite file, read through a separate connection and the app\'s own `parseProgress` |',
            '| `scheduled` | The list kept by the stand-in for the phone\'s notification service. The app cannot read it; it holds the effect of the native calls that expo-notifications made |',
            '| `now`, time | The app\'s `getLocalDateKey()` on a clock the harness moves. `ts` is real time |',
            '| `record`, `answer` | The stand-in server |',
            '| `sess.grid` | Cells equal to the board\'s own route, counted on the live grid. The harness fails if the value for "solved" and the app\'s `isSolved` disagree |']

    mutations = HERE / 'mutation_check.txt'
    if mutations.exists():
        lines = mutations.read_text().strip().split('\n')
        out += ['', f'`mutation_check.py` changes one captured value at a time in real traces and expects TLC to reject the result (about 8 minutes, not part of `run.sh`). Last run: {lines[0]}.'
                + (' Not noticed, because the spec does not use them for a daily opened from Home: ' + ', '.join('`' + ' '.join(line.split()[2:4]) + '`' for line in lines[1:]) + '.' if lines[1:] else '')]

    out += ['', '## Unobservable Fields', '', '| Field | Why it has no code counterpart |', '|---|---|']
    out += [f'| {field} | {why} |' for field, why in UNOBSERVABLE]
    out += ['', '`err` after `FinishWrite` and `FailWrite` is observable but set a few microtasks after the event; the next `Render` compares it. `seen` of a menu is compared through `today` of the next `ReopenMenu`, `OpenDaily` or `OpenArchive`.']

    rows, controls, total = reach.check(TRACES)
    print(f'ledger rows: {sum(isinstance(e, int) for _, e in rows)}/{len(rows)} checks reached, controls {total - len(controls)}/{total}')
    out += ['', '## Bug-Relevant Paths', '',
            'Every row was checked by replaying the trace with the named invariant switched on (`python3 harness/reach.py`): TLC then reports the violation at the given event. This shows that the real execution takes the path the row describes. It is not a bug confirmation. '
            f'Control: the same invariants hold in {len(reach.CONTROLS)} traces of ordinary play ({total - len(controls)} of {total} checks).', '',
            '| Scenario or ledger row | Trace that reaches the trigger path | Reason if none |', '|---|---|---|']
    ids = {}
    for (row, scenario, trace, (name, _)), event in rows:
        text = f'`traces/{trace}.ndjson`, `{name}` breaks at event {event}' if isinstance(event, int) else None
        ids.setdefault((row, scenario), []).append(text)
    by_scenario = collections.defaultdict(list)
    for (row, scenario), texts in ids.items():
        by_scenario[scenario].append(row)
        reached = [text for text in texts if text]
        out.append(f"| {row} | {'; '.join(reached)} | {'' if len(reached) == len(texts) else 'The invariant did not break: the trigger path was not reached'} |")
    for scenario, members in by_scenario.items():
        out.append(f"| {scenario} | see {', '.join(members)} | |")
    out += ['', '`NoSilentStuckWrite`, `NoUnsavedWins` and `QuietMeansSent` are defined in `reach.py`: D-13, D-15, D-27 and D-28 break liveness properties, which a finite trace cannot, so the stuck state itself is checked.', '',
            'Paths of the brief without a ledger row:', '',
            '| Finding | Trace |', '|---|---|',
            '| MC-5 import while a write, a waiting write and a submission are under way | `traces/import_while_saving.ndjson`: nothing mixes. An import between a render and its effects was not produced; React runs both in one go here |',
            '| MC-6 failing writes, several changes merged into one write | `traces/write_fails.ndjson` |',
            '| MC-14 restart with a request on its way | `traces/killed_with_request.ndjson` |',
            '| MC-18 ordinary play in all modes | `traces/first_launch.ndjson`, `traces/campaign_two_levels.ndjson`, `traces/hell_and_weekly.ndjson`, `traces/shop_and_settings.ndjson` |']
    if '--dry-run' not in sys.argv:
        (HERE / 'trace-coverage.md').write_text('\n'.join(out) + '\n')
    return bool(rejected) or bool(controls) or any(not isinstance(e, int) for _, e in rows)

if __name__ == '__main__':
    sys.exit(main())
