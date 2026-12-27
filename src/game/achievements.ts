import type { TranslationKey } from '../app/locale';
import { CAMPAIGN_LEVELS, CAMPAIGN_LEVELS_PER_ZONE } from '../content/campaignLevels';
import type { ProgressDocument } from '../storage/progressStorage';
import { countArchiveSolves } from './archive';
import { countCompletedInZone, getUnlockedZones } from './campaignProgress';
import { isRealTime } from './dailyProgress';
import { getBestStreak } from './stats';

export type BadgeIcon =
  | 'flag'
  | 'map'
  | 'trophy'
  | 'star'
  | 'calendar'
  | 'flame'
  | 'bolt'
  | 'archive'
  | 'shop';

export type BadgeTier = 'bronze' | 'silver' | 'gold';

type AchievementProgress = Pick<
  ProgressDocument,
  | 'completedCampaignIds'
  | 'campaignStars'
  | 'campaignDrafts'
  | 'completedDaily'
  | 'dailyBestTimes'
  | 'archiveBestTimes'
  | 'ownedCosmetics'
>;

export type Achievement = {
  id: string;
  titleKey: TranslationKey;
  descriptionKey: TranslationKey;
  icon: BadgeIcon;
  tier: BadgeTier;
  /** Tickets granted once the achievement is unlocked. */
  reward: number;
  /** Amount to reach, compared with `measure`. */
  target: number;
  measure: (progress: AchievementProgress) => number;
};

const completedLevels = (progress: AchievementProgress) =>
  progress.completedCampaignIds.length;

const totalStars = (progress: AchievementProgress) =>
  progress.completedCampaignIds.reduce(
    (sum, id) => sum + (progress.campaignStars[id] ?? 1),
    0,
  );

const perfectLevels = (progress: AchievementProgress) =>
  progress.completedCampaignIds.filter((id) => progress.campaignStars[id] === 3).length;

const solvedDailies = (progress: AchievementProgress) =>
  Object.keys(progress.completedDaily).filter(
    (date) => progress.dailyBestTimes[date] !== undefined,
  ).length;

