import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { FEATURES } from '../../src/app/features';
import {
  getReminderDates,
  remindersSupported,
  requestReminderPermission,
  syncDailyReminders,
} from '../../src/app/reminders';

const schedule = jest.mocked(Notifications.scheduleNotificationAsync);
const cancelAll = jest.mocked(Notifications.cancelAllScheduledNotificationsAsync);

beforeEach(() => {
  schedule.mockReset().mockResolvedValue('id');
  cancelAll.mockReset().mockResolvedValue(undefined);
});

describe('getReminderDates', () => {
  const morning = new Date(2026, 8, 26, 8, 30);

  it('queues a week of reminders at the chosen hour', () => {
    const dates = getReminderDates(morning, 18, false);

    expect(dates).toHaveLength(7);
    expect(dates[0]).toEqual(new Date(2026, 8, 26, 18, 0));
    expect(dates[6]).toEqual(new Date(2026, 9, 2, 18, 0));
  });

  it('skips today once the puzzle is solved or the hour has passed', () => {
    expect(getReminderDates(morning, 18, true)[0]).toEqual(new Date(2026, 8, 27, 18, 0));
    expect(getReminderDates(morning, 8, false)[0]).toEqual(new Date(2026, 8, 27, 8, 0));
  });
});

describe('syncDailyReminders', () => {
  const originalOs = Platform.OS;
  const originalFlag = FEATURES.dailyReminders;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    FEATURES.dailyReminders = true;
  });

  afterAll(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    FEATURES.dailyReminders = originalFlag;
  });

  it('stays silent while the feature is switched off', async () => {
    FEATURES.dailyReminders = false;

    expect(remindersSupported()).toBe(false);
    expect(await requestReminderPermission()).toBe(false);
    await syncDailyReminders({
      enabled: true,
      hour: 18,
      language: 'fr',
      streak: 0,
      todayDone: false,
    });

    expect(cancelAll).not.toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });

  it('replaces the queue and mentions the streak on the day that can still save it', async () => {
    await syncDailyReminders(
      { enabled: true, hour: 18, language: 'fr', streak: 4, todayDone: false },
      new Date(2026, 8, 26, 8, 30),
    );

    expect(cancelAll).toHaveBeenCalled();
    expect(schedule).toHaveBeenCalledTimes(7);
    expect(schedule.mock.calls[0]![0].content.body).toBe(
      'Série de 4 jours en jeu : relie les rails avant minuit !',
    );
    expect(schedule.mock.calls[1]![0].content.body).toBe(
      'Un nouveau trajet est prêt. Garde ta série en vie !',
    );
  });

  const bodies = () => schedule.mock.calls.map(([request]) => request.content.body);
  const STREAK = 'Série de 4 jours en jeu : relie les rails avant minuit !';

  it('mentions the streak tomorrow once today’s puzzle is solved', async () => {
    await syncDailyReminders(
      { enabled: true, hour: 18, language: 'fr', streak: 4, todayDone: true },
      new Date(2026, 8, 26, 8, 30),
    );

    expect(schedule.mock.calls[0]![0].trigger).toMatchObject({ date: new Date(2026, 8, 27, 18) });
    expect(bodies().map((body) => body === STREAK)).toEqual([
      true,
      ...Array.from({ length: bodies().length - 1 }, () => false),
    ]);
  });

  it('does not promise a streak that today’s missed puzzle will have ended', async () => {
    // Too late for today's reminder: the next one rings tomorrow, once the streak is lost.
    await syncDailyReminders(
      { enabled: true, hour: 18, language: 'fr', streak: 4, todayDone: false },
      new Date(2026, 8, 26, 21, 0),
    );

    expect(bodies().length).toBeGreaterThan(0);
    expect(bodies()).not.toContain(STREAK);
  });

  it('runs one sync at a time and drops the plans replaced meanwhile', async () => {
    const log: string[] = [];
    cancelAll.mockImplementation(async () => {
      log.push('clear');
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
    schedule.mockImplementation(async (request) => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      log.push(String((request.trigger as { date: Date }).date.getHours()));
      return 'id';
    });
    const now = new Date(2026, 8, 26, 8, 30);
    const plan = { enabled: true, language: 'fr' as const, streak: 0, todayDone: false };

    await Promise.all([
      syncDailyReminders({ ...plan, hour: 9 }, now),
      syncDailyReminders({ ...plan, hour: 12 }, now),
      syncDailyReminders({ ...plan, hour: 18 }, now),
    ]);

    expect(log.slice(log.lastIndexOf('clear'))).toEqual(['clear', ...Array(7).fill('18')]);
    expect(log).not.toContain('12');
  });

  it('only clears the queue when reminders are off', async () => {
    await syncDailyReminders({
      enabled: false,
      hour: 18,
      language: 'fr',
      streak: 0,
      todayDone: false,
    });

    expect(cancelAll).toHaveBeenCalled();
    expect(schedule).not.toHaveBeenCalled();
  });
});
