import { PUZZLES } from '../../src/content/puzzles';
import { analyzeGrid } from '../../src/game/rules';
import { createGameState, gameReducer } from '../../src/game/reducer';

describe('game reducer', () => {
  it('supports painting, undo, redo and immutable forced cells', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    const initial = createGameState(puzzle);
    const painted = gameReducer(initial, { type: 'paintCell', index: 1 }, puzzle);
    const unchanged = gameReducer(painted, { type: 'paintCell', index: 0 }, puzzle);
    const undone = gameReducer(painted, { type: 'undo' }, puzzle);
    const redone = gameReducer(undone, { type: 'redo' }, puzzle);

    expect(painted.grid[1]?.kind).toBe('rail');
    expect(unchanged.grid[0]?.kind).toBe('rail');
    expect(undone.grid[1]?.kind).toBe('unknown');
    expect(redone.grid[1]?.kind).toBe('rail');
  });

  it('turns a path into rails and a directed placeholder at its end', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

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

  it('completes a placeholder with a curve when a path enters from another side', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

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

  it('keeps a restart compatible with the puzzle rules', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);
    state = gameReducer(state, { type: 'restart' }, puzzle);

    expect(analyzeGrid(puzzle, state.grid).railCount).toBe(1);
  });

  it('supports an uncertain annotation without counting it as a rail', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'selectTool', tool: 'uncertain' }, puzzle);
    state = gameReducer(state, { type: 'paintCell', index: 1 }, puzzle);

    expect(state.grid[1]?.kind).toBe('uncertain');
    expect(analyzeGrid(puzzle, state.grid).railCount).toBe(1);
  });

  it('cycles through all six rail shapes and selects the rail tool', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

    let state = createGameState(puzzle);
    state = gameReducer(state, { type: 'selectTool', tool: 'empty' }, puzzle);

    const expectedShapes = [
      'vertical',
      'north-east',
      'east-south',
      'south-west',
      'west-north',
      'horizontal',
    ];

    for (const shape of expectedShapes) {
      state = gameReducer(state, { type: 'cycleRailShape' }, puzzle);
      expect(state.railShape).toBe(shape);
      expect(state.selectedTool).toBe('rail');
    }
  });
});
