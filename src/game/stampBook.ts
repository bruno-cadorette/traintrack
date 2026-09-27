import type { TranslationKey, TranslationValues } from '../app/locale';
import {
  CAMPAIGN_LEVELS,
  CAMPAIGN_LEVELS_PER_ZONE,
  CAMPAIGN_ZONE_COUNT,
} from '../content/campaignLevels';
import type { ProgressDocument } from '../storage/progressStorage';
import { calendarDayNumber, isDateKey } from './daily';
import { getBestStreak } from './stats';

/** Daily puzzles to solve in one calendar month for that month's stamp. */
export const MONTH_STAMP_TARGET = 10;

/** Streak lengths, in days, that each earn a stamp. */
export const STREAK_STAMP_DAYS = [7, 30, 100] as const;

/** Zone names, in the same order as the campaign map (checked by the tests). */
export const STAMP_ZONE_NAME_KEYS: readonly TranslationKey[] = [
  'campaignZoneMeadow',
  'campaignZoneForest',
  'campaignZoneDesert',
  'campaignZoneGlacier',
  'campaignZoneCity',
];

export type StampKind = 'zone' | 'zoneGold' | 'month' | 'streak';

type StampBase = {
  id: string;
  /** Main words printed on the stamp, and the small line above them. */
  labelKey: TranslationKey;
  captionKey: TranslationKey;
  labelValues: TranslationValues;
  earned: boolean;
  /** Day the stamp was earned (YYYY-MM-DD), when the save can tell. */
  date: string | null;
  /** How to earn it, shown under the empty outline while it is locked. */
  hintKey: TranslationKey;
  hintValues: TranslationValues;
  /** Progress towards the stamp, capped at the target. */
  current: number;
  target: number;
};

export type Stamp = StampBase &
  (
    | { kind: 'zone'; zoneIndex: number }
    | { kind: 'zoneGold'; zoneIndex: number }
    | { kind: 'month'; /** YYYY-MM */ month: string }
    | { kind: 'streak'; days: number }
  );

type StampProgress = Pick<
  ProgressDocument,
  'completedCampaignIds' | 'campaignStars' | 'completedDaily'
>;

function zoneStamps(progress: StampProgress): Stamp[] {
  const completed = new Set(progress.completedCampaignIds);
  return Array.from({ length: CAMPAIGN_ZONE_COUNT }, (_, zoneIndex) => {
    const ids = CAMPAIGN_LEVELS.slice(
      zoneIndex * CAMPAIGN_LEVELS_PER_ZONE,
      (zoneIndex + 1) * CAMPAIGN_LEVELS_PER_ZONE,
    ).map(({ id }) => id);
    const done = ids.filter((id) => completed.has(id)).length;
    const perfect = ids.filter(
      (id) => completed.has(id) && progress.campaignStars[id] === 3,
    ).length;
    const total = ids.length;
    const labelKey = STAMP_ZONE_NAME_KEYS[zoneIndex]!;
    const labelValues = { zone: zoneIndex + 1 };
    // The campaign keeps no finishing dates, so zone stamps are undated.
    return [
      {
        id: `zone-${zoneIndex + 1}`,
        kind: 'zone' as const,
        zoneIndex,
        labelKey,
        captionKey: 'stampZoneCaption' as const,
        labelValues,
        earned: total > 0 && done === total,
        date: null,
        hintKey: 'stampZoneHint' as const,
        hintValues: { count: done, total },
        current: done,
        target: total,
      },
      {
        id: `zone-${zoneIndex + 1}-gold`,
        kind: 'zoneGold' as const,
        zoneIndex,
        labelKey,
        captionKey: 'stampGoldCaption' as const,
        labelValues,
        earned: total > 0 && perfect === total,
        date: null,
        hintKey: 'stampGoldHint' as const,
        hintValues: { count: perfect, total },
        current: perfect,
        target: total,
      },
    ];
  }).flat();
}

