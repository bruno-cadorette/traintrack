import { getPuzzleById } from '../../src/content/puzzles';
import {
  generateWeeklyPuzzleWithRoute,
  getWeeklyProfile,
  getWeeklyPuzzleId,
  getWeeklySelection,
  parseWeeklyPuzzleId,
  WEEKLY_TERRAINS,
} from '../../src/content/weekly';
import { analyzeGrid, validatePuzzleDefinition } from '../../src/game/rules';
import {
  daysLeftInWeek,
  getWeekKey,
  getWeekMonday,
  getWeekNumber,
  isWeekKey,
} from '../../src/game/weekly';
import { solutionGrid } from '../routeSolution';

describe('ISO weeks', () => {
  it('keys a date by the Monday-based ISO week of its Thursday', () => {
    expect(getWeekKey('2026-09-21')).toBe('2026-W39');
    expect(getWeekKey('2026-09-27')).toBe('2026-W39');
    expect(getWeekKey('2026-09-28')).toBe('2026-W40');
    // 1 January 2027 is a Friday: it still belongs to the last week of 2026.
    expect(getWeekKey('2027-01-01')).toBe('2026-W53');
    // 29 December 2025 is a Monday whose Thursday is in 2026.
    expect(getWeekKey('2025-12-29')).toBe('2026-W01');
  });

  it('finds the Monday of a week and rejects weeks that do not exist', () => {
    expect(getWeekMonday('2026-W39')).toBe('2026-09-21');
    expect(getWeekMonday('2026-W01')).toBe('2025-12-29');
    expect(getWeekMonday('2026-W53')).toBe('2026-12-28');
    expect(getWeekMonday('2025-W53')).toBeUndefined();
    expect(getWeekMonday('2026-W00')).toBeUndefined();
    expect(isWeekKey('2026-W39')).toBe(true);
    expect(isWeekKey('2026-39')).toBe(false);
    expect(isWeekKey(39)).toBe(false);
    expect(getWeekNumber('2026-W09')).toBe(9);
  });

  it('counts the days left to play, today included', () => {
    expect(daysLeftInWeek('2026-09-21')).toBe(7);
    expect(daysLeftInWeek('2026-09-24')).toBe(4);
    expect(daysLeftInWeek('2026-09-27')).toBe(1);
  });
});

describe('weekly challenge', () => {
  const weeks = Array.from({ length: 10 }, (_, index) =>
    getWeekKey(new Date(2026, 8, 21 + index * 7)),
  );

  it('round-trips its id', () => {
    expect(getWeeklySelection('2026-09-24')).toEqual({
      week: '2026-W39',
      puzzleId: 'weekly-2026-W39',
    });
    expect(parseWeeklyPuzzleId('weekly-2026-W39')).toBe('2026-W39');
    expect(parseWeeklyPuzzleId('weekly-2025-W53')).toBeUndefined();
    expect(parseWeeklyPuzzleId('daily-2026-09-24')).toBeUndefined();
    expect(() => getWeeklyPuzzleId('2026-39')).toThrow();
  });

  it('alternates 8×8 and 9×9 and rotates every mix of ground', () => {
    const profiles = weeks.map(getWeeklyProfile);
    profiles.forEach((profile, index) => {
      expect([8, 9]).toContain(profile.size);
      if (index > 0) {
        expect(profile.size).not.toBe(profiles[index - 1]!.size);
      }
    });
    // Ten weeks in a row see every mix on both sizes.
    const combos = profiles.map(
      (profile) => `${profile.size}:${WEEKLY_TERRAINS.indexOf(profile.terrain)}`,
    );
    expect(new Set(combos).size).toBe(WEEKLY_TERRAINS.length * 2);
  });

  it('is the same board for everyone, and a new one each week', () => {
    const first = generateWeeklyPuzzleWithRoute('2026-W39').puzzle;
    expect(generateWeeklyPuzzleWithRoute('2026-W39').puzzle).toEqual(first);
    expect(getPuzzleById('weekly-2026-W39')).toEqual(first);
    expect(generateWeeklyPuzzleWithRoute('2026-W40').puzzle).not.toEqual(first);
    expect(getPuzzleById('weekly-2025-W53')).toBeUndefined();
  });

  it('generates valid, solvable boards with the promised ground', () => {
    for (const week of weeks) {
      const { puzzle, route } = generateWeeklyPuzzleWithRoute(week);
      const { size, terrain } = getWeeklyProfile(week);

      expect(puzzle.id).toBe(`weekly-${week}`);
      expect(puzzle.difficulty).toBe('Difficile');
      expect([puzzle.rows, puzzle.columns]).toEqual([size, size]);
      expect(validatePuzzleDefinition(puzzle).errors).toEqual([]);
      expect(analyzeGrid(puzzle, solutionGrid(puzzle, route)).isSolved).toBe(true);
      expect(Boolean(puzzle.obstacles?.length)).toBe(Boolean(terrain.obstacleShare));
      expect(Boolean(puzzle.stations?.length)).toBe(Boolean(terrain.stations));
      expect(Boolean(puzzle.ice?.length)).toBe(Boolean(terrain.ice));
      expect(Boolean(puzzle.bridges?.length)).toBe(Boolean(terrain.bridge));
    }
  });
});
