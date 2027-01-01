import { AppLanguage } from './locale';

/** "1 janvier", or "1 janvier 2027" with the year, from a day such as 2027-01-01. */
export function formatDay(dateKey: string, language: AppLanguage, withYear = false): string {
  const [year, month, day] = dateKey.split('-').map(Number) as [number, number, number];
  try {
    return new Date(year, month - 1, day).toLocaleDateString(language === 'fr' ? 'fr-CA' : 'en-CA', {
      day: 'numeric',
      month: 'long',
      year: withYear ? 'numeric' : undefined,
    });
  } catch {
    return dateKey;
  }
}
