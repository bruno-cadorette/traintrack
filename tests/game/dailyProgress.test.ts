import {
  formatDailyTime,
  getDailyProgressSummary,
  shiftDateKey,
  updateDailyBestTime,
} from '../../src/game/dailyProgress';

describe('daily progress summary', () => {
  it('shows completion for the last seven calendar days and the all-time record', () => {
    const summary = getDailyProgressSummary(
      {
        '2024-12-31': 'daily-2024-12-31',
        '2025-01-01': 'daily-2025-01-01',
        '2025-01-04': 'daily-2025-01-04',
      },
      {
        '2024-12-31': 5000,
        '2025-01-01': 7000,
        '2025-01-02': 1000,
        '2025-01-04': 6000,
      },
      '2025-01-04',
    );

    expect(summary.days.map(({ date }) => date)).toEqual([
      '2024-12-29',
      '2024-12-30',
      '2024-12-31',
      '2025-01-01',
      '2025-01-02',
      '2025-01-03',
      '2025-01-04',
    ]);
    expect(summary.days.map(({ status }) => status)).toEqual([
      'missed',
      'missed',
      'completed',
      'completed',
      'missed',
      'missed',
      'completed',
    ]);
    expect(summary.days[6]?.isToday).toBe(true);
    expect(summary.currentStreak).toBe(1);
    expect(summary.bestTimeMs).toBe(5000);
  });

  it('keeps yesterday’s streak active until today ends', () => {
    const summary = getDailyProgressSummary(
      {
        '2025-01-01': 'daily-2025-01-01',
        '2025-01-02': 'daily-2025-01-02',
        '2025-01-03': 'daily-2025-01-03',
      },
      {
        '2025-01-01': 5000,
        '2025-01-02': 6000,
        '2025-01-03': 7000,
      },
      '2025-01-04',
    );

    expect(summary.currentStreak).toBe(3);
    expect(summary.days[6]?.status).toBe('today');
    expect(summary.bestTimeMs).toBe(5000);
  });

  it('shifts civil dates across leap days and formats daily records', () => {
    expect(shiftDateKey('2024-03-01', -1)).toBe('2024-02-29');
    expect(shiftDateKey('2025-01-01', -1)).toBe('2024-12-31');
    expect(formatDailyTime(65000)).toBe('01:05');
    expect(formatDailyTime(3665000)).toBe('1:01:05');
  });

  it('keeps the fastest result for each completed daily puzzle', () => {
    const existing = { '2025-01-01': 45000 };

    expect(updateDailyBestTime(existing, '2025-01-01', 50000)).toBe(existing);
    expect(updateDailyBestTime(existing, '2025-01-01', 30000)).toEqual({
      '2025-01-01': 30000,
    });
  });
});
