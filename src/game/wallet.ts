import { getCosmetic } from '../content/cosmetics';
import { countRewardedFreeSolves } from '../content/freePlay';
import { TICKETS_PER_HELL } from '../content/hell';
import type { ProgressDocument } from '../storage/progressStorage';
import { getAchievementRewards } from './achievements';
import { countArchiveSolves } from './archive';
import { debugBonusTickets } from './debug';

export const TICKETS_PER_STAR = 10;
export const TICKETS_PER_DAILY = 25;
export const TICKETS_PER_ARCHIVE = 10;
export const TICKETS_PER_WEEKLY = 100;
/** Per free play board solved, on boards of FREE_PLAY_REWARD_MIN_SIZE or larger. */
export const TICKETS_PER_FREE = 5;

type WalletProgress = Pick<
  ProgressDocument,
  | 'completedCampaignIds'
  | 'campaignStars'
  | 'completedDaily'
  | 'dailyBestTimes'
  | 'archiveBestTimes'
  | 'weeklyBestTimes'
  | 'freeSolves'
  | 'hellCleared'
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
  const archives = countArchiveSolves(progress);
  return (
    stars * TICKETS_PER_STAR +
    dailies * TICKETS_PER_DAILY +
    archives * TICKETS_PER_ARCHIVE +
    Object.keys(progress.weeklyBestTimes).length * TICKETS_PER_WEEKLY +
    countRewardedFreeSolves(progress.freeSolves) * TICKETS_PER_FREE +
    (progress.hellCleared ?? 0) * TICKETS_PER_HELL +
    getAchievementRewards(progress)
  );
}

/** Days whose tickets are remembered, besides the one under way. */
const TICKET_HISTORY_DAYS = 7;

/**
 * Starts the ticket count of `today`, from the tickets earned so far. The day
 * it replaces is remembered: if it comes back, after a trip across time zones
 * or a clock change, its count goes on from where it was.
 */
export function startTicketDay(progress: ProgressDocument, today: string): ProgressDocument {
  const previous = progress.ticketDay;
  if (previous?.date === today) {
    return progress;
  }
  const earned = getEarnedTickets(progress);
  const { [today]: alreadyEarned = 0, ...others } = progress.ticketHistory;
  if (previous) {
    others[previous.date] = Math.max(0, earned - previous.startTickets);
  }
  return {
    ...progress,
    ticketDay: { date: today, startTickets: Math.max(0, earned - alreadyEarned) },
    ticketHistory: Object.fromEntries(
      Object.entries(others).sort().slice(-TICKET_HISTORY_DAYS),
    ),
  };
}

export function getSpentTickets(ownedCosmetics: readonly string[]): number {
  return ownedCosmetics.reduce((sum, id) => sum + (getCosmetic(id)?.price ?? 0), 0);
}

export function getTicketBalance(progress: WalletProgress): number {
  return Math.max(
    0,
    getEarnedTickets(progress) + debugBonusTickets() - getSpentTickets(progress.ownedCosmetics),
  );
}
