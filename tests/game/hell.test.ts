import {
  getGeneratedHellPuzzleById,
  getHellPuzzleId,
  hellLevelSize,
  parseHellPuzzleId,
  TICKETS_PER_HELL,
} from '../../src/content/hell';
import { getPuzzleById } from '../../src/content/puzzles';
import { getTerrain, validatePuzzleDefinition } from '../../src/game/rules';
import { getEarnedTickets } from '../../src/game/wallet';
import { createEmptyProgress, parseProgress } from '../../src/storage/progressStorage';

describe('inferno mode', () => {
  it('starts at 10×10 and grows to 12×12 at most', () => {
    expect(hellLevelSize(1)).toBe(10);
    expect(hellLevelSize(5)).toBe(10);
    expect(hellLevelSize(6)).toBe(11);
    expect(hellLevelSize(11)).toBe(12);
    expect(hellLevelSize(500)).toBe(12);
  });

  it('round-trips level ids and rejects others', () => {
    expect(parseHellPuzzleId(getHellPuzzleId(7))).toBe(7);
    expect(parseHellPuzzleId('hell-0')).toBeUndefined();
    expect(parseHellPuzzleId('free-6x6-t-abc')).toBeUndefined();
    expect(() => getHellPuzzleId(0)).toThrow(RangeError);
  });

  it('builds the same valid plain board for a level every time', () => {
    for (const level of [1, 6, 11]) {
      const id = getHellPuzzleId(level);
      const puzzle = getGeneratedHellPuzzleById(id)!;
      const size = hellLevelSize(level);
      expect(puzzle.rows).toBe(size);
      expect(puzzle.columns).toBe(size);
      expect(validatePuzzleDefinition(puzzle).errors).toEqual([]);
      for (let index = 0; index < size * size; index += 1) {
        expect(getTerrain(puzzle, index)).toBeUndefined();
      }
      expect(getPuzzleById(id)).toEqual(puzzle);
    }
  });

  it('pays tickets per level cleared and keeps the count across saves', () => {
    const progress = { ...createEmptyProgress(), hellCleared: 3 };
    expect(getEarnedTickets(progress) - getEarnedTickets(createEmptyProgress())).toBe(
      3 * TICKETS_PER_HELL,
    );
    const parsed = parseProgress(JSON.parse(JSON.stringify(progress)));
    expect(parsed.document.hellCleared).toBe(3);
    expect(parseProgress({ ...progress, hellCleared: -2 }).document.hellCleared).toBe(0);
  });
});
