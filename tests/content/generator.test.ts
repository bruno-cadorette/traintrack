import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { generateRandomPuzzle } from '../../src/content/generator';
import { validatePuzzleDefinition } from '../../src/game/rules';

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('random puzzle generator', () => {
  it('creates a valid puzzle whose clues admit a solution', () => {
    const puzzle = generateRandomPuzzle({
      id: 'generated-test',
      rows: 3,
      columns: 4,
      random: seededRandom(1234),
    });

    expect(validatePuzzleDefinition(puzzle)).toEqual({ valid: true, errors: [] });
    expect(puzzle.rowClues.reduce((sum, clue) => sum + clue, 0)).toBe(
      puzzle.columnClues.reduce((sum, clue) => sum + clue, 0),
    );
    expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
    expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
    expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
  });

  it('is reproducible when the same random source is injected', () => {
    const options = {
      id: 'generated-test',
      rows: 5,
      columns: 5,
    };

    expect(
      generateRandomPuzzle({ ...options, random: seededRandom(42) }),
    ).toEqual(generateRandomPuzzle({ ...options, random: seededRandom(42) }));
  });

  it('supports one-row and one-column grids', () => {
    for (const [rows, columns] of [[1, 4], [4, 1]] as const) {
      const puzzle = generateRandomPuzzle({
        id: `${rows}x${columns}`,
        rows,
        columns,
        random: () => 0.5,
      });

      expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
      expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
      expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
    }
  });

  it('prefills both endpoint rails as forced cells', () => {
    const puzzle = generateRandomPuzzle({
      id: 'walk-01',
      rows: 5,
      columns: 5,
      random: seededRandom(20260922),
    });
    const forcedCells = puzzle.forcedCells ?? [];

    expect(forcedCells).toHaveLength(2);
    expect(forcedCells.map((cell) => `${cell.position.row}:${cell.position.column}`)).toEqual(
      expect.arrayContaining([
        `${puzzle.entry.position.row}:${puzzle.entry.position.column}`,
        `${puzzle.exit.position.row}:${puzzle.exit.position.column}`,
      ]),
    );
  });

  it('can prefill evenly spaced intermediate checkpoints', () => {
    const puzzle = generateRandomPuzzle({
      id: 'generated-checkpoints',
      rows: 5,
      columns: 5,
      forcedCheckpointCount: 3,
      random: seededRandom(20260922),
    });

    expect(puzzle.forcedCells).toHaveLength(5);
    expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
  });

  it('rejects a negative forced checkpoint count', () => {
    expect(() =>
      generateRandomPuzzle({
        id: 'negative-checkpoints',
        rows: 3,
        columns: 3,
        forcedCheckpointCount: -1,
      }),
    ).toThrow(RangeError);
  });

  it('rejects grids too small to have distinct endpoints', () => {
    expect(() =>
      generateRandomPuzzle({
        id: 'too-small',
        rows: 1,
        columns: 1,
      }),
    ).toThrow(RangeError);
  });
});
