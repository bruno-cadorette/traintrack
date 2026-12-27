import type * as NotificationsModule from 'expo-notifications';
import { Platform } from 'react-native';

import { FEATURES } from './features';
import { AppLanguage, t } from './locale';

export const REMINDER_CHANNEL_ID = 'daily-reminder';
/** Reminders queued ahead, so they keep coming for a week without opening the app. */
const REMINDER_DAYS_AHEAD = 7;

export function remindersSupported(): boolean {
  return FEATURES.dailyReminders && (Platform.OS === 'android' || Platform.OS === 'ios');
}

/**
 * Loaded on first use only: merely importing expo-notifications raises an
 * error in Expo Go, so it must stay out of the bundle's startup path.
 */
function loadNotifications(): typeof NotificationsModule {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-notifications') as typeof NotificationsModule;
}

/**
 * Local times of the upcoming reminders: one per day at `hour`, skipping today
 * when its puzzle is already solved or the hour has passed.
 */
export function getReminderDates(
  now: Date,
  hour: number,
  todayDone: boolean,
  days = REMINDER_DAYS_AHEAD,
): Date[] {
  const dates: Date[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, 0, 0, 0);
    if (offset === 0 && (todayDone || date.getTime() <= now.getTime())) {
      continue;
    }
    dates.push(date);
  }
  return dates;
}

/** Asks for notification permission when needed; false if the player refused. */
export async function requestReminderPermission(): Promise<boolean> {
  if (!remindersSupported()) {
    return false;
  }
  try {
    const Notifications = loadNotifications();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) {
      return true;
    }
    if (!current.canAskAgain) {
      return false;
    }
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export type ReminderPlan = {
  enabled: boolean;
  hour: number;
  language: AppLanguage;
  todayDone: boolean;
  /** Current daily streak, mentioned on the last day that can still save it. */
  streak: number;
};

/** Number of syncs asked for so far, and the end of the last one queued. */
let latestSync = 0;
let syncQueue: Promise<void> = Promise.resolve();

/**
 * Replaces every scheduled reminder with the plan's upcoming ones. Syncs run one
 * at a time, so one never clears the queue while another is still filling it,
 * and a plan that a newer one has replaced is skipped.
 */
export function syncDailyReminders(plan: ReminderPlan, now = new Date()): Promise<void> {
  latestSync += 1;
  const sync = latestSync;
  syncQueue = syncQueue.then(async () => {
    if (sync === latestSync) {
      await replaceReminders(plan, now);
    }
  });
  return syncQueue;
}

async function replaceReminders(plan: ReminderPlan, now: Date): Promise<void> {
  if (!remindersSupported()) {
    return;
  }
  try {
    const Notifications = loadNotifications();
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (!plan.enabled || !(await Notifications.getPermissionsAsync()).granted) {
      return;
    }
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
        name: t(plan.language, 'reminder'),
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const dates = getReminderDates(now, plan.hour, plan.todayDone);
    // The last day that can still save the streak: tomorrow once today is solved, else today.
    const lastChance = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + (plan.todayDone ? 1 : 0),
    ).toDateString();
    await Promise.all(
      dates.map((date) =>
        Notifications.scheduleNotificationAsync({
          content: {
            title: t(plan.language, 'reminderTitle'),
            body:
              plan.streak > 0 && date.toDateString() === lastChance
                ? t(plan.language, 'reminderStreakBody', { streak: plan.streak })
                : t(plan.language, 'reminderBody'),
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date,
            channelId: REMINDER_CHANNEL_ID,
          },
        }),
      ),
    );
  } catch {
    // A reminder is a convenience: failing to schedule it must never break the game.
  }
}
