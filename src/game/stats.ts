import { CAMPAIGN_LEVELS, CAMPAIGN_ZONE_COUNT } from '../content/campaignLevels';
import type { ProgressDocument } from '../storage/progressStorage';
import { countArchiveSolves } from './archive';
import { countCompletedInZone, getUnlockedZones } from './campaignProgress';
import { calendarDayNumber, isDateKey } from './daily';
import { getDailyProgressSummary, isRealTime } from './dailyProgress';

export type ZoneStats = {
  completed: number;
  stars: number;
  unlocked: boolean;
};

export type PlayerStats = {
  campaignCompleted: number;
  campaignTotal: number;
  stars: number;
  maxStars: number;
  zones: ZoneStats[];
  dailySolved: number;
  currentStreak: number;
  bestStreak: number;
  bestDailyTimeMs: number | null;
  averageDailyTimeMs: number | null;
  archiveSolved: number;
};

/** Longest run of consecutive calendar days with a solved daily puzzle. */
export function getBestStreak(completedDaily: Record<string, string>): number {
  const days = Object.keys(completedDaily)
    .filter(isDateKey)
    .map(calendarDayNumber)
    .sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  days.forEach((day, index) => {
    run = index > 0 && day === days[index - 1]! + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

export function getPlayerStats(progress: ProgressDocument, today: string): PlayerStats {
  const completedIds = new Set(progress.completedCampaignIds);
  const campaignIds = CAMPAIGN_LEVELS.map(({ id }) => id);
  const starsFor = (id: string) =>
    completedIds.has(id) ? progress.campaignStars[id] ?? 1 : 0;
  const unlocked = getUnlockedZones(progress);
  const levelsPerZone = campaignIds.length / CAMPAIGN_ZONE_COUNT;

  const zones = Array.from({ length: CAMPAIGN_ZONE_COUNT }, (_, zone) => ({
    completed: countCompletedInZone(progress, zone),
    stars: campaignIds
      .slice(zone * levelsPerZone, (zone + 1) * levelsPerZone)
      .reduce((sum, id) => sum + starsFor(id), 0),
    unlocked: unlocked[zone] === true,
  }));

  const solvedDailyTimes = Object.entries(progress.dailyBestTimes)
    .filter(([date]) => Boolean(progress.completedDaily[date]))
    .map(([, durationMs]) => durationMs);
  const dailyTimes = solvedDailyTimes.filter(isRealTime);
  const summary = getDailyProgressSummary(
    progress.completedDaily,
    progress.dailyBestTimes,
    today,
  );

  return {
    campaignCompleted: campaignIds.filter((id) => completedIds.has(id)).length,
    campaignTotal: campaignIds.length,
    stars: campaignIds.reduce((sum, id) => sum + starsFor(id), 0),
    maxStars: campaignIds.length * 3,
    zones,
    dailySolved: solvedDailyTimes.length,
    currentStreak: summary.currentStreak,
    bestStreak: getBestStreak(progress.completedDaily),
    bestDailyTimeMs: summary.bestTimeMs,
    averageDailyTimeMs: dailyTimes.length
      ? Math.round(dailyTimes.reduce((sum, time) => sum + time, 0) / dailyTimes.length)
      : null,
    archiveSolved: countArchiveSolves(progress),
  };
}
