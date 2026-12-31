import { CONTENT_VALIDATION } from '../../src/content/catalog';
import {
  CAMPAIGN_PUZZLE_IDS,
  getNextCampaignPuzzleId,
} from '../../src/content/campaign';
import {
  DAILY_PUZZLE_VALIDATION_DATES,
  getDailyPuzzle,
} from '../../src/content/daily';
import {
  CAMPAIGN_LEVELS_PER_ZONE,
  CAMPAIGN_ZONE_COUNT,
} from '../../src/content/campaignLevels';
import { getPuzzleById } from '../../src/content/puzzles';
import { countPuzzleSolutions } from '../../src/content/solutionValidator';

describe('embedded content', () => {
  it('validates all referenced puzzle definitions', () => {
    expect(CONTENT_VALIDATION).toEqual({ valid: true, errors: [] });
  });

  it('contains five zones of fifty generated levels that ramp up to nine by nine', () => {
    const puzzles = CAMPAIGN_PUZZLE_IDS.map((id) => getPuzzleById(id));
    const definedPuzzles = puzzles.filter(
      (puzzle): puzzle is NonNullable<typeof puzzle> => puzzle !== undefined,
    );
    const levelCount = CAMPAIGN_ZONE_COUNT * CAMPAIGN_LEVELS_PER_ZONE;

    expect(levelCount).toBe(250);
    expect(CAMPAIGN_PUZZLE_IDS).toHaveLength(levelCount);
    expect(new Set(CAMPAIGN_PUZZLE_IDS).size).toBe(levelCount);
    expect(CAMPAIGN_PUZZLE_IDS[0]).toBe('campaign-01');
    expect(CAMPAIGN_PUZZLE_IDS[49]).toBe('campaign-50');
    expect(CAMPAIGN_PUZZLE_IDS[249]).toBe('campaign-250');
    expect(definedPuzzles).toHaveLength(levelCount);
    expect(definedPuzzles[0]).toMatchObject({ rows: 3, columns: 3 });
    expect(definedPuzzles[249]).toMatchObject({ rows: 9, columns: 9 });
    const largestDimensions = definedPuzzles.map((puzzle) =>
      Math.max(puzzle.rows, puzzle.columns),
    );
    for (let zone = 0; zone < CAMPAIGN_ZONE_COUNT; zone += 1) {
      const zoneDimensions = largestDimensions.slice(
        zone * CAMPAIGN_LEVELS_PER_ZONE,
        (zone + 1) * CAMPAIGN_LEVELS_PER_ZONE,
      );
      // Every zone starts one size above the previous one and ramps up from there.
      expect(Math.min(...zoneDimensions)).toBe(3 + zone);
      expect(Math.max(...zoneDimensions)).toBe(Math.min(9, 3 + zone + 3));
      expect(zoneDimensions[0]).toBeLessThan(zoneDimensions[zoneDimensions.length - 1]!);
    }
    definedPuzzles.forEach((puzzle) => {
      // Rails beyond the entry and exit come from the route, to keep the level
      // within its zone's difficulty.
      const routeKeys = new Set(
        (puzzle.solution ?? []).map(({ row, column }) => `${row}:${column}`),
      );
      for (const { position } of puzzle.forcedCells ?? []) {
        expect(routeKeys.has(`${position.row}:${position.column}`)).toBe(true);
      }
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
