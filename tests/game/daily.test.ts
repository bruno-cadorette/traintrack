import {
  calendarDayNumber,
  getLocalDateKey,
  isDateKey,
  positiveModulo,
} from '../../src/game/daily';

describe('daily puzzle date helpers', () => {
  it('uses Gregorian calendar dates, including leap years', () => {
    expect(calendarDayNumber('2024-03-01') - calendarDayNumber('2024-02-28')).toBe(2);
    expect(calendarDayNumber('2024-02-29')).toBe(
      calendarDayNumber('2024-02-28') + 1,
    );
  });

  it('validates ISO date keys', () => {
    expect(isDateKey('2024-02-29')).toBe(true);
    expect(isDateKey('2025-02-29')).toBe(false);
    expect(isDateKey('2025-2-09')).toBe(false);
  });

  it('normalizes negative modulo values for dates before the epoch', () => {
    expect(positiveModulo(-1, 3)).toBe(2);
  });

  it('uses the local calendar date', () => {
    const date = new Date(2025, 6, 9, 23, 59, 59);
    expect(getLocalDateKey(date)).toBe('2025-07-09');
  });
});
