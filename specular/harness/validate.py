#!/usr/bin/env python3
"""Replays traces against spec/Trace.tla with TLC.

A trace counts as accepted only if TLC reports no error AND visited exactly one
state per event plus the initial one, so an early stop can never pass.

    validate.py [-v] [--config Trace.cfg] trace.ndjson ...
"""
import argparse, json, os, pathlib, re, shutil, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

SPEC = pathlib.Path(__file__).resolve().parent.parent / 'spec'

def jars():
    root = os.environ.get('SPECULAR_ROOT')
    roots = [pathlib.Path(root)] if root else sorted(pathlib.Path.home().glob('.specular/runtime/*'))
    for r in roots:
        found = [r / 'lib/tla2tools.jar', r / 'lib/CommunityModules-deps.jar']
        if all(f.exists() for f in found):
            return ':'.join(map(str, found))
    sys.exit('tla2tools.jar not found: set SPECULAR_ROOT')

def events(trace):
    lines = [json.loads(line) for line in open(trace, encoding='utf8') if line.strip()]
    return [line['event'] for line in lines if line['tag'] == 'trace']

def replay(trace, config='Trace.cfg', classpath=None, invariant=None):
    """-> (accepted, number of events matched, reason, TLC output)

    `invariant`: (name, definition or None) checked on top of Trace.cfg, with
    commits numbered (MaxChange) for the invariants that follow single changes.
    """
    trace = pathlib.Path(trace).resolve()
    names = [event['name'] for event in events(trace)]
    with tempfile.TemporaryDirectory(prefix='specular-tlc-') as tmp:
        # TLC writes next to the spec: work on a copy.
        for name in ('base.tla', 'Trace.tla'):
            shutil.copy(SPEC / name, tmp)
        config = pathlib.Path(config)
        shutil.copy(config if config.is_absolute() else SPEC / config, pathlib.Path(tmp) / 'Trace.cfg')
        module = 'Trace'
        if invariant:
            name, definition = invariant
            module = 'Reach'
            pathlib.Path(tmp, 'Reach.tla').write_text(
                '---- MODULE Reach ----\nEXTENDS Trace\n'
                + (f'{name} == {definition}\n' if definition else '') + '====\n')
            cfg = pathlib.Path(tmp, 'Trace.cfg').read_text().replace('MaxChange = 0', 'MaxChange = 30')
            pathlib.Path(tmp, 'Reach.cfg').write_text(cfg + f'\nINVARIANT {name}\n')
        run = subprocess.run(
            ['java', '-XX:+UseSerialGC', '-Xmx2g', '-cp', classpath or jars(), 'tlc2.TLC',
             '-workers', '1', '-noGenerateSpecTE', '-config', f'{module}.cfg', f'{module}.tla'],
            cwd=tmp, env={**os.environ, 'JSON': str(trace)}, capture_output=True, text=True, timeout=600)
    out = run.stdout + run.stderr
    states = re.findall(r'^([\d,]+) states generated, ([\d,]+) distinct', out, re.M)
    distinct = int(states[-1][1].replace(',', '')) if states else 0
    matched = max([int(l) for l in re.findall(r'^/\\ l = (\d+)$', out, re.M)] or [distinct]) - 1
    if 'Model checking completed. No error has been found.' in out:
        if distinct == len(names) + 1:
            return True, len(names), '', out
        return False, matched, f'no error, but {distinct} states for {len(names)} events', out
    broken = re.search(r'^Error: (Invariant \w+ is violated|Temporal property \w+ was violated|.*)', out, re.M)
    reason = broken.group(1) if broken else 'TLC failed'
    if 'TraceMatched' in reason:
        reason = f'event {matched + 1} ({names[matched]}) does not match'
    return False, matched, reason, out

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('-v', action='store_true', help='print the last state TLC reached')
    parser.add_argument('--config', default='Trace.cfg')
    parser.add_argument('traces', nargs='+')
    args = parser.parse_args()
    classpath = jars()
    with ThreadPoolExecutor(3) as pool:
        results = list(pool.map(lambda t: replay(t, args.config, classpath), args.traces))
    for trace, (ok, matched, reason, out) in zip(args.traces, results):
        print(f"{'accepted' if ok else 'REJECTED'} {pathlib.Path(trace).name}: {matched} events{'; ' + reason if reason else ''}")
        if not ok and args.v:
            tail = out[out.rfind('\nState ', 0, out.find('Stuttering') if 'Stuttering' in out else len(out)):]
            print(tail[:12000] if '\nState ' in out else out[-4000:])
    sys.exit(0 if all(r[0] for r in results) else 1)
