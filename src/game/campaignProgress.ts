import {
  CAMPAIGN_LEVELS,
  CAMPAIGN_LEVELS_PER_ZONE,
  CAMPAIGN_ZONE_COUNT,
} from '../content/campaignLevels';
import type { ProgressDocument } from '../storage/progressStorage';

/** Levels to finish in a zone before the next one opens. */
export const ZONE_UNLOCK_THRESHOLD = 40;

type CampaignProgress = Pick<
  ProgressDocument,
  'completedCampaignIds' | 'campaignDrafts'
>;

export function getZoneIndexForLevel(levelIndex: number): number {
  return Math.floor(levelIndex / CAMPAIGN_LEVELS_PER_ZONE);
}

export function getZoneIndexForPuzzle(puzzleId: string): number {
  const index = CAMPAIGN_LEVELS.findIndex(({ id }) => id === puzzleId);
  return index < 0 ? -1 : getZoneIndexForLevel(index);
}

function zoneLevelIds(zoneIndex: number): string[] {
  const first = zoneIndex * CAMPAIGN_LEVELS_PER_ZONE;
  return CAMPAIGN_LEVELS.slice(first, first + CAMPAIGN_LEVELS_PER_ZONE).map(({ id }) => id);
}

export function countCompletedInZone(
  progress: Pick<ProgressDocument, 'completedCampaignIds'>,
  zoneIndex: number,
): number {
  const completed = new Set(progress.completedCampaignIds);
  return zoneLevelIds(zoneIndex).filter((id) => completed.has(id)).length;
}

/**
 * Which zones can be played. A zone opens once the previous one has enough
 * finished levels; a zone the player already has progress in stays open, so
 * saves from before the lock existed keep everything they reached.
 */
export function getUnlockedZones(progress: CampaignProgress): boolean[] {
  const unlocked: boolean[] = [];
  for (let zone = 0; zone < CAMPAIGN_ZONE_COUNT; zone += 1) {
    const hasProgress = zoneLevelIds(zone).some(
      (id) => progress.completedCampaignIds.includes(id) || Boolean(progress.campaignDrafts[id]),
    );
    unlocked.push(
      zone === 0 ||
        hasProgress ||
        (unlocked[zone - 1] === true &&
          countCompletedInZone(progress, zone - 1) >= ZONE_UNLOCK_THRESHOLD),
    );
  }
  return unlocked;
}

export function isCampaignPuzzleUnlocked(
  progress: CampaignProgress,
  puzzleId: string,
): boolean {
  const zone = getZoneIndexForPuzzle(puzzleId);
  return zone >= 0 && getUnlockedZones(progress)[zone] === true;
}
