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

export type LeaderboardErrorCode =
  | 'not_configured'
  | 'network'
  | 'server'
  | 'bad_response'
  /** The record changed between reading and writing it: read it again. */
  | 'conflict';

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

/** True when the same request may work later; false when the server refused it for good. */
export function isTemporaryError(error: unknown): boolean {
  if (!(error instanceof LeaderboardError) || error.code === 'not_configured') {
    return false;
  }
  if (error.code !== 'server') {
    return true;
  }
  const status = error.status ?? 0;
  return status === 408 || status === 429 || status >= 500;
}

type RequestOptions = {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  /** Gives up the request, when nobody waits for its answer any more. */
  signal?: AbortSignal;
};

const TIMEOUT_MS = 10_000;
export const LEADERBOARD_LIMIT = 50;

export function isLeaderboardConfigured(baseUrl: string = LEADERBOARD_URL): boolean {
  return /^https?:\/\/\S+$/.test(baseUrl);
}

/** Sends one request and reads its answer; the time limit covers both the headers and `read`. */
async function request<T>(
  url: string,
  init: RequestInit,
  { fetchImpl = fetch, signal }: RequestOptions,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let giveUp: () => void = () => undefined;
  // Raced, not only aborted: a body being read may ignore the abort.
  const givenUp = new Promise<never>((_resolve, reject) => {
    giveUp = () => {
      controller.abort();
      reject(new LeaderboardError('network', 'Serveur du classement injoignable'));
    };
  });
  const timer = setTimeout(giveUp, TIMEOUT_MS);
  signal?.addEventListener('abort', giveUp);
  const exchange = async () => {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    if (!response.ok) {
      throw new LeaderboardError(
        'server',
        `Le serveur a répondu ${response.status}`,
        response.status,
      );
    }
    return await read(response);
  };
  try {
    return await Promise.race([exchange(), givenUp]);
  } catch (error) {
    if (error instanceof LeaderboardError) {
      throw error;
    }
    throw new LeaderboardError('network', 'Serveur du classement injoignable');
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', giveUp);
  }
}

async function readNothing(): Promise<void> {}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
}

function hasStatus(error: unknown, status: number): boolean {
  return error instanceof LeaderboardError && error.status === status;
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

type StoredRecord = Record<string, unknown>;

/** The player's record as the server holds it, or null before their first score. */
async function readRecord(
  base: string,
  id: string,
  options: RequestOptions,
): Promise<StoredRecord | null> {
  let body: unknown;
  try {
    body = await request(`${recordsUrl(base)}/${id}`, { method: 'GET' }, options, readJson);
  } catch (error) {
    // PocketBase answers 404 for a record that does not exist yet.
    if (hasStatus(error, 404)) {
      return null;
    }
    throw error;
  }
  if (!body || typeof body !== 'object') {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return body as StoredRecord;
}

async function updateRecord(
  base: string,
  id: string,
  stored: StoredRecord,
  fields: Record<string, unknown>,
  options: RequestOptions,
): Promise<void> {
  // A server with the `rev` field only accepts the revision after the one it
  // holds, so an old request that arrives late cannot undo a newer one.
  const revision = typeof stored.rev === 'number' ? { rev: stored.rev + 1 } : {};
  try {
    await request(
      `${recordsUrl(base)}/${id}`,
      { ...jsonBody({ ...fields, ...revision }), method: 'PATCH' },
      options,
      readNothing,
    );
  } catch (error) {
    if (hasStatus(error, 404)) {
      throw new LeaderboardError('conflict', 'Le record a changé entre-temps');
    }
    throw error;
  }
}

function jsonBody(fields: Record<string, unknown>) {
  return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields) };
}

/**
 * Saves the player's record: updates it, or creates it under its fixed id the
 * first time. Totals never go down in one game, so a lower one comes from an
 * older copy of a transferred save: the higher of the two is kept.
 */
