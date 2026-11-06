import { useEffect, useRef } from 'react';

import { getLocalDateKey } from '../game/daily';
import { getEarnedTickets } from '../game/wallet';
import { useProgress } from '../state/ProgressProvider';
import { isLeaderboardConfigured, submitScore } from './api';
import { getLeaderboardStats, newPlayerId } from './stats';

/** Waits this long after the last change so a burst of wins sends one update. */
const SEND_DELAY_MS = 2000;

/**
 * Keeps the player's leaderboard record up to date: gives the player an id,
 * starts each day's ticket count, and sends the totals whenever they or the
 * name change. Players without a name are never sent. Renders nothing.
 */
export function LeaderboardSync() {
  const progress = useProgress();
  const lastSentRef = useRef<string | null>(null);
  const { isLoading, setPlayerId, setTicketDay } = progress;
  const document = progress.progress;

  useEffect(() => {
    if (isLoading) {
      return;
    }
    if (!document.playerId) {
      void setPlayerId(newPlayerId());
    }
    const today = getLocalDateKey();
    if (document.ticketDay?.date !== today) {
      void setTicketDay(today, getEarnedTickets(document));
    }
  }, [document, isLoading, setPlayerId, setTicketDay]);

  const name = document.settings.playerName;
  const playerId = document.playerId;
  const day = getLocalDateKey();
  const stats = getLeaderboardStats(document, day);
  const submission =
    !isLoading && playerId && name && isLeaderboardConfigured()
      ? { playerId, name, day, ...stats }
      : null;
  const key = submission ? JSON.stringify(submission) : null;

  useEffect(() => {
    if (!key || key === lastSentRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      lastSentRef.current = key;
      submitScore(JSON.parse(key)).catch(() => {
        // Sent again with the next change; a failed send never retries in a loop.
        if (lastSentRef.current === key) {
          lastSentRef.current = null;
        }
      });
    }, SEND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key]);

  return null;
}
