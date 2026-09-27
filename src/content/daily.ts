import {
  calendarDayNumber,
  getLocalDateKey,
  isDateKey,
  positiveModulo,
} from '../game/daily';
import type { PuzzleDefinition } from '../game/types';
import { generateRandomPuzzle } from './generator';

export type DailySelection = {
  date: string;
  puzzleId: string;
};

/** First date the archive offers; every daily puzzle is generated from its date. */
export const DAILY_ARCHIVE_START = '2025-01-01';

export const DAILY_PUZZLE_VALIDATION_DATES = [
  '2025-01-01',
  '2025-01-02',
  '2025-01-03',
] as const;

const DAILY_PUZZLE_ID_PREFIX = 'daily-';
const DAILY_PUZZLE_ID_PATTERN = /^daily-(\d{4}-\d{2}-\d{2})$/;

const DAILY_PUZZLE_PROFILES = [
  { rows: 4, columns: 4, difficulty: 'Facile' },
  { rows: 5, columns: 5, difficulty: 'Moyen' },
  { rows: 6, columns: 6, difficulty: 'Difficile' },
] as const;

const dailyPuzzleCache = new Map<string, PuzzleDefinition>();

function dateKeyFor(date: Date | string): string {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  if (!isDateKey(dateKey)) {
    throw new Error(`Date quotidienne invalide : ${dateKey}`);
  }
  return dateKey;
}

export function getDailyPuzzleId(date: Date | string): string {
  return `${DAILY_PUZZLE_ID_PREFIX}${dateKeyFor(date)}`;
}

export function getDailySelectionForDate(date: Date | string): DailySelection {
  const dateKey = dateKeyFor(date);
  return {
    date: dateKey,
    puzzleId: getDailyPuzzleId(dateKey),
  };
}

export function getGeneratedDailyPuzzleById(
  puzzleId: string,
): PuzzleDefinition | undefined {
  const dateKey = DAILY_PUZZLE_ID_PATTERN.exec(puzzleId)?.[1];
  if (!dateKey || !isDateKey(dateKey)) {
    return undefined;
  }

  const cachedPuzzle = dailyPuzzleCache.get(puzzleId);
  if (cachedPuzzle) {
    return cachedPuzzle;
  }

  const profileIndex = positiveModulo(
    calendarDayNumber(dateKey),
    DAILY_PUZZLE_PROFILES.length,
  );
  const profile = DAILY_PUZZLE_PROFILES[profileIndex];
  if (!profile) {
    return undefined;
  }

  const puzzle: PuzzleDefinition = {
    ...generateRandomPuzzle({
      id: puzzleId,
      rows: profile.rows,
      columns: profile.columns,
      seed: dateKey,
    }),
    difficulty: profile.difficulty,
  };

  dailyPuzzleCache.set(puzzleId, puzzle);
  return puzzle;
}

export function getDailyPuzzle(date: Date | string): PuzzleDefinition {
  const puzzle = getGeneratedDailyPuzzleById(getDailyPuzzleId(date));
  if (!puzzle) {
    throw new Error('Impossible de générer le puzzle quotidien demandé.');
  }
  return puzzle;
}