export async function submitScore(
  submission: ScoreSubmission,
  { baseUrl = LEADERBOARD_URL, ...options }: RequestOptions = {},
): Promise<void> {
  const base = baseUrlOrThrow(baseUrl);
  // Only the collection's own fields: the player is known by the record id.
  const { playerId, ...fields } = submission;
  const id = scoreRecordId(playerId);
  const stored = await readRecord(base, id, options);
  if (!stored) {
    await request(
      recordsUrl(base),
      { ...jsonBody({ id, ...fields }), method: 'POST' },
      options,
      readNothing,
    );
    return;
  }
  const best = (field: keyof LeaderboardStats) => {
    const value = stored[field];
    return typeof value === 'number' ? Math.max(value, fields[field]) : fields[field];
  };
  await updateRecord(
    base,
    id,
    stored,
    {
      ...fields,
      stars: best('stars'),
      levels: best('levels'),
      tickets: best('tickets'),
      dayTickets: stored.day === fields.day ? best('dayTickets') : fields.dayTickets,
    },
    options,
  );
}

/** Name of an emptied record on a server that insists on having one. */
const REMOVED_NAME = '-';

/**
 * Takes a player who gave up their name off the boards. Players cannot delete
 * records, so theirs is emptied: no name and no score.
 */
export async function removeScore(
  playerId: string,
  { baseUrl = LEADERBOARD_URL, ...options }: RequestOptions = {},
): Promise<void> {
  const base = baseUrlOrThrow(baseUrl);
  const id = scoreRecordId(playerId);
  const stored = await readRecord(base, id, options);
  if (!stored) {
    return;
  }
  const empty = { name: '', stars: 0, levels: 0, tickets: 0, dayTickets: 0 };
  try {
    await updateRecord(base, id, stored, empty, options);
  } catch (error) {
    if (!hasStatus(error, 400)) {
      throw error;
    }
    await updateRecord(base, id, stored, { ...empty, name: REMOVED_NAME }, options);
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
        (name === REMOVED_NAME && value === 0) ||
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

function dayFilter(day: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new LeaderboardError('bad_response', `Date invalide : ${day}`);
  }
  return `day='${day}'`;
}

/** The top players of one board, best first. `day` is required for the daily board. */
export async function fetchLeaderboard(
  board: LeaderboardBoard,
  day: string,
  { baseUrl = LEADERBOARD_URL, ...options }: RequestOptions = {},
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
    query.set('filter', `(${dayFilter(day)})`);
  }
  const body = await request(
    `${recordsUrl(base)}?${query.toString()}`,
    { method: 'GET' },
    options,
    readJson,
  );
  return parseEntries(body, field).slice(0, LEADERBOARD_LIMIT);
}

/**
 * The player's place on a board they are too far down to be listed on: one
 * more than the number of players with a better score.
 */
export async function fetchRank(
  board: LeaderboardBoard,
  day: string,
  own: Pick<LeaderboardEntry, 'recordId' | 'value'>,
  { baseUrl = LEADERBOARD_URL, ...options }: RequestOptions = {},
): Promise<number> {
  const base = baseUrlOrThrow(baseUrl);
  const conditions = [
    `${RANKED_FIELD[board]}>${own.value}`,
    `id!='${own.recordId}'`,
    ...(board === 'day' ? [dayFilter(day)] : []),
  ];
  const query = new URLSearchParams({
    filter: `(${conditions.join(' && ')})`,
    perPage: '1',
    fields: 'id',
  });
  const body = await request(
    `${recordsUrl(base)}?${query.toString()}`,
    { method: 'GET' },
    options,
    readJson,
  );
  const total =
    body && typeof body === 'object' ? (body as { totalItems?: unknown }).totalItems : undefined;
  if (typeof total !== 'number' || !Number.isInteger(total) || total < 0) {
    throw new LeaderboardError('bad_response', 'Réponse du classement illisible');
  }
  return total + 1;
}