/** 1 once a daily puzzle has been solved in under a minute. */
const dailyUnderMinute = (progress: AchievementProgress) =>
  Object.entries(progress.dailyBestTimes).some(
    ([date, durationMs]) =>
      progress.completedDaily[date] && isRealTime(durationMs) && durationMs < 60000,
  )
    ? 1
    : 0;

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-trip',
    titleKey: 'achievementFirstTrip',
    descriptionKey: 'achievementFirstTripBody',
    icon: 'flag',
    tier: 'bronze',
    reward: 20,
    target: 1,
    measure: completedLevels,
  },
  {
    id: 'traveller',
    titleKey: 'achievementTraveller',
    descriptionKey: 'achievementTravellerBody',
    icon: 'flag',
    tier: 'bronze',
    reward: 50,
    target: 10,
    measure: completedLevels,
  },
  {
    id: 'globetrotter',
    titleKey: 'achievementGlobetrotter',
    descriptionKey: 'achievementGlobetrotterBody',
    icon: 'map',
    tier: 'silver',
    reward: 100,
    target: 50,
    measure: completedLevels,
  },
  {
    id: 'new-horizons',
    titleKey: 'achievementNewHorizons',
    descriptionKey: 'achievementNewHorizonsBody',
    icon: 'map',
    tier: 'bronze',
    reward: 50,
    target: 2,
    measure: (progress) => getUnlockedZones(progress).filter(Boolean).length,
  },
  {
    id: 'meadow-master',
    titleKey: 'achievementMeadowMaster',
    descriptionKey: 'achievementMeadowMasterBody',
    icon: 'map',
    tier: 'silver',
    reward: 100,
    target: CAMPAIGN_LEVELS_PER_ZONE,
    measure: (progress) => countCompletedInZone(progress, 0),
  },
  {
    id: 'terminus',
    titleKey: 'achievementTerminus',
    descriptionKey: 'achievementTerminusBody',
    icon: 'trophy',
    tier: 'gold',
    reward: 500,
    target: CAMPAIGN_LEVELS.length,
    measure: completedLevels,
  },
  {
    id: 'flawless',
    titleKey: 'achievementFlawless',
    descriptionKey: 'achievementFlawlessBody',
    icon: 'star',
    tier: 'silver',
    reward: 60,
    target: 10,
    measure: perfectLevels,
  },
  {
    id: 'star-collector',
    titleKey: 'achievementStarCollector',
    descriptionKey: 'achievementStarCollectorBody',
    icon: 'star',
    tier: 'gold',
    reward: 150,
    target: 100,
    measure: totalStars,
  },
  {
    id: 'on-time',
    titleKey: 'achievementOnTime',
    descriptionKey: 'achievementOnTimeBody',
    icon: 'calendar',
    tier: 'bronze',
    reward: 20,
    target: 1,
    measure: solvedDailies,
  },
  {
    id: 'regular',
    titleKey: 'achievementRegular',
    descriptionKey: 'achievementRegularBody',
    icon: 'flame',
    tier: 'bronze',
    reward: 40,
    target: 3,
    measure: (progress) => getBestStreak(progress.completedDaily),
  },
  {
    id: 'perfect-week',
    titleKey: 'achievementPerfectWeek',
    descriptionKey: 'achievementPerfectWeekBody',
    icon: 'flame',
    tier: 'silver',
    reward: 100,
    target: 7,
    measure: (progress) => getBestStreak(progress.completedDaily),
  },
  {
    id: 'station-master',
    titleKey: 'achievementStationMaster',
    descriptionKey: 'achievementStationMasterBody',
    icon: 'flame',
    tier: 'gold',
    reward: 300,
    target: 30,
    measure: (progress) => getBestStreak(progress.completedDaily),
  },
  {
    id: 'express',
    titleKey: 'achievementExpress',
    descriptionKey: 'achievementExpressBody',
    icon: 'bolt',
    tier: 'silver',
    reward: 60,
    target: 1,
    measure: dailyUnderMinute,
  },
  {
    id: 'historian',
    titleKey: 'achievementHistorian',
    descriptionKey: 'achievementHistorianBody',
    icon: 'archive',
    tier: 'bronze',
    reward: 50,
    target: 5,
    measure: countArchiveSolves,
  },
  {
    id: 'new-look',
    titleKey: 'achievementNewLook',
    descriptionKey: 'achievementNewLookBody',
    icon: 'shop',
    tier: 'bronze',
    reward: 20,
    target: 1,
    measure: (progress) => progress.ownedCosmetics.length,
  },
  {
    id: 'collector',
    titleKey: 'achievementCollector',
    descriptionKey: 'achievementCollectorBody',
    icon: 'shop',
    tier: 'gold',
    reward: 150,
    target: 5,
    measure: (progress) => progress.ownedCosmetics.length,
  },
];

export type AchievementStatus = {
  achievement: Achievement;
  /** Progress towards the target, capped at the target. */
  current: number;
  unlocked: boolean;
};

export function getAchievementStatuses(progress: AchievementProgress): AchievementStatus[] {
  return ACHIEVEMENTS.map((achievement) => {
    const value = achievement.measure(progress);
    return {
      achievement,
      current: Math.min(value, achievement.target),
      unlocked: value >= achievement.target,
    };
  });
}

export function getUnlockedAchievementIds(progress: AchievementProgress): string[] {
  return getAchievementStatuses(progress)
    .filter(({ unlocked }) => unlocked)
    .map(({ achievement }) => achievement.id);
}

export function getAchievementRewards(progress: AchievementProgress): number {
  return getAchievementStatuses(progress)
    .filter(({ unlocked }) => unlocked)
    .reduce((sum, { achievement }) => sum + achievement.reward, 0);
}

export function getAchievement(id: string): Achievement | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.id === id);
}
