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
  schedule.mockClear();
  cancelAll.mockClear();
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

  it('replaces the queue and mentions the streak in the next reminder', async () => {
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
