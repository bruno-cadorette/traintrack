import { analyzeGrid } from '../../src/game/rules';
import { createGameState, gameReducer } from '../../src/game/reducer';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const puzzle = FULL_LINE_TEST_PUZZLE;

describe('game reducer', () => {
  it('supports painting, undo, redo and immutable forced cells', () => {
    const initial = createGameState(puzzle);
    const painted = gameReducer(initial, { type: 'paintCell', index: 1 }, puzzle);
    const unchanged = gameReducer(painted, { type: 'paintCell', index: 0 }, puzzle);
    const undone = gameReducer(painted, { type: 'undo' }, puzzle);
    const redone = gameReducer(undone, { type: 'redo' }, puzzle);

    expect(painted.grid[1]?.kind).toBe('uncertain');
    expect(unchanged.grid[0]?.kind).toBe('rail');
    expect(undone.grid[1]?.kind).toBe('unknown');
    expect(redone.grid[1]?.kind).toBe('uncertain');
  });

  it('turns a path into rails and a directed placeholder at its end', () => {
    let state = createGameState(puzzle);
    state = gameReducer(
      state,
      { type: 'drawPath', indices: [0, 1, 4] },
      puzzle,
    );

    expect(state.grid[1]).toEqual({
      kind: 'rail',
      connections: ['west', 'south'],
    });
    expect(state.grid[4]).toEqual({ kind: 'placeholder', incoming: 'north' });
    expect(state.past).toHaveLength(1);

    state = gameReducer(state, { type: 'drawPath', indices: [4, 5] }, puzzle);

    expect(state.grid[4]).toEqual({
      kind: 'rail',
      connections: ['north', 'east'],
    });
    expect(state.grid[5]).toEqual({ kind: 'placeholder', incoming: 'west' });
    expect(state.past).toHaveLength(2);

    const undone = gameReducer(state, { type: 'undo' }, puzzle);
    expect(undone.grid[4]).toEqual({ kind: 'placeholder', incoming: 'north' });
    expect(undone.grid[5]?.kind).toBe('unknown');
  });

  it('leaves laid track alone when it is retraced, unless the setting says to erase', () => {
    const drawn = gameReducer(
      createGameState(puzzle),
      { type: 'drawPath', indices: [0, 1, 4, 5] },
      puzzle,
    );
    const laid = drawn.grid;

    const retraced = gameReducer(drawn, { type: 'drawPath', indices: [5, 4] }, puzzle);
    expect(retraced.grid[4]).toEqual(laid[4]);
    expect(retraced.grid[5]).toEqual(laid[5]);

    let erased = gameReducer(
      drawn,
      { type: 'drawPath', indices: [5, 4], reverseErases: true },
      puzzle,
    );
    expect(erased.grid[5]).toEqual({ kind: 'unknown' });
    // The cell where the stroke stops keeps its other end.
    expect(erased.grid[4]).toEqual({ kind: 'placeholder', incoming: 'north' });
    expect(erased.grid[1]).toEqual(laid[1]);

    erased = gameReducer(
      erased,
      { type: 'drawPath', indices: [4, 1, 0], reverseErases: true },
      puzzle,
    );
    expect(erased.grid[4]).toEqual({ kind: 'unknown' });
    expect(erased.grid[1]).toEqual({ kind: 'unknown' });
    // Imposed rails never move.
    expect(erased.grid[0]).toEqual(laid[0]);

    const undone = gameReducer(erased, { type: 'undo' }, puzzle);
    expect(undone.grid[1]).toEqual(laid[1]);
    expect(undone.grid[4]).toEqual({ kind: 'placeholder', incoming: 'north' });
  });

  it('still draws when the setting is on but the stroke does not follow laid track', () => {
    const state = gameReducer(
      createGameState(puzzle),
      { type: 'drawPath', indices: [0, 1, 4], reverseErases: true },
      puzzle,
    );
    expect(state.grid[1]).toEqual({ kind: 'rail', connections: ['west', 'south'] });
    expect(state.grid[4]).toEqual({ kind: 'placeholder', incoming: 'north' });
  });

  it('completes a placeholder with a curve when a path enters from another side', () => {
    let state = createGameState(puzzle);
    state = gameReducer(
      state,
      {
        type: 'setCell',
        index: 4,
        cell: { kind: 'placeholder', incoming: 'west' },
      },
      puzzle,
    );
    state = gameReducer(
      state,
      { type: 'drawPath', indices: [1, 4] },
      puzzle,
    );

    expect(state.grid[4]).toEqual({
      kind: 'rail',
      connections: ['west', 'north'],
    });
  });

  it('keeps blank and uncertain drag origins open when they connect to a fixed rail', () => {
    const puzzleWithVerticalRail = {
      ...puzzle,
      forcedCells: [
        {
          position: { row: 1, column: 0 },
          connections: ['north', 'south'] as const,
        },
      ],
    };

    for (const startingCell of [
      { kind: 'unknown' },
      { kind: 'uncertain' },
    ] as const) {
      let state = createGameState(puzzleWithVerticalRail);
      state = gameReducer(
        state,
        { type: 'setCell', index: 6, cell: startingCell },
        puzzleWithVerticalRail,
      );
      state = gameReducer(
        state,
        { type: 'drawPath', indices: [6, 3] },
        puzzleWithVerticalRail,
      );

      expect(state.grid[6]).toEqual({ kind: 'placeholder', incoming: 'north' });
      expect(state.grid[3]).toEqual({
        kind: 'rail',
        connections: ['north', 'south'],
      });
    }
  });

  it('keeps a restart compatible with the puzzle rules', () => {
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);
    state = gameReducer(state, { type: 'restart' }, puzzle);

    expect(analyzeGrid(puzzle, state.grid).railCount).toBe(1);
  });

  it('marks a tapped cell undecided with the rail tool, and takes the mark back on a second tap', () => {
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);

    expect(state.selectedTool).toBe('rail');
    expect(state.grid[1]?.kind).toBe('uncertain');
    expect(analyzeGrid(puzzle, state.grid).railCount).toBe(1);

    state = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);
    expect(state.grid[1]?.kind).toBe('unknown');
  });

  it('turns a crossed-out cell undecided, but leaves laid track to strokes and the eraser', () => {
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'selectTool', tool: 'empty' }, puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 4 }, puzzle);
    state = gameReducer(state, { type: 'selectTool', tool: 'rail' }, puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 4 }, puzzle);
    expect(state.grid[4]?.kind).toBe('uncertain');

    state = gameReducer(state, { type: 'drawPath', indices: [0, 1, 2] }, puzzle);
    const laid = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);
    expect(laid).toBe(state);
    expect(gameReducer(state, { type: 'paintCell', index: 0 }, puzzle)).toBe(state);
  });

  it('marks empty the untouched cells of a line whose clue is met', () => {
    const initial = createGameState(puzzle);
    // Column 1 holds the imposed rail, which already meets its clue of 1.
    const filled = gameReducer(initial, { type: 'fillLine', axis: 'column', index: 0 }, puzzle);

    expect(filled.grid[3]?.kind).toBe('empty');
    expect(filled.grid[6]?.kind).toBe('empty');
    expect(filled.past).toHaveLength(1);
    expect(gameReducer(filled, { type: 'undo' }, puzzle).grid[3]?.kind).toBe('unknown');
  });

  it('counts undecided marks when filling a line, and leaves them in place', () => {
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'setCell', index: 1, cell: { kind: 'uncertain' } }, puzzle);
    state = gameReducer(state, { type: 'fillLine', axis: 'column', index: 1 }, puzzle);

    expect(state.grid[1]?.kind).toBe('uncertain');
    expect(state.grid[4]?.kind).toBe('empty');
    expect(state.grid[7]?.kind).toBe('empty');
  });

  it('leaves a line alone while its clue is not met', () => {
    const initial = createGameState(puzzle);

    expect(gameReducer(initial, { type: 'fillLine', axis: 'row', index: 0 }, puzzle)).toBe(initial);
    expect(gameReducer(initial, { type: 'fillLine', axis: 'column', index: 1 }, puzzle)).toBe(initial);
  });
});
