import type { StarCount } from '../storage/progressStorage';
import type { PuzzleDefinition } from './types';

export type CampaignStarResult = {
  stars: StarCount;
  noHint: boolean;
  underTarget: boolean;
  targetMs: number;
};

/** Target time for the third star: a fixed allowance plus a few seconds per cell. */
export function getCampaignTargetMs(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
): number {
  return (20 + puzzle.rows * puzzle.columns * 3) * 1000;
}

/** One star for finishing, one for doing it without a hint, one for beating the target time. */
export function computeCampaignStars(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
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
