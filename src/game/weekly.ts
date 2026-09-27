import { calendarDayNumber, formatDateKey, getLocalDateKey, isDateKey } from './daily';

/**
 * Weeks run Monday to Sunday and are keyed the ISO way, `2026-W39`: the week
 * belongs to the year of its Thursday, so the key is the same for everyone.
 */
const WEEK_KEY = /^(\d{4})-W(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function utcDay(dateKey: string): number {
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number];
  return Date.UTC(year, month - 1, day);
}

function dateKeyOfUtc(ms: number): string {
  const date = new Date(ms);
  return formatDateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Monday 0 … Sunday 6. */
export function isoWeekdayIndex(dateKey: string): number {
  return (new Date(utcDay(dateKey)).getUTCDay() + 6) % 7;
}

function formatWeekKey(year: number, week: number): string {
  return `${String(year).padStart(4, '0')}-W${String(week).padStart(2, '0')}`;
}

export function getWeekKey(date: Date | string = new Date()): string {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  if (!isDateKey(dateKey)) {
    throw new Error(`Date invalide : ${dateKey}`);
  }
  const thursday = utcDay(dateKey) + (3 - isoWeekdayIndex(dateKey)) * DAY_MS;
  const year = new Date(thursday).getUTCFullYear();
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7);
  return formatWeekKey(year, week);
}

/** The Monday a week key starts on, or undefined for a week that does not exist. */
export function getWeekMonday(weekKey: string): string | undefined {
  const match = WEEK_KEY.exec(weekKey);
  if (!match) {
    return undefined;
  }
  const year = Number(match[1]);
  const week = Number(match[2]);
  if (week < 1 || week > 53) {
    return undefined;
  }
  // 4 January always falls in week 1.
  const january4 = formatDateKey(year, 1, 4);
  const monday = dateKeyOfUtc(
    utcDay(january4) + (-isoWeekdayIndex(january4) + (week - 1) * 7) * DAY_MS,
  );
  // Years with 52 weeks have no week 53: its Monday belongs to next year's week 1.
  return getWeekKey(monday) === weekKey ? monday : undefined;
}

export function isWeekKey(value: unknown): value is string {
  return typeof value === 'string' && getWeekMonday(value) !== undefined;
}

/** Week number shown to players, 1 to 53. */
export function getWeekNumber(weekKey: string): number {
  return Number(WEEK_KEY.exec(weekKey)?.[2] ?? 0);
}

/** Weeks since a fixed Monday, to rotate board sizes and grounds across years. */
export function weekSequenceNumber(weekKey: string): number {
  const monday = getWeekMonday(weekKey);
  if (!monday) {
    throw new Error(`Semaine invalide : ${weekKey}`);
  }
  return Math.floor(calendarDayNumber(monday) / 7);
}

/** Days left to play this week's challenge, today included: 7 on Monday, 1 on Sunday. */
export function daysLeftInWeek(date: Date | string = new Date()): number {
  const dateKey = typeof date === 'string' ? date : getLocalDateKey(date);
  return 7 - isoWeekdayIndex(dateKey);
}
