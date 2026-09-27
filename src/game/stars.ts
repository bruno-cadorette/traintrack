import type { StarCount } from '../storage/progressStorage';
import { getCampaignTargetMs } from './scoring';
import type { PuzzleDefinition } from './types';

export { getCampaignTargetMs };

export type CampaignStarResult = {
  stars: StarCount;
  noHint: boolean;
  underTarget: boolean;
  targetMs: number;
};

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
