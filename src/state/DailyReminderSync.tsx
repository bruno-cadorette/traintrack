import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { syncDailyReminders } from '../app/reminders';
import { useToday } from '../app/useToday';
import { getDailyProgressSummary } from '../game/dailyProgress';
import { useProgress } from './ProgressProvider';

/**
 * Keeps the scheduled daily reminders in line with the settings and today's
 * result: solving the puzzle drops today's reminder, and coming back on a new
 * day queues the next week again.
 */
export function DailyReminderSync() {
  const { isLoading, progress } = useProgress();
  const today = useToday();
  // Reminders are queued at absolute times: another UTC offset means another hour.
  const utcOffset = new Date().getTimezoneOffset();
  // Counts returns to the app: the permission may have changed in the phone's settings.
  const [resumes, setResumes] = useState(0);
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
        setResumes((count) => count + 1);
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
  }, [
    isLoading,
    language,
    reminderEnabled,
    reminderHour,
    resumes,
    streak,
    today,
    todayDone,
    utcOffset,
  ]);

  return null;
}
