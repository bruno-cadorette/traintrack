import type { DailySelection } from '../content/daily';

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(
    day,
  ).padStart(2, '0')}`;
}

export function getLocalDateKey(date: Date = new Date()): string {
  return formatDateKey(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const match = ISO_DATE.exec(value);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth(year, month) &&
    formatDateKey(year, month, day) === value
  );
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

// Civil dates are converted directly to Gregorian day numbers, so DST never
// changes the distance between two local calendar dates.
export function calendarDayNumber(dateKey: string): number {
  if (!isDateKey(dateKey)) {
    throw new Error(`Date invalide : ${dateKey}`);
  }

  const [year, month, day] = dateKey.split('-').map(Number);
  const adjustedYear = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const monthOfYear = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * monthOfYear + 2) / 5) + day - 1;
  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear;
  return era * 146097 + dayOfEra;
}

export function daysBetween(referenceDate: string, date: string): number {
  return calendarDayNumber(date) - calendarDayNumber(referenceDate);
}

export function positiveModulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

export function selectDailyPuzzleId(
  date: string,
  puzzleIds: readonly string[],
  referenceDate: string,
): string {
  if (puzzleIds.length === 0) {
    throw new Error('Le catalogue quotidien est vide.');
  }
  const index = positiveModulo(
    daysBetween(referenceDate, date),
    puzzleIds.length,
  );
  return puzzleIds[index] as string;
}

export function getDailySelection(
  date: Date | string,
  puzzleIds: readonly string[],
  referenceDate: string,
): DailySelection {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  return {
    date: dateKey,
    puzzleId: selectDailyPuzzleId(dateKey, puzzleIds, referenceDate),
  };
}
