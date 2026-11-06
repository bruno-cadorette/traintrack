import { getEarnedTickets } from '../game/wallet';
import type { ProgressDocument } from '../storage/progressStorage';

/** What a player is ranked on. */
export type LeaderboardStats = {
  /** Campaign stars won, over every level finished. */
  stars: number;
  /** Levels beaten: campaign levels plus Inferno levels cleared. */
  levels: number;
  /** Tickets ever earned, before any shopping (spending does not lower it). */
  tickets: number;
  /** Tickets earned since the local day began. */
  dayTickets: number;
};

export function getLeaderboardStats(
  progress: ProgressDocument,
  today: string,
): LeaderboardStats {
  const stars = progress.completedCampaignIds.reduce(
    // Levels finished before stars existed count as one star.
    (sum, id) => sum + (progress.campaignStars[id] ?? 1),
    0,
  );
  const tickets = getEarnedTickets(progress);
  const dayStart =
    progress.ticketDay?.date === today ? progress.ticketDay.startTickets : tickets;
  return {
    stars,
    levels: progress.completedCampaignIds.length + progress.hellCleared,
    tickets,
    dayTickets: Math.max(0, tickets - dayStart),
  };
}

/** A fresh random id for a new player, 24 lowercase letters and digits. */
export function newPlayerId(random: () => number = Math.random): string {
  let id = '';
  while (id.length < 24) {
    id += Math.floor(random() * 36).toString(36);
  }
  return id;
}
