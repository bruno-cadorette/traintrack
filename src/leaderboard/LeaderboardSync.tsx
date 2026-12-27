import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useToday } from '../app/useToday';
import { useProgress } from '../state/ProgressProvider';
import {
  isLeaderboardConfigured,
  isTemporaryError,
  removeScore,
  ScoreSubmission,
  submitScore,
} from './api';
import { getLeaderboardStats, newPlayerId } from './stats';

/** Waits this long after the last change so a burst of wins sends one update. */
const SEND_DELAY_MS = 2_000;
/** A send that fails is tried again after this long, then after twice as long, and so on. */
const FIRST_RETRY_MS = 15_000;
const LAST_RETRY_MS = 10 * 60_000;

/** What the server should be told, if anything. */
type Message = { score: ScoreSubmission } | { removedPlayerId: string };

/**
 * Keeps the player's leaderboard record up to date: gives the player an id,
 * starts each day's ticket count, and sends the totals whenever they or the
 * name change. Players without a name are never sent; one who gives up their
 * name is taken off the boards. Renders nothing.
 */
export function LeaderboardSync() {
  const {
    beginTicketDay,
    canPersist,
    isLoading,
    markLeaderboardRemoved,
    progress: document,
    setPlayerId,
  } = useProgress();
  const today = useToday();
  // Without a save, the id would be a new one at each start of the game, and
  // each would leave its own record on the server.
  const isReady = !isLoading && canPersist;

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (!document.playerId) {
      void setPlayerId(newPlayerId());
    }
    if (document.ticketDay?.date !== today) {
      void beginTicketDay();
    }
  }, [beginTicketDay, document, isReady, setPlayerId, today]);

  const name = document.settings.playerName;
  const { leaderboardRemoval, playerId } = document;
  let message: Message | null = null;
  if (isReady && playerId && isLeaderboardConfigured()) {
    if (name) {
      message = {
        score: { playerId, name, day: today, ...getLeaderboardStats(document, today) },
      };
    } else if (leaderboardRemoval) {
      message = { removedPlayerId: playerId };
    }
  }
  const key = message ? JSON.stringify(message) : null;

  /** The last message the server took, or refused for good. */
  const settledKeyRef = useRef<string | null>(null);
  /** The send under way, if any; it never fails. */
  const sendingRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    if (!key || key === settledKeyRef.current) {
      return undefined;
    }
    const current = JSON.parse(key) as Message;
    let replaced = false;
    let retrying = false;
    let retryDelay = FIRST_RETRY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const deliver = async () => {
      try {
        if ('score' in current) {
          await submitScore(current.score);
        } else {
          await removeScore(current.removedPlayerId);
          void markLeaderboardRemoved();
        }
        settledKeyRef.current = key;
      } catch (error) {
        if (!isTemporaryError(error)) {
          settledKeyRef.current = key;
        } else if (!replaced) {
          retrying = true;
          timer = setTimeout(() => void send(), retryDelay);
          retryDelay = Math.min(LAST_RETRY_MS, retryDelay * 2);
        }
      }
    };
    const send = async () => {
      clearTimeout(timer);
      retrying = false;
      // One send at a time, or an older one could land last. Whatever changed
      // while waiting has replaced this message with the newest one.
      await sendingRef.current;
      if (!replaced && settledKeyRef.current !== key) {
        sendingRef.current = deliver();
      }
    };

    timer = setTimeout(() => void send(), SEND_DELAY_MS);
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active' && retrying) {
        retryDelay = FIRST_RETRY_MS;
        void send();
      }
    });
    return () => {
      replaced = true;
      clearTimeout(timer);
      subscription.remove();
    };
  }, [key, markLeaderboardRemoved]);

  return null;
}