/** Solved daily dates, valid and in calendar order (the same days the streaks count). */
function solvedDays(completedDaily: Record<string, string>): string[] {
  return Object.keys(completedDaily).filter(isDateKey).sort();
}

/**
 * One stamp per month with enough daily puzzles solved, dated the day the
 * target was reached. The current month is always shown, as a stamp still to
 * earn if it is not there yet.
 */
function monthStamps(progress: StampProgress, today: string): Stamp[] {
  const byMonth = new Map<string, string[]>();
  solvedDays(progress.completedDaily).forEach((date) => {
    const month = date.slice(0, 7);
    byMonth.set(month, [...(byMonth.get(month) ?? []), date]);
  });
  const currentMonth = isDateKey(today) ? today.slice(0, 7) : null;
  if (currentMonth && !byMonth.has(currentMonth)) {
    byMonth.set(currentMonth, []);
  }

  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([month, dates]) => dates.length >= MONTH_STAMP_TARGET || month === currentMonth)
    .map(([month, dates]) => {
      const earned = dates.length >= MONTH_STAMP_TARGET;
      return {
        id: `month-${month}`,
        kind: 'month' as const,
        month,
        labelKey: 'stampMonthLabel' as const,
        captionKey: 'stampMonthCaption' as const,
        labelValues: { count: dates.length },
        earned,
        date: earned ? dates[MONTH_STAMP_TARGET - 1]! : null,
        hintKey: 'stampMonthHint' as const,
        hintValues: { count: Math.min(dates.length, MONTH_STAMP_TARGET), total: MONTH_STAMP_TARGET },
        current: Math.min(dates.length, MONTH_STAMP_TARGET),
        target: MONTH_STAMP_TARGET,
      };
    });
}

/** First day on which a run of consecutive solved days reached each length. */
export function getStreakMilestoneDates(
  completedDaily: Record<string, string>,
  lengths: readonly number[],
): Record<number, string | null> {
  const reached: Record<number, string | null> = Object.fromEntries(
    lengths.map((length) => [length, null]),
  );
  let run = 0;
  let previous: number | null = null;
  solvedDays(completedDaily).forEach((date) => {
    const day = calendarDayNumber(date);
    run = previous !== null && day === previous + 1 ? run + 1 : 1;
    previous = day;
    lengths.forEach((length) => {
      if (run === length && reached[length] === null) {
        reached[length] = date;
      }
    });
  });
  return reached;
}

function streakStamps(progress: StampProgress): Stamp[] {
  const best = getBestStreak(progress.completedDaily);
  const dates = getStreakMilestoneDates(progress.completedDaily, STREAK_STAMP_DAYS);
  return STREAK_STAMP_DAYS.map((days) => ({
    id: `streak-${days}`,
    kind: 'streak' as const,
    days,
    labelKey: 'stampStreakLabel' as const,
    captionKey: 'stampStreakCaption' as const,
    labelValues: { days },
    earned: best >= days,
    date: dates[days] ?? null,
    hintKey: 'stampStreakHint' as const,
    hintValues: { days, best },
    current: Math.min(best, days),
    target: days,
  }));
}

/**
 * Every stamp of the travel book, earned or not, derived from the saved
 * progress alone: campaign zones (plain and gold), streaks, then months.
 */
export function getStamps(progress: StampProgress, today: string): Stamp[] {
  return [...zoneStamps(progress), ...streakStamps(progress), ...monthStamps(progress, today)];
}

/**
 * Slight hand-stamped tilt and offset, fixed per stamp so the page looks the
 * same every time it is opened. Never quite straight.
 */
export function getStampTilt(id: string): { angle: number; dx: number; dy: number } {
  // FNV-1a hash of the id.
  let hash = 0x811c9dc5;
  for (let index = 0; index < id.length; index += 1) {
    hash ^= id.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const sign = hash & 1 ? 1 : -1;
  const angle = sign * (4 + ((hash >>> 1) % 9));
  const dx = ((hash >>> 5) % 9) - 4;
  const dy = ((hash >>> 9) % 7) - 3;
  return { angle, dx, dy };
}
