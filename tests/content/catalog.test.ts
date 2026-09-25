import { CONTENT_VALIDATION } from '../../src/content/catalog';
import {
  CAMPAIGN_PUZZLE_IDS,
  getNextCampaignPuzzleId,
} from '../../src/content/campaign';
import {
  DAILY_PUZZLE_VALIDATION_DATES,
  getDailyPuzzle,
} from '../../src/content/daily';
import { getPuzzleById } from '../../src/content/puzzles';
import { countPuzzleSolutions } from '../../src/content/solutionValidator';

describe('embedded content', () => {
  it('validates all referenced puzzle definitions', () => {
    expect(CONTENT_VALIDATION).toEqual({ valid: true, errors: [] });
  });

  it('contains fifty generated campaign levels that progress up to nine by nine', () => {
    const puzzles = CAMPAIGN_PUZZLE_IDS.map((id) => getPuzzleById(id));
    const definedPuzzles = puzzles.filter(
      (puzzle): puzzle is NonNullable<typeof puzzle> => puzzle !== undefined,
    );

    expect(CAMPAIGN_PUZZLE_IDS).toHaveLength(50);
    expect(new Set(CAMPAIGN_PUZZLE_IDS).size).toBe(50);
    expect(CAMPAIGN_PUZZLE_IDS[0]).toBe('campaign-01');
    expect(CAMPAIGN_PUZZLE_IDS[49]).toBe('campaign-50');
    expect(definedPuzzles).toHaveLength(50);
    expect(definedPuzzles[0]).toMatchObject({ rows: 3, columns: 3 });
    expect(definedPuzzles[49]).toMatchObject({ rows: 9, columns: 9 });
    expect(
      definedPuzzles.every((puzzle) => puzzle.rows <= 9 && puzzle.columns <= 9),
    ).toBe(true);
    const largestDimensions = definedPuzzles.map((puzzle) =>
      Math.max(puzzle.rows, puzzle.columns),
    );
    expect(largestDimensions).toEqual(
      [...largestDimensions].sort((first, second) => first - second),
    );
    definedPuzzles.forEach((puzzle) => {
      expect(puzzle.forcedCells).toHaveLength(2);
      const forcedCellKeys = (puzzle.forcedCells ?? []).map(
        ({ position }) => `${position.row}:${position.column}`,
      );
      expect(forcedCellKeys).toEqual(
        expect.arrayContaining([
          `${puzzle.entry.position.row}:${puzzle.entry.position.column}`,
          `${puzzle.exit.position.row}:${puzzle.exit.position.column}`,
        ]),
      );
    });
    expect(getNextCampaignPuzzleId(CAMPAIGN_PUZZLE_IDS[0] ?? '')).toBe(
      CAMPAIGN_PUZZLE_IDS[1],
    );
    expect(
      getNextCampaignPuzzleId(CAMPAIGN_PUZZLE_IDS[CAMPAIGN_PUZZLE_IDS.length - 1] ?? ''),
    ).toBeUndefined();
  });

  it('gives every generated campaign puzzle positive row and column clues', () => {
    const puzzles = CAMPAIGN_PUZZLE_IDS.map((id) => getPuzzleById(id));

    expect(puzzles.every((puzzle) => puzzle !== undefined)).toBe(true);
    puzzles.forEach((puzzle) => {
      if (!puzzle) {
        return;
      }

      expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
    });
  });

  it('generates the same unique daily puzzle from the same date on every device', () => {
    for (const date of DAILY_PUZZLE_VALIDATION_DATES) {
      const puzzle = getDailyPuzzle(date);

      expect(puzzle).toEqual(getDailyPuzzle(date));
      expect(getPuzzleById(puzzle.id)).toEqual(puzzle);
      expect(countPuzzleSolutions(puzzle)).toBe(1);
    }

    const firstDate = DAILY_PUZZLE_VALIDATION_DATES[0];
    const secondDate = DAILY_PUZZLE_VALIDATION_DATES[1];
    expect(getDailyPuzzle(firstDate)).not.toEqual(getDailyPuzzle(secondDate));
  });
});
