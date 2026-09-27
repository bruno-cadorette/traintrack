import type { PuzzleDefinition } from '../game/types';
import { positiveModulo } from '../game/daily';
import { getWeekKey, isWeekKey, weekSequenceNumber } from '../game/weekly';
import { GeneratedPuzzle, generatePuzzleWithGround, TerrainOptions } from './generator';

/**
 * One big board a week, the same for every player: its id and seed come from
 * the ISO week key alone, so nothing needs to be stored or downloaded.
 */
export type WeeklySelection = {
  week: string;
  puzzleId: string;
};

const WEEKLY_PUZZLE_ID_PREFIX = 'weekly-';
const WEEKLY_PUZZLE_ID_PATTERN = /^weekly-(\d{4}-W\d{2})$/;

/** Board sides, taken in turn week after week. */
export const WEEKLY_SIZES = [8, 9] as const;

/**
 * Mixes of special ground, taken in turn. Five of them against two sizes means
 * every mix comes back on both sizes over ten weeks.
 */
export const WEEKLY_TERRAINS: readonly TerrainOptions[] = [
  { obstacleShare: 0.35, stations: 3 },
  { ice: 4, stations: 2 },
  { bridge: true, obstacleShare: 0.35 },
  { ice: 3, obstacleShare: 0.3 },
  { bridge: true, ice: 3, stations: 2 },
];

const weeklyPuzzleCache = new Map<string, PuzzleDefinition>();

export function getWeeklyPuzzleId(week: string): string {
  if (!isWeekKey(week)) {
    throw new Error(`Semaine invalide : ${week}`);
  }
  return `${WEEKLY_PUZZLE_ID_PREFIX}${week}`;
}

export function getWeeklySelection(date: Date | string = new Date()): WeeklySelection {
  const week = getWeekKey(date);
  return { week, puzzleId: getWeeklyPuzzleId(week) };
}

/** The week a weekly puzzle id belongs to, or undefined for any other id. */
export function parseWeeklyPuzzleId(puzzleId: string): string | undefined {
  const week = WEEKLY_PUZZLE_ID_PATTERN.exec(puzzleId)?.[1];
  return week && isWeekKey(week) ? week : undefined;
}

export function getWeeklyProfile(week: string): { size: number; terrain: TerrainOptions } {
  const index = weekSequenceNumber(week);
  return {
    size: WEEKLY_SIZES[positiveModulo(index, WEEKLY_SIZES.length)]!,
    terrain: WEEKLY_TERRAINS[positiveModulo(index, WEEKLY_TERRAINS.length)]!,
  };
}

export function getGeneratedWeeklyPuzzleById(puzzleId: string): PuzzleDefinition | undefined {
  const week = parseWeeklyPuzzleId(puzzleId);
  if (!week) {
    return undefined;
  }
  const cached = weeklyPuzzleCache.get(puzzleId);
  if (cached) {
    return cached;
  }

  const weekly = generateWeeklyPuzzleWithRoute(week).puzzle;
  weeklyPuzzleCache.set(puzzleId, weekly);
  return weekly;
}

/** The week's board with the route its clues were counted from. */
export function generateWeeklyPuzzleWithRoute(week: string): GeneratedPuzzle {
  const puzzleId = getWeeklyPuzzleId(week);
  const { size, terrain } = getWeeklyProfile(week);
  const generated = generatePuzzleWithGround({
    id: puzzleId,
    rows: size,
    columns: size,
    seed: puzzleId,
    terrain,
  });
  return { ...generated, puzzle: { ...generated.puzzle, difficulty: 'Difficile' } };
}

export function getWeeklyPuzzle(week: string): PuzzleDefinition {
  const puzzle = getGeneratedWeeklyPuzzleById(getWeeklyPuzzleId(week));
  if (!puzzle) {
    throw new Error('Impossible de générer le défi de la semaine demandé.');
  }
  return puzzle;
}
