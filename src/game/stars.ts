import type { StarCount } from '../storage/progressStorage';
import type { PuzzleDefinition } from './types';

export type CampaignStarResult = {
  stars: StarCount;
  noHint: boolean;
  underTarget: boolean;
  targetMs: number;
};

/**
 * Seconds per cell for each level of reasoning: a board that needs harder
 * deductions gets more time. A puzzle without a rating gets the middle one.
 */
const SECONDS_PER_CELL = { 1: 2, 2: 3, 3: 4 } as const;

/** Target time for the third star: a fixed allowance plus a few seconds per cell. */
export function getCampaignTargetMs(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns' | 'level'>,
): number {
  return (20 + puzzle.rows * puzzle.columns * SECONDS_PER_CELL[puzzle.level ?? 2]) * 1000;
}

/** One star for finishing, one for doing it without a hint, one for beating the target time. */
export function computeCampaignStars(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns' | 'level'>,
  elapsedMs: number,
  hintUsed: boolean,
): CampaignStarResult {
  const targetMs = getCampaignTargetMs(puzzle);
  const noHint = !hintUsed;
  const underTarget = elapsedMs <= targetMs;
  return {
    stars: (1 + Number(noHint) + Number(underTarget)) as StarCount,
    noHint,
    underTarget,
    targetMs,
  };
}

export function bestStars(
  previous: StarCount | undefined,
  next: StarCount,
): StarCount {
  return previous !== undefined && previous > next ? previous : next;
}
