import {
  getDailyPuzzle,
  getDailyPuzzleId,
  getDailySelectionForDate,
} from '../../src/content/daily';
import { getPuzzleById } from '../../src/content/puzzles';
import { shiftDateKey } from '../../src/game/dailyProgress';
import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { validatePuzzleDefinition } from '../../src/game/rules';

describe('date-seeded daily puzzles', () => {
  it('uses the ISO date as the stable puzzle id and seed', () => {
    const date = '2026-09-24';
    const selection = getDailySelectionForDate(date);

    expect(selection).toEqual({ date, puzzleId: `daily-${date}` });
    expect(getDailyPuzzleId(date)).toBe(selection.puzzleId);
    expect(getPuzzleById(selection.puzzleId)).toEqual(getDailyPuzzle(date));
    expect(getDailySelectionForDate(new Date(2026, 8, 24))).toEqual(selection);
  });

  it('fixes the outward-facing endpoint rails, and only route rails besides, across consecutive dates', () => {
    const startDate = '2026-09-24';

    for (let offset = 0; offset < 14; offset += 1) {
      const date = shiftDateKey(startDate, offset);
      const puzzle = getDailyPuzzle(date);
      const forcedCells = puzzle.forcedCells ?? [];
      const forcedCellKeys = forcedCells.map(
        ({ position }) => `${position.row}:${position.column}`,
      );

      expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
      const routeKeys = new Set(
        (puzzle.solution ?? []).map(({ row, column }) => `${row}:${column}`),
      );
      expect(forcedCellKeys.every((key) => routeKeys.has(key))).toBe(true);
      expect(countPuzzleSolutions(puzzle)).toBe(1);
      expect(forcedCellKeys).toEqual(
        expect.arrayContaining([
          `${puzzle.entry.position.row}:${puzzle.entry.position.column}`,
          `${puzzle.exit.position.row}:${puzzle.exit.position.column}`,
        ]),
      );
    }
  });

  it('rejects invalid daily date seeds', () => {
    expect(() => getDailyPuzzleId('2025-02-29')).toThrow('Date quotidienne invalide');
    expect(getPuzzleById('daily-2025-02-29')).toBeUndefined();
  });
});
