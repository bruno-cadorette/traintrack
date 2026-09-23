import { CONTENT_VALIDATION } from '../../src/content/catalog';
import {
  CAMPAIGN_PUZZLE_IDS,
  CURRENTLY_GENERATED_CAMPAIGN_PUZZLE_IDS,
} from '../../src/content/campaign';
import { getPuzzleById } from '../../src/content/puzzles';

const ADDITIONAL_RANDOM_PUZZLE_IDS = [
  'walk-02',
  'walk-03',
  'walk-04',
  'walk-05',
  'walk-06',
  'walk-07',
  'walk-08',
  'walk-09',
  'walk-10',
  'walk-11',
] as const;

describe('embedded content', () => {
  it('contains referenced puzzles with one valid solution each', () => {
    expect(CONTENT_VALIDATION).toEqual({ valid: true, errors: [] });
  });

  it('contains at least twenty campaign levels', () => {
    expect(CAMPAIGN_PUZZLE_IDS.length).toBeGreaterThanOrEqual(20);
  });

  it('includes the random-walk level in the campaign', () => {
    const puzzle = getPuzzleById('walk-01');

    expect(CAMPAIGN_PUZZLE_IDS).toContain('walk-01');
    expect(puzzle).toBeDefined();
    expect(puzzle?.rowClues.every((clue) => clue > 0)).toBe(true);
    expect(puzzle?.columnClues.every((clue) => clue > 0)).toBe(true);
    const endpointKeys = [
      `${puzzle?.entry.position.row}:${puzzle?.entry.position.column}`,
      `${puzzle?.exit.position.row}:${puzzle?.exit.position.column}`,
    ];
    const forcedCellKeys = (puzzle?.forcedCells ?? []).map(
      ({ position }) => `${position.row}:${position.column}`,
    );
    expect(forcedCellKeys).toHaveLength(2);
    expect(forcedCellKeys).toEqual(expect.arrayContaining(endpointKeys));
  });

  it('includes ten more random-walk levels with non-empty clues and forced endpoints', () => {
    const puzzles = ADDITIONAL_RANDOM_PUZZLE_IDS.map(getPuzzleById);

    expect(CAMPAIGN_PUZZLE_IDS).toEqual(
      expect.arrayContaining(ADDITIONAL_RANDOM_PUZZLE_IDS),
    );
    expect(puzzles.every((puzzle) => puzzle !== undefined)).toBe(true);

    puzzles.forEach((puzzle) => {
      if (!puzzle) {
        return;
      }

      expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.forcedCells).toHaveLength(2);
    });
  });

  it('keeps the currently generated levels no larger than seven by seven', () => {
    const generatedPuzzles = CURRENTLY_GENERATED_CAMPAIGN_PUZZLE_IDS.map(getPuzzleById);

    expect(generatedPuzzles.every((puzzle) => puzzle !== undefined)).toBe(true);
    expect(
      generatedPuzzles.every(
        (puzzle) => puzzle && puzzle.rows <= 7 && puzzle.columns <= 7,
      ),
    ).toBe(true);
  });
});
