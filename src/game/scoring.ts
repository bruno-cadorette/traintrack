import type { PuzzleDefinition } from './types';

/**
 * Leaderboard points for one solved puzzle. The server computes them with this
 * same module from the grid it verified, so the app can only preview them.
 * Kept free of React Native imports for that reason.
 */

type PuzzleSize = Pick<PuzzleDefinition, 'rows' | 'columns'>;

export const POINTS_PER_CELL = 10;

/** Target time for the third star: a fixed allowance plus a few seconds per cell. */
export function getCampaignTargetMs(puzzle: PuzzleSize): number {
  return (20 + puzzle.rows * puzzle.columns * 3) * 1000;
}

export type PuzzlePoints = {
  /** Size of the board: bigger boards are worth more. */
  base: number;
  /** Up to the base again, shrinking to nothing at the target time. */
  speedBonus: number;
  /** Half the base when no hint was shown. */
  noHintBonus: number;
  total: number;
};

export function computePuzzlePoints(
  puzzle: PuzzleSize,
  durationMs: number,
  hintUsed: boolean,
): PuzzlePoints {
  const base = puzzle.rows * puzzle.columns * POINTS_PER_CELL;
  const targetMs = getCampaignTargetMs(puzzle);
  const speedShare = Math.min(1, Math.max(0, (targetMs - durationMs) / targetMs));
  const speedBonus = Math.round(base * speedShare);
  const noHintBonus = hintUsed ? 0 : Math.round(base / 2);
  return { base, speedBonus, noHintBonus, total: base + speedBonus + noHintBonus };
}
