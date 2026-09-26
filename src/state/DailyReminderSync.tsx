import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { syncDailyReminders } from '../app/reminders';
import { getLocalDateKey } from '../game/daily';
import { getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from './ProgressProvider';

/**
 * Keeps the scheduled daily reminders in line with the settings and today's
 * result: solving the puzzle drops today's reminder, and coming back on a new
 * day queues the next week again.
 */
export function DailyReminderSync() {
  const { isLoading, progress } = useProgress();
  const [today, setToday] = useState(() => getLocalDateKey(new Date()));
  const { language, reminderEnabled, reminderHour } = progress.settings;
  const todayDone = Boolean(progress.completedDaily[today]);
  const streak = getDailyProgressSummary(
    progress.completedDaily,
    progress.dailyBestTimes,
    today,
  ).currentStreak;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        setToday(getLocalDateKey(new Date()));
      }
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (isLoading) {
      return;
    }
    void syncDailyReminders({
      enabled: reminderEnabled,
      hour: reminderHour,
      language,
      streak,
      todayDone,
    });
  }, [isLoading, language, reminderEnabled, reminderHour, streak, today, todayDone]);

  return null;
}
