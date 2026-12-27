import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { getLocalDateKey } from '../game/daily';

/**
 * Today's local date (`2026-11-06`), read again on every render. The screen is
 * also drawn again at midnight and when the app comes back to the front, so a
 * day that changes while it is open is never missed.
 */
export function useToday(): string {
  const [, refresh] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleMidnight = () => {
      clearTimeout(midnightTimer);
      const now = new Date();
      const nextMidnight = new Date(now);
      nextMidnight.setHours(24, 0, 0, 50);
      midnightTimer = setTimeout(() => {
        refresh();
        scheduleMidnight();
      }, Math.max(1000, nextMidnight.getTime() - now.getTime()));
    };
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active') {
        refresh();
        scheduleMidnight();
      }
    });
    scheduleMidnight();
    return () => {
      subscription.remove();
      clearTimeout(midnightTimer);
    };
  }, []);

  return getLocalDateKey();
}
