#!/usr/bin/env python3
"""Shows that Trace.tla compares what the traces carry.

For every field of every event kind, one captured value of a real trace is
changed; TLC must then reject the trace. Fields it does not notice are listed.
"""
import copy, json, pathlib, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

from validate import jars, replay

def leaves(value, path=()):
    if isinstance(value, dict):
        for key, item in value.items():
            yield from leaves(item, path + (key,))
    elif isinstance(value, list) and value:
        for index, item in enumerate(value):
            yield from leaves(item, path + (index,))
    else:
        yield path, value

def changed(value):
    if isinstance(value, bool):
        return not value
    if isinstance(value, (int, float)):
        return value + 1
    if isinstance(value, str):
        return {'home': 'archive'}.get(value, value + 'x')
    return [[1, 9]]  # an empty list of reminders

DOCUMENTS = ('doc', 'waitingDoc', 'written', 'imported')

def comparisons(event, path):
    """What a value stands for: a position in a list does not make another field, and one
    operator (DocMatches) compares all documents, so it is enough to change each document
    of each event once, and each field of a document once."""
    steps = ['*' if isinstance(step, int) else step for step in path]
    for index, step in enumerate(steps):
        if step in DOCUMENTS:
            slot = steps[index + 1:]
            if slot[0] == 'draft':
                slot[1] = '*'
            return {(event, '.'.join(steps[:index + 1])), ('any document', '.'.join(slot))}
    return {(event, '.'.join(steps))}

def main(traces):
    jobs, seen = [], set()
    for trace in sorted(traces.glob('*.ndjson')):
        lines = [json.loads(line) for line in trace.read_text().splitlines()]
        for number, line in enumerate(lines):
            if line['tag'] != 'trace':
                continue
            for path, value in leaves(line['event']):
                new = comparisons(line['event']['name'], path) - seen
                if path == ('name',) or not new:
                    continue
                seen |= new
                kind = (line['event']['name'], '.'.join(map(str, path)))
                jobs.append((kind, trace.stem, lines, number, path, value))
    classpath = jars()
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(3) as pool:
        def run(item):
            index, (kind, name, lines, number, path, value) = item
            copied = copy.deepcopy(lines)
            target = copied[number]['event']
            for step in path[:-1]:
                target = target[step]
            target[path[-1]] = changed(value)
            file = pathlib.Path(tmp, f'{index}.ndjson')
            # What follows the changed line cannot make TLC accept it.
            file.write_text('\n'.join(json.dumps(line) for line in copied[:number + 1]) + '\n')
            accepted = replay(file, classpath=classpath)[0]
            file.unlink()
            return (*kind, f'{name}:{number + 1}') if accepted else None
        missed = [result for result in pool.map(run, enumerate(jobs)) if result]
    report = [f'{len(jobs) - len(missed)}/{len(jobs)} changed values rejected']
    report += [f"  not noticed: {' '.join(item)}" for item in missed]
    print('\n'.join(report))
    (pathlib.Path(__file__).parent / 'mutation_check.txt').write_text('\n'.join(report) + '\n')

if __name__ == '__main__':
    main(pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).parent.parent / 'traces'))
