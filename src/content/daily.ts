import {
  calendarDayNumber,
  getLocalDateKey,
  isDateKey,
  positiveModulo,
} from '../game/daily';
import type { PuzzleDefinition } from '../game/types';
import { generateRandomPuzzle } from './generator';
import { difficultyLabel, makeSolvable } from './solver';

export type DailySelection = {
  date: string;
  puzzleId: string;
};

export const DAILY_PUZZLE_VALIDATION_DATES = [
  '2025-01-01',
  '2025-01-02',
  '2025-01-03',
] as const;

const DAILY_PUZZLE_ID_PREFIX = 'daily-';
const DAILY_PUZZLE_ID_PATTERN = /^daily-(\d{4}-\d{2}-\d{2})$/;

/** The hardest reasoning each day's board may ask for grows with its size. */
const DAILY_PUZZLE_PROFILES = [
  { rows: 4, columns: 4, maxLevel: 1 },
  { rows: 5, columns: 5, maxLevel: 2 },
  { rows: 6, columns: 6, maxLevel: 3 },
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

  const solvable = makeSolvable(
    generateRandomPuzzle({
      id: puzzleId,
      rows: profile.rows,
      columns: profile.columns,
      seed: dateKey,
    }),
    { maxLevel: profile.maxLevel, seed: dateKey },
  );
  const puzzle: PuzzleDefinition = { ...solvable, difficulty: difficultyLabel(solvable.level) };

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
