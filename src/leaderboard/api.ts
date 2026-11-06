import { LEADERBOARD_URL } from './config';
import { LeaderboardStats } from './stats';

/**
 * Client for the leaderboard server, a PocketBase instance used as a plain
 * key-value store through its default records API (setup in
 * docs/leaderboard-api.md): one record per player, holding the player's
 * latest name and totals.
 */
export type LeaderboardBoard = 'stars' | 'levels' | 'tickets' | 'day';

export const LEADERBOARD_BOARDS: readonly LeaderboardBoard[] = [
  'stars',
  'levels',
  'tickets',
  'day',
];

export type LeaderboardEntry = {
  /** The PocketBase record id: `scoreRecordId` of the player's id. */
  recordId: string;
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
    /** The HTTP status, for `server` errors. */
    readonly status?: number,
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
      throw new LeaderboardError(
        'server',
        `Le serveur a répondu ${response.status}`,
        response.status,
      );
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

/** Records live in this PocketBase collection. */
export const SCORES_COLLECTION = 'scores';
const RANKED_FIELD: Record<LeaderboardBoard, keyof LeaderboardStats> = {
  stars: 'stars',
  levels: 'levels',
  tickets: 'tickets',
  day: 'dayTickets',
};

/**
 * The player's PocketBase record id: PocketBase ids are 15 lowercase letters
 * and digits, so the first 15 characters of the (random) player id. Knowing
 * it lets the game update its own record without looking it up first.
 */
export function scoreRecordId(playerId: string): string {
  return playerId.slice(0, 15);
}

function recordsUrl(base: string): string {
  return `${base}/api/collections/${SCORES_COLLECTION}/records`;
}

/**
 * Saves the player's record, replacing the previous values: updates it, or
 * creates it under its fixed id the first time.
 */
export async function submitScore(
  submission: ScoreSubmission,
  { baseUrl = LEADERBOARD_URL, fetchImpl = fetch } = {},
): Promise<void> {
  const base = baseUrlOrThrow(baseUrl);
  const { playerId, ...fields } = submission;
  const id = scoreRecordId(playerId);
  // Only the collection's own fields: the player is known by the record id.
  const init = {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  };
  try {
    await request(`${recordsUrl(base)}/${id}`, { ...init, method: 'PATCH' }, fetchImpl);
  } catch (error) {
    // PocketBase answers 404 for a record that does not exist yet.
    if (!(error instanceof LeaderboardError) || error.status !== 404) {
      throw error;
    }
    await request(
      recordsUrl(base),
      { ...init, method: 'POST', body: JSON.stringify({ id, ...fields }) },
      fetchImpl,
    );
  }
}

function parseEntries(body: unknown, field: keyof LeaderboardStats): LeaderboardEntry[] {
  const items =
    body && typeof body === 'object' ? (body as { items?: unknown }).items : undefined;
  if (!Array.isArray(items)) {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return items
    .flatMap((item) => {
      if (!item || typeof item !== 'object') {
        return [];
      }
      const record = item as Record<string, unknown>;
      const { id, name } = record;
      const value = record[field];
      if (
        typeof id !== 'string' ||
        typeof name !== 'string' ||
        !name ||
        typeof value !== 'number' ||
        !Number.isFinite(value)
      ) {
        return [];
      }
      // The server is not trusted to sort or to keep names short.
      return [{ recordId: id, name: name.slice(0, 32), value }];
    })
    .sort((first, second) => second.value - first.value);
}

/** The top players of one board, best first. `day` is required for the daily board. */
export async function fetchLeaderboard(
  board: LeaderboardBoard,
  day: string,
  { baseUrl = LEADERBOARD_URL, fetchImpl = fetch } = {},
): Promise<LeaderboardEntry[]> {
  const base = baseUrlOrThrow(baseUrl);
  const field = RANKED_FIELD[board];
  const query = new URLSearchParams({
    sort: `-${field}`,
    perPage: String(LEADERBOARD_LIMIT),
    skipTotal: '1',
    fields: `id,name,${field}`,
  });
  if (board === 'day') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      throw new LeaderboardError('bad_response', `Date invalide : ${day}`);
    }
    query.set('filter', `(day='${day}')`);
  }
  const response = await request(`${recordsUrl(base)}?${query.toString()}`, { method: 'GET' }, fetchImpl);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return parseEntries(body, field).slice(0, LEADERBOARD_LIMIT);
}
