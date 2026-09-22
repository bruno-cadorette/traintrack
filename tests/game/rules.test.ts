import { PUZZLES, validatePuzzleCatalog } from '../../src/content/puzzles';
import {
  analyzeGrid,
  createInitialGrid,
  isRailPlacementInvalid,
} from '../../src/game/rules';
import { railCell } from '../../src/game/types';

describe('puzzle rules', () => {
  it('accepts a complete path without requiring empty annotations', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'east']);
    grid[2] = railCell(['west', 'east']);

    const result = analyzeGrid(puzzle, grid);

    expect(result.isSolved).toBe(true);
    expect(result.status).toBe('solved');
  });

  it('distinguishes an unfinished grid from a definite clue error', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    const unfinished = analyzeGrid(puzzle, createInitialGrid(puzzle));
    const tooManyRails = createInitialGrid(puzzle);
    tooManyRails[1] = railCell(['west', 'east']);
    tooManyRails[2] = railCell(['west', 'east']);
    tooManyRails[3] = railCell(['north', 'south']);

    expect(unfinished.status).toBe('incomplete');
    expect(analyzeGrid(puzzle, tooManyRails).status).toBe('invalid');
  });

  it('detects a rail that does not connect to an adjacent rail', () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    const compatibleGrid = createInitialGrid(puzzle);
    compatibleGrid[1] = railCell(['west', 'east']);
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['east', 'south']);

    expect(isRailPlacementInvalid(puzzle, compatibleGrid, 1)).toBe(false);
    expect(isRailPlacementInvalid(puzzle, grid, 1)).toBe(true);
  });

  it('validates the embedded catalog structure', () => {
    expect(validatePuzzleCatalog().valid).toBe(true);
  });
});
