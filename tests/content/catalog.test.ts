import { CONTENT_VALIDATION } from '../../src/content/catalog';
import {
  CAMPAIGN_PUZZLE_IDS,
  CURRENTLY_GENERATED_CAMPAIGN_PUZZLE_IDS,
} from '../../src/content/campaign';
import { getPuzzleById } from '../../src/content/puzzles';

describe('embedded content', () => {
  it('contains referenced puzzles with one valid solution each', () => {
    expect(CONTENT_VALIDATION).toEqual({ valid: true, errors: [] });
  });

  it('contains at least twenty campaign levels', () => {
    expect(CAMPAIGN_PUZZLE_IDS.length).toBeGreaterThanOrEqual(20);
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
