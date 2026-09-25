import seedrandom from 'seedrandom';

import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { generateRandomPuzzle } from '../../src/content/generator';
import { isInside, move, validatePuzzleDefinition } from '../../src/game/rules';

describe('random puzzle generator', () => {
  it('creates a valid puzzle whose clues admit a solution', () => {
    const puzzle = generateRandomPuzzle({
      id: 'generated-test',
      rows: 3,
      columns: 4,
      seed: 1234,
    });

    expect(validatePuzzleDefinition(puzzle)).toEqual({ valid: true, errors: [] });
    expect(puzzle.rowClues.reduce((sum, clue) => sum + clue, 0)).toBe(
      puzzle.columnClues.reduce((sum, clue) => sum + clue, 0),
    );
    expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
    expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
    expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
  });

  it('is reproducible when given the same seed', () => {
    const options = {
      id: 'generated-test',
      rows: 5,
      columns: 5,
      seed: '2026-09-24',
    };

    expect(generateRandomPuzzle(options)).toEqual(generateRandomPuzzle(options));
    expect(generateRandomPuzzle({ ...options, seed: '2026-09-25' })).not.toEqual(
      generateRandomPuzzle(options),
    );
  });

  it('uses seedrandom’s stable sequence for an ISO date seed', () => {
    const firstRandom = seedrandom('2026-09-24');
    const secondRandom = seedrandom('2026-09-24');

    expect([firstRandom(), firstRandom(), firstRandom()]).toEqual([
      0.16693203630046183,
      0.6189852309278054,
      0.5002467762225018,
    ]);

    expect([secondRandom(), secondRandom(), secondRandom()]).toEqual([
      0.16693203630046183,
      0.6189852309278054,
      0.5002467762225018,
    ]);
  });

  it('is reproducible with numeric campaign seeds', () => {
    const options = {
      id: 'campaign-seed-test',
      rows: 5,
      columns: 5,
      seed: 0x54520000,
    };

    expect(generateRandomPuzzle(options)).toEqual(generateRandomPuzzle(options));
  });

  it('supports one-row and one-column grids', () => {
    for (const [rows, columns] of [[1, 4], [4, 1]] as const) {
      const puzzle = generateRandomPuzzle({
        id: `${rows}x${columns}`,
        rows,
        columns,
        seed: 1234,
      });

      expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
      expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
      expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
    }
  });

  it('prefills the endpoint rails and opens both toward the outside', () => {
    const puzzle = generateRandomPuzzle({
      id: 'walk-01',
      rows: 5,
      columns: 5,
      seed: 20260922,
    });
    const forcedCells = puzzle.forcedCells ?? [];
    const entryCell = forcedCells.find(
      (cell) =>
        cell.position.row === puzzle.entry.position.row &&
        cell.position.column === puzzle.entry.position.column,
    );
    const exitCell = forcedCells.find(
      (cell) =>
        cell.position.row === puzzle.exit.position.row &&
        cell.position.column === puzzle.exit.position.column,
    );

    expect(forcedCells).toHaveLength(2);
    expect(entryCell?.connections).toContain(puzzle.entry.side);
    expect(exitCell?.connections).toContain(puzzle.exit.side);
    expect(isInside(puzzle, move(puzzle.entry.position, puzzle.entry.side))).toBe(false);
    expect(isInside(puzzle, move(puzzle.exit.position, puzzle.exit.side))).toBe(false);
    expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
  });

  it('rejects grids too small to have distinct endpoints', () => {
    expect(() =>
      generateRandomPuzzle({
        id: 'too-small',
        rows: 1,
        columns: 1,
        seed: 1,
      }),
    ).toThrow(RangeError);
  });

  it('rejects an invalid numeric seed', () => {
    for (const seed of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        generateRandomPuzzle({
          id: 'invalid-seed',
          rows: 3,
          columns: 3,
          seed,
        }),
      ).toThrow(RangeError);
    }
  });
});
