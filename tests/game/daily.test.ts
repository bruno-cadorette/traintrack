import {
  calendarDayNumber,
  daysBetween,
  getLocalDateKey,
  selectDailyPuzzleId,
} from '../../src/game/daily';

describe('daily puzzle selection', () => {
  const ids = ['one', 'two', 'three'];

  it('cycles deterministically from the reference date', () => {
    expect(selectDailyPuzzleId('2025-01-01', ids, '2025-01-01')).toBe('one');
    expect(selectDailyPuzzleId('2025-01-02', ids, '2025-01-01')).toBe('two');
    expect(selectDailyPuzzleId('2025-01-04', ids, '2025-01-01')).toBe('one');
  });

  it('handles dates before the reference and leap years', () => {
    expect(daysBetween('2025-01-01', '2024-12-31')).toBe(-1);
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(calendarDayNumber('2024-02-29')).toBe(
      calendarDayNumber('2024-02-28') + 1,
    );
  });

  it('uses the local calendar date', () => {
    const date = new Date(2025, 6, 9, 23, 59, 59);
    expect(getLocalDateKey(date)).toBe('2025-07-09');
  });
});
