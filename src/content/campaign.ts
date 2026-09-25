import { CAMPAIGN_LEVELS } from './campaignLevels';

export const CAMPAIGN_PUZZLE_IDS = CAMPAIGN_LEVELS.map(({ id }) => id);

export function getNextCampaignPuzzleId(currentId: string): string | undefined {
  const index = CAMPAIGN_PUZZLE_IDS.indexOf(currentId);
  return index >= 0 ? CAMPAIGN_PUZZLE_IDS[index + 1] : undefined;
}
