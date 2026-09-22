import { selectDailyPuzzleId, getLocalDateKey } from '../game/daily';
import { getPuzzleById } from './puzzles';

export const DAILY_REFERENCE_DATE = '2025-01-01';
export const DAILY_PUZZLE_IDS = ['yard-01', 'switch-02', 'bridge-03'] as const;

export type DailySelection = {
  date: string;
  puzzleId: string;
};

export function getDailySelectionForDate(date: Date | string): DailySelection {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  return {
    date: dateKey,
    puzzleId: selectDailyPuzzleId(
      dateKey,
      DAILY_PUZZLE_IDS,
      DAILY_REFERENCE_DATE,
    ),
  };
}

export function getDailyPuzzle(date: Date | string) {
  return getPuzzleById(getDailySelectionForDate(date).puzzleId);
}
