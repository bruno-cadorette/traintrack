import type { AppLanguage } from '../app/locale';
import { formatDateKey, isDateKey } from './daily';

export type DailyProgressDayStatus = 'completed' | 'missed' | 'today';

export type DailyProgressDay = {
  date: string;
  weekdayIndex: number;
  status: DailyProgressDayStatus;
  isToday: boolean;
};

export type DailyProgressSummary = {
  days: DailyProgressDay[];
  currentStreak: number;
  bestTimeMs: number | null;
};

/**
 * Older versions recorded 0 when the phone's clock was set back during a game.
 * The solve counts, but its time is unknown: it is no record, and any measured
 * time replaces it.
 */
export function isRealTime(durationMs: number): boolean {
  return Number.isFinite(durationMs) && durationMs > 0;
}

/** The better of a recorded time, if any, and a new one. */
export function betterTime(previousMs: number | undefined, durationMs: number): number {
  return previousMs !== undefined && isRealTime(previousMs)
    ? Math.min(previousMs, durationMs)
    : durationMs;
}

export function updateDailyBestTime(
  dailyBestTimes: Record<string, number>,
  date: string,
  durationMs: number,
): Record<string, number> {
  if (!isDateKey(date) || !Number.isFinite(durationMs) || durationMs < 0) {
    return dailyBestTimes;
  }

  const best = betterTime(dailyBestTimes[date], durationMs);
  return best === dailyBestTimes[date] ? dailyBestTimes : { ...dailyBestTimes, [date]: best };
}

export function shiftDateKey(dateKey: string, offset: number): string {
  if (!isDateKey(dateKey) || !Number.isInteger(offset)) {
    throw new Error(`Date ou décalage invalide : ${dateKey}, ${offset}`);
  }

  const [year, month, day] = dateKey.split('-').map(Number);
  const shiftedDate = new Date(0);
  shiftedDate.setUTCHours(0, 0, 0, 0);
  shiftedDate.setUTCFullYear(year, month - 1, day + offset);
  return formatDateKey(
    shiftedDate.getUTCFullYear(),
    shiftedDate.getUTCMonth() + 1,
    shiftedDate.getUTCDate(),
  );
}

function getWeekdayIndex(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCDay();
}

export function getDailyProgressSummary(
  completedDaily: Record<string, string>,
  dailyBestTimes: Record<string, number>,
  today: string,
): DailyProgressSummary {
  if (!isDateKey(today)) {
    throw new Error(`Date quotidienne invalide : ${today}`);
  }

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = shiftDateKey(today, index - 6);
    const completed = Boolean(completedDaily[date]);
    return {
      date,
      weekdayIndex: getWeekdayIndex(date),
      isToday: date === today,
      status: completed
        ? ('completed' as const)
        : date === today
          ? ('today' as const)
          : ('missed' as const),
    };
  });

  let currentStreak = 0;
  let streakDate = completedDaily[today] ? today : shiftDateKey(today, -1);
  while (completedDaily[streakDate]) {
    currentStreak += 1;
    streakDate = shiftDateKey(streakDate, -1);
  }

  const bestTimeMs = Object.entries(dailyBestTimes).reduce<number | null>(
    (best, [date, durationMs]) => {
      if (!completedDaily[date] || !isRealTime(durationMs)) {
        return best;
      }
      return best === null ? durationMs : Math.min(best, durationMs);
    },
    null,
  );

  return { days, currentStreak, bestTimeMs };
}

export function formatDailyTime(durationMs: number): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const paddedMinutes = String(minutes).padStart(2, '0');
  const paddedSeconds = String(seconds).padStart(2, '0');

  return hours > 0
    ? `${hours}:${paddedMinutes}:${paddedSeconds}`
    : `${paddedMinutes}:${paddedSeconds}`;
}

/** Spelled-out duration for result messages, such as "1 min 5 s". */
export function formatDuration(durationMs: number, language: AppLanguage): string {
  const totalSeconds = Math.floor(Math.max(0, durationMs) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const units =
    language === 'en'
      ? { hours: 'hr', minutes: 'min', seconds: 'sec' }
      : { hours: 'h', minutes: 'min', seconds: 's' };

  if (hours > 0) {
    return `${hours} ${units.hours} ${minutes} ${units.minutes} ${seconds} ${units.seconds}`;
  }
  return minutes > 0
    ? `${minutes} ${units.minutes} ${seconds} ${units.seconds}`
    : `${seconds} ${units.seconds}`;
}
