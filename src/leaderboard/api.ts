import { LEADERBOARD_URL } from './config';
import { LeaderboardStats } from './stats';

/**
 * Client for the leaderboard server (contract in docs/leaderboard-api.md).
 * The server is a plain key-value store: one record per player id, holding
 * the player's latest name and totals.
 */
export type LeaderboardBoard = 'stars' | 'levels' | 'tickets' | 'day';

export const LEADERBOARD_BOARDS: readonly LeaderboardBoard[] = [
  'stars',
  'levels',
  'tickets',
  'day',
];

export type LeaderboardEntry = {
  playerId: string;
  name: string;
  value: number;
};

export type ScoreSubmission = LeaderboardStats & {
  playerId: string;
  name: string;
  /** The player's local date (`2026-11-06`) that `dayTickets` belongs to. */
  day: string;
};

export type LeaderboardErrorCode = 'not_configured' | 'network' | 'server' | 'bad_response';

export class LeaderboardError extends Error {
  constructor(
    readonly code: LeaderboardErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'LeaderboardError';
  }
}

const TIMEOUT_MS = 10_000;
export const LEADERBOARD_LIMIT = 50;

export function isLeaderboardConfigured(baseUrl: string = LEADERBOARD_URL): boolean {
  return /^https?:\/\/\S+$/.test(baseUrl);
}

async function request(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      throw new LeaderboardError('server', `Le serveur a répondu ${response.status}`);
    }
    return response;
  } catch (error) {
    if (error instanceof LeaderboardError) {
      throw error;
    }
    throw new LeaderboardError('network', 'Serveur du classement injoignable');
  } finally {
    clearTimeout(timer);
  }
}

function baseUrlOrThrow(baseUrl: string): string {
  if (!isLeaderboardConfigured(baseUrl)) {
    throw new LeaderboardError('not_configured', 'Aucun serveur de classement configuré');
  }
  return baseUrl.replace(/\/+$/, '');
}

/** Saves the player's record, replacing the previous one. */
export async function submitScore(
  submission: ScoreSubmission,
  { baseUrl = LEADERBOARD_URL, fetchImpl = fetch } = {},
): Promise<void> {
  const base = baseUrlOrThrow(baseUrl);
  await request(
    `${base}/scores/${encodeURIComponent(submission.playerId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
    },
    fetchImpl,
  );
}

function parseEntries(body: unknown): LeaderboardEntry[] {
  const entries =
    body && typeof body === 'object' ? (body as { entries?: unknown }).entries : undefined;
  if (!Array.isArray(entries)) {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') {
      return [];
    }
    const { playerId, name, value } = entry as Record<string, unknown>;
    if (typeof playerId !== 'string' || typeof name !== 'string' || typeof value !== 'number') {
      return [];
    }
    if (!Number.isFinite(value)) {
      return [];
    }
    // The server is not trusted to sort or to keep names short.
    return [{ playerId, name: name.slice(0, 32), value }];
  }).sort((first, second) => second.value - first.value);
}

/** The top players of one board, best first. `day` is required for the daily board. */
export async function fetchLeaderboard(
  board: LeaderboardBoard,
  day: string,
  { baseUrl = LEADERBOARD_URL, fetchImpl = fetch } = {},
): Promise<LeaderboardEntry[]> {
  const base = baseUrlOrThrow(baseUrl);
  const query = new URLSearchParams({ board, limit: String(LEADERBOARD_LIMIT) });
  if (board === 'day') {
    query.set('day', day);
  }
  const response = await request(`${base}/leaderboard?${query.toString()}`, { method: 'GET' }, fetchImpl);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return parseEntries(body).slice(0, LEADERBOARD_LIMIT);
}
