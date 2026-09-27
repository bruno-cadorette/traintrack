import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { createGameState, drawPathGrid, gameReducer } from '../../src/game/reducer';
import {
  analyzeGrid,
  createInitialGrid,
  isFixedCell,
  isRailPlacementInvalid,
  normalizeGrid,
  validatePuzzleDefinition,
} from '../../src/game/rules';
import { traceRoute } from '../../src/game/trainPath';
import { Grid, PuzzleDefinition, railCell } from '../../src/game/types';
import { parseProgress, createEmptyProgress } from '../../src/storage/progressStorage';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const straightLine = (grid: Grid) => {
  grid[1] = railCell(['west', 'east']);
  grid[2] = railCell(['west', 'east']);
  return grid;
};

/**
 * Enters west on the middle row, runs east over the bridge, loops round the
 * top right and comes back down over the bridge to leave west on the bottom row.
 */
const BRIDGE_PUZZLE: PuzzleDefinition = {
  id: 'bridge',
  rows: 3,
  columns: 3,
  rowClues: [2, 3, 2],
  columnClues: [2, 3, 2],
  entry: { position: { row: 1, column: 0 }, side: 'west' },
  exit: { position: { row: 2, column: 0 }, side: 'west' },
  forcedCells: [
    { position: { row: 1, column: 0 }, connections: ['west', 'east'] },
    { position: { row: 2, column: 0 }, connections: ['east', 'west'] },
  ],
  bridges: [{ row: 1, column: 1 }],
};

function solvedBridgeGrid(): Grid {
  const grid = createInitialGrid(BRIDGE_PUZZLE);
  grid[3] = railCell(['west', 'east']);
  grid[5] = railCell(['west', 'north']);
  grid[2] = railCell(['south', 'west']);
  grid[1] = railCell(['east', 'south']);
  grid[7] = railCell(['north', 'west']);
  grid[6] = railCell(['east', 'west']);
  return grid;
}

describe('obstacles', () => {
  const puzzle: PuzzleDefinition = {
    ...FULL_LINE_TEST_PUZZLE,
    obstacles: [{ row: 1, column: 1 }],
  };

  it('stand as fixed empty cells the player cannot change', () => {
    const state = createGameState(puzzle);

    expect(state.grid[4]).toEqual({ kind: 'empty' });
    expect(isFixedCell(puzzle, 4)).toBe(true);
    expect(gameReducer(state, { type: 'paintCell', index: 4 }, puzzle)).toBe(state);
    expect(normalizeGrid(puzzle, createInitialGrid(FULL_LINE_TEST_PUZZLE))[4]).toEqual({
      kind: 'empty',
    });
  });

  it('flag a rail that runs into them', () => {
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'south']);

    expect(isRailPlacementInvalid(puzzle, grid, 1)).toBe(true);
    expect(analyzeGrid(puzzle, grid).violations.map((item) => item.message)).toContain(
      'Un rail fonce dans un obstacle.',
    );
  });
});

describe('stations', () => {
  it('are passed by the solving route', () => {
    const puzzle: PuzzleDefinition = {
      ...FULL_LINE_TEST_PUZZLE,
      stations: [{ row: 0, column: 1 }],
    };

    expect(analyzeGrid(puzzle, straightLine(createInitialGrid(puzzle))).isSolved).toBe(true);
    expect(countPuzzleSolutions(puzzle)).toBe(1);
  });

  it('keep a route that skips one from winning', () => {
    const puzzle: PuzzleDefinition = {
      ...FULL_LINE_TEST_PUZZLE,
      stations: [{ row: 1, column: 1 }],
    };
    const analysis = analyzeGrid(puzzle, straightLine(createInitialGrid(puzzle)));

    expect(analysis.isSolved).toBe(false);
    expect(analysis.status).toBe('invalid');
    expect(analysis.violations.map((item) => item.code)).toContain('missed-station');
    expect(countPuzzleSolutions(puzzle)).toBe(0);
  });

  it('cannot be marked empty', () => {
    const puzzle: PuzzleDefinition = {
      ...FULL_LINE_TEST_PUZZLE,
      stations: [{ row: 1, column: 1 }],
    };
    const grid = createInitialGrid(puzzle);
    grid[4] = { kind: 'empty' };

    expect(analyzeGrid(puzzle, grid).status).toBe('invalid');
  });
});

describe('ice', () => {
  const puzzle: PuzzleDefinition = {
    id: 'ice',
    rows: 2,
    columns: 2,
    rowClues: [2, 1],
    columnClues: [1, 2],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 1, column: 1 }, side: 'south' },
  };

  it('forbids a turn on the icy cell', () => {
    const icy = { ...puzzle, ice: [{ row: 0, column: 1 }] };
    const grid = createInitialGrid(icy);
    grid[0] = railCell(['west', 'east']);
    grid[1] = railCell(['west', 'south']);
    grid[3] = railCell(['north', 'south']);

    expect(analyzeGrid(puzzle, grid).isSolved).toBe(true);
    expect(isRailPlacementInvalid(icy, grid, 1)).toBe(true);
    expect(analyzeGrid(icy, grid).violations.map((item) => item.code)).toContain('ice-turn');
    expect(countPuzzleSolutions(puzzle)).toBe(1);
    expect(countPuzzleSolutions(icy)).toBe(0);
  });

  it('lets a straight track across', () => {
    const icy = { ...FULL_LINE_TEST_PUZZLE, ice: [{ row: 0, column: 1 }] };

    expect(analyzeGrid(icy, straightLine(createInitialGrid(icy))).isSolved).toBe(true);
    expect(countPuzzleSolutions(icy)).toBe(1);
  });
});

describe('bridges', () => {
  it('are valid only away from the edge of the board', () => {
    expect(validatePuzzleDefinition(BRIDGE_PUZZLE).errors).toEqual([]);
    expect(
      validatePuzzleDefinition({ ...BRIDGE_PUZZLE, bridges: [{ row: 0, column: 1 }] }).valid,
    ).toBe(false);
  });

  it('let the route cross itself, once each way', () => {
    const grid = solvedBridgeGrid();

    expect(grid[4]).toEqual({ kind: 'crossing' });
    expect(analyzeGrid(BRIDGE_PUZZLE, grid).isSolved).toBe(true);
    expect(traceRoute(BRIDGE_PUZZLE, grid)?.map((step) => step.index)).toEqual([
      3, 4, 5, 2, 1, 4, 7, 6,
    ]);
  });

  it('must be reached from all four sides', () => {
    const grid = solvedBridgeGrid();
    grid[7] = { kind: 'empty' };

    expect(analyzeGrid(BRIDGE_PUZZLE, grid).status).toBe('invalid');
  });

  it('can be drawn over in a single stroke but not turned on', () => {
    const grid = createInitialGrid(BRIDGE_PUZZLE);
    const drawn = drawPathGrid(BRIDGE_PUZZLE, grid, [3, 4, 5, 2, 1, 4, 7, 6]);

    expect(analyzeGrid(BRIDGE_PUZZLE, drawn).isSolved).toBe(true);
    expect(drawPathGrid(BRIDGE_PUZZLE, grid, [3, 4, 1])).toBe(grid);
  });

  it('survive a save and reload', () => {
    const document = {
      ...createEmptyProgress(),
      campaignDrafts: { bridge: { puzzleId: 'bridge', grid: solvedBridgeGrid() } },
    };
    const parsed = parseProgress(JSON.parse(JSON.stringify(document)));

    expect(parsed.document.campaignDrafts.bridge?.grid[4]).toEqual({ kind: 'crossing' });
  });
});
