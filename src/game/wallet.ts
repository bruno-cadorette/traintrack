import { getCosmetic } from '../content/cosmetics';
import type { ProgressDocument } from '../storage/progressStorage';
import { getAchievementRewards } from './achievements';

export const TICKETS_PER_STAR = 10;
export const TICKETS_PER_DAILY = 25;
export const TICKETS_PER_ARCHIVE = 10;
export const TICKETS_PER_WEEKLY = 100;

type WalletProgress = Pick<
  ProgressDocument,
  | 'completedCampaignIds'
  | 'campaignStars'
  | 'completedDaily'
  | 'dailyBestTimes'
  | 'archiveBestTimes'
  | 'weeklyBestTimes'
  | 'ownedCosmetics'
  | 'campaignDrafts'
>;

/**
 * Tickets won so far. They are counted from the progress itself rather than
 * stored, so replaying a level never pays twice and older saves start with
 * everything they already earned.
 */
export function getEarnedTickets(progress: WalletProgress): number {
  const stars = progress.completedCampaignIds.reduce(
    // Levels finished before stars existed count as one star.
    (sum, id) => sum + (progress.campaignStars[id] ?? 1),
    0,
  );
  const dailies = Object.keys(progress.completedDaily).filter(
    (date) => progress.dailyBestTimes[date] !== undefined,
  ).length;
  const archives = Object.keys(progress.archiveBestTimes).length;
  return (
    stars * TICKETS_PER_STAR +
    dailies * TICKETS_PER_DAILY +
    archives * TICKETS_PER_ARCHIVE +
    Object.keys(progress.weeklyBestTimes).length * TICKETS_PER_WEEKLY +
    getAchievementRewards(progress)
  );
}

export function getSpentTickets(ownedCosmetics: readonly string[]): number {
  return ownedCosmetics.reduce((sum, id) => sum + (getCosmetic(id)?.price ?? 0), 0);
}

export function getTicketBalance(progress: WalletProgress): number {
  return Math.max(0, getEarnedTickets(progress) - getSpentTickets(progress.ownedCosmetics));
}
