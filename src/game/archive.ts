import type { ProgressDocument } from '../storage/progressStorage';
import { calendarDayNumber, formatDateKey, isDateKey, positiveModulo } from './daily';

/** First date the archive offers; every daily puzzle is generated from its date. */
export const DAILY_ARCHIVE_START = '2025-01-01';

export type ArchiveDayStatus =
  | 'unavailable'
  | 'today'
  | 'solved'
  | 'solvedLater'
  | 'inProgress'
  | 'open';

export type ArchiveDay = {
  date: string;
  day: number;
  status: ArchiveDayStatus;
};

export type ArchiveMonth = {
  year: number;
  month: number;
  /** Sunday-first weeks; null pads the days outside the month. */
  weeks: (ArchiveDay | null)[][];
  solvedCount: number;
  playableCount: number;
};

type ArchiveProgress = Pick<
  ProgressDocument,
  'completedDaily' | 'archiveBestTimes' | 'archiveDraft' | 'dailyDraft'
>;

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Archive solves, without the days already paid as a daily puzzle. */
export function countArchiveSolves(
  progress: Pick<ProgressDocument, 'completedDaily' | 'dailyBestTimes' | 'archiveBestTimes'>,
): number {
  return Object.keys(progress.archiveBestTimes).filter(
    (date) => !progress.completedDaily[date] || progress.dailyBestTimes[date] === undefined,
  ).length;
}

export function getArchiveDayStatus(
  date: string,
  today: string,
  progress: ArchiveProgress,
): ArchiveDayStatus {
  if (!isDateKey(date) || date > today || date < DAILY_ARCHIVE_START) {
    return 'unavailable';
  }
  if (progress.completedDaily[date]) {
    return 'solved';
  }
  if (progress.archiveBestTimes[date] !== undefined) {
    return 'solvedLater';
  }
  if (date === today) {
    return 'today';
  }
  return progress.archiveDraft?.date === date && !progress.archiveDraft.untouched
    ? 'inProgress'
    : 'open';
}

export function getArchiveMonth(
  year: number,
  month: number,
  today: string,
  progress: ArchiveProgress,
): ArchiveMonth {
  const firstDate = formatDateKey(year, month, 1);
  // Day number 0 of calendarDayNumber falls on a Wednesday (March 1st, year 0).
  const leadingBlanks = positiveModulo(calendarDayNumber(firstDate) + 3, 7);
  const cells: (ArchiveDay | null)[] = Array.from({ length: leadingBlanks }, () => null);
  let solvedCount = 0;
  let playableCount = 0;
  for (let day = 1; day <= daysInMonth(year, month); day += 1) {
    const date = formatDateKey(year, month, day);
    const status = getArchiveDayStatus(date, today, progress);
    if (status !== 'unavailable') {
      playableCount += 1;
    }
    if (status === 'solved' || status === 'solvedLater') {
      solvedCount += 1;
    }
    cells.push({ date, day, status });
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const weeks = Array.from({ length: cells.length / 7 }, (_, week) =>
    cells.slice(week * 7, week * 7 + 7),
  );
  return { year, month, weeks, solvedCount, playableCount };
}

export function shiftMonth(
  year: number,
  month: number,
  offset: number,
): { year: number; month: number } {
  const index = year * 12 + (month - 1) + offset;
  return { year: Math.floor(index / 12), month: positiveModulo(index, 12) + 1 };
}
