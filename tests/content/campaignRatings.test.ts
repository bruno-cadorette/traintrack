import {
  CAMPAIGN_LEVELS,
  CAMPAIGN_LEVELS_PER_ZONE,
  CAMPAIGN_RATINGS,
  campaignMaxLevel,
} from '../../src/content/campaignLevels';
import { getPuzzleById } from '../../src/content/puzzles';
import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { rateDifficulty } from '../../src/content/solver';

describe('campaign difficulty', () => {
  const puzzles = CAMPAIGN_LEVELS.map((level) => getPuzzleById(level.id)!);

  it('keeps the stored ratings in step with the generated boards', () => {
    const ratings = puzzles.map((puzzle) => String(rateDifficulty(puzzle))).join('');
    // When the campaign changes, paste the "Received" value into CAMPAIGN_RATINGS.
    expect(ratings).toBe(CAMPAIGN_RATINGS);
    puzzles.forEach((puzzle, index) => {
      const level = CAMPAIGN_LEVELS[index]!;
      expect(puzzle.level).toBe(level.level);
      expect(puzzle.difficulty).toBe(level.difficulty);
    });
  });

  it('gives every level a single solution within its zone’s difficulty', () => {
    puzzles.forEach((puzzle, index) => {
      expect(countPuzzleSolutions(puzzle)).toBe(1);
      expect(puzzle.level).toBeLessThanOrEqual(CAMPAIGN_LEVELS[index]!.maxLevel);
    });
  });

  it('starts each zone easy and lets it grow hard towards its end', () => {
    expect(campaignMaxLevel(0, false)).toBe(1);
    expect(campaignMaxLevel(16, false)).toBe(1);
    expect(campaignMaxLevel(17, false)).toBe(2);
    expect(campaignMaxLevel(32, false)).toBe(2);
    expect(campaignMaxLevel(33, false)).toBe(3);
    expect(campaignMaxLevel(CAMPAIGN_LEVELS_PER_ZONE - 1, true)).toBe(3);
    for (let start = 0; start < CAMPAIGN_LEVELS.length; start += CAMPAIGN_LEVELS_PER_ZONE) {
      const zone = CAMPAIGN_LEVELS.slice(start, start + CAMPAIGN_LEVELS_PER_ZONE);
      expect(zone[0]!.level).toBe(1);
      expect(zone.slice(0, 17).every((level) => level.level === 1)).toBe(true);
      expect(Math.max(...zone.map((level) => level.level))).toBeGreaterThan(1);
    }
  });
});
