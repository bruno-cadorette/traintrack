import { validatePuzzleCatalog } from '../../src/content/puzzles';
import {
  analyzeGrid,
  createInitialGrid,
  isRailPlacementInvalid,
  normalizeGrid,
  validatePuzzleDefinition,
} from '../../src/game/rules';
import { railCell } from '../../src/game/types';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const puzzle = FULL_LINE_TEST_PUZZLE;

describe('puzzle rules', () => {
  it('accepts a complete path without requiring empty annotations', () => {
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'east']);
    grid[2] = railCell(['west', 'east']);

    const result = analyzeGrid(puzzle, grid);

    expect(result.isSolved).toBe(true);
    expect(result.status).toBe('solved');
  });

  it('distinguishes an unfinished grid from a definite clue error', () => {
    const unfinished = analyzeGrid(puzzle, createInitialGrid(puzzle));
    const tooManyRails = createInitialGrid(puzzle);
    tooManyRails[1] = railCell(['west', 'east']);
    tooManyRails[2] = railCell(['west', 'east']);
    tooManyRails[3] = railCell(['north', 'south']);

    expect(unfinished.status).toBe('incomplete');
    expect(analyzeGrid(puzzle, tooManyRails).status).toBe('invalid');
  });

  it('detects a rail that does not connect to an adjacent rail', () => {
    const compatibleGrid = createInitialGrid(puzzle);
    compatibleGrid[1] = railCell(['west', 'east']);
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['east', 'south']);

    expect(isRailPlacementInvalid(puzzle, compatibleGrid, 1)).toBe(false);
    expect(isRailPlacementInvalid(puzzle, grid, 1)).toBe(true);
  });

  it('counts a directed placeholder as a provisional rail without completing the path', () => {
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'placeholder', incoming: 'west' };
    const analysis = analyzeGrid(puzzle, grid);

    expect(analysis.railCount).toBe(2);
    expect(analysis.rowCounts[0]?.actual).toBe(2);
    expect(analysis.pendingConnections).toBe(true);
    expect(analysis.status).toBe('incomplete');
  });

  it('restores a placeholder with its incoming side from a saved grid', () => {
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'placeholder', incoming: 'west' };

    expect(normalizeGrid(puzzle, grid)[1]).toEqual({
      kind: 'placeholder',
      incoming: 'west',
    });
  });

  it('validates the embedded catalog structure', () => {
    expect(validatePuzzleCatalog().valid).toBe(true);
  });

  it('rejects an endpoint that points into the grid', () => {
    const validation = validatePuzzleDefinition({
      ...puzzle,
      entry: { ...puzzle.entry, side: 'east' },
    });

    expect(validation.valid).toBe(false);
    expect(validation.errors).toContain(
      'Une entrée ou une sortie doit ouvrir vers l’extérieur.',
    );
  });

  it('counts an undecided cell toward its clues, but not as laid track', () => {
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'uncertain' };
    grid[2] = { kind: 'uncertain' };
    const analysis = analyzeGrid(puzzle, grid);

    expect(analysis.railCount).toBe(1);
    expect(analysis.rowCounts[0]).toEqual({ actual: 3, target: 3, status: 'match' });
    expect(analysis.columnCounts[1]?.status).toBe('match');
    expect(analysis.isSolved).toBe(false);
  });

  it('flags a line whose undecided cells go past its clue', () => {
    const grid = createInitialGrid(puzzle);
    grid[3] = { kind: 'uncertain' };
    const analysis = analyzeGrid(puzzle, grid);

    expect(analysis.rowCounts[1]?.status).toBe('over');
    expect(analysis.columnCounts[0]?.status).toBe('over');
  });
});
