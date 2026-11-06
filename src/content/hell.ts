import { PuzzleDefinition } from '../game/types';
import { generatePuzzleWithGround } from './generator';

/**
 * Hardcore mode, the Inferno: an endless climb of big plain boards, no
 * obstacles or special grounds. The level alone sets the board: `hell-7` is
 * always the same 11×11, so only the number of levels cleared is saved.
 */
export const HELL_MIN_SIZE = 10;
/** Past this, cells get too small for a finger on a phone. */
export const HELL_MAX_SIZE = 12;
/** Levels played at each size before the board grows. */
export const HELL_LEVELS_PER_SIZE = 5;
/** Tickets paid the first time a level is cleared. */
export const TICKETS_PER_HELL = 50;

const HELL_PUZZLE_ID = /^hell-([1-9]\d{0,3})$/;
const CACHE_LIMIT = 8;
const hellPuzzleCache = new Map<string, PuzzleDefinition>();

export function hellLevelSize(level: number): number {
  return Math.min(
    HELL_MAX_SIZE,
    HELL_MIN_SIZE + Math.floor((Math.max(1, level) - 1) / HELL_LEVELS_PER_SIZE),
  );
}

export function getHellPuzzleId(level: number): string {
  if (!Number.isInteger(level) || level < 1 || level > 9999) {
    throw new RangeError(`Niveau d’enfer invalide : ${level}`);
  }
  return `hell-${level}`;
}

/** The level of a hardcore id, or undefined for any other id. */
export function parseHellPuzzleId(puzzleId: string): number | undefined {
  const match = HELL_PUZZLE_ID.exec(puzzleId);
  return match ? Number(match[1]) : undefined;
}

export function isHellPuzzleId(puzzleId: string): boolean {
  return parseHellPuzzleId(puzzleId) !== undefined;
}

export function getGeneratedHellPuzzleById(puzzleId: string): PuzzleDefinition | undefined {
  const cached = hellPuzzleCache.get(puzzleId);
  if (cached) {
    return cached;
  }
  const level = parseHellPuzzleId(puzzleId);
  if (level === undefined) {
    return undefined;
  }
  const size = hellLevelSize(level);
  const { puzzle } = generatePuzzleWithGround({
    id: puzzleId,
    rows: size,
    columns: size,
    seed: `inferno-${puzzleId}`,
    terrain: {},
  });
  const result = { ...puzzle, difficulty: 'Difficile' };
  if (hellPuzzleCache.size >= CACHE_LIMIT) {
    hellPuzzleCache.delete(hellPuzzleCache.keys().next().value!);
  }
  hellPuzzleCache.set(puzzleId, result);
  return result;
}
