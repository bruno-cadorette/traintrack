import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { AppLanguage, DEFAULT_LANGUAGE } from '../app/locale';
import type { ThemeMode } from '../app/ThemeProvider';
import {
  DEFAULT_MODEL_ID,
  DEFAULT_RAIL_ID,
  DEFAULT_SMOKE_ID,
  DEFAULT_TRAIN_ID,
} from '../content/cosmetics';
import { isDateKey } from '../game/daily';
import { isWeekKey } from '../game/weekly';
import { CellState, Grid, RailConnections, Terrain, TERRAINS } from '../game/types';
import { isDirection, isValidConnections } from '../game/rules';

export const PROGRESS_STORAGE_KEY = '@traintrack/progress-v2';
/** Where a save this version cannot use is kept before an import replaces it. */
export const PROGRESS_BACKUP_KEY = '@traintrack/progress-v2-backup';
export const PROGRESS_VERSION = 2 as const;

export type SavedDraft = {
  puzzleId: string;
  grid: Grid;
  /** Play time so far; daily and archive games mostly go by their start instead. */
  elapsedMs?: number;
  /** Campaign only: a hint was shown, which costs a star. */
  hintUsed?: boolean;
  /**
   * The board was opened but nothing is drawn on it: the draft only keeps the
   * time, so menus must not show the game as in progress.
   */
  untouched?: boolean;
};

/** True for a saved game the player has started to draw. */
export function isUnderWay(draft: SavedDraft | null | undefined): boolean {
  return Boolean(draft) && !draft?.untouched;
}

export type StarCount = 1 | 2 | 3;

export const REMINDER_HOURS = [9, 12, 18, 20] as const;

export type DailyDraft = SavedDraft & {
  date: string;
  startedAtMs: number;
};

export type ProgressDocument = {
  version: typeof PROGRESS_VERSION;
  settings: AppSettings;
  completedCampaignIds: string[];
  campaignDrafts: Record<string, SavedDraft>;
  dailyDraft: DailyDraft | null;
  completedDaily: Record<string, string>;
  dailyBestTimes: Record<string, number>;
  /** Set once the tutorial has been opened, so it only starts by itself on first launch. */
  tutorialSeen: boolean;
  /** Best star count per completed campaign level. */
  campaignStars: Record<string, StarCount>;
  /** Past daily puzzles replayed from the archive, kept apart so they never touch the streak. */
  archiveDraft: DailyDraft | null;
  archiveBestTimes: Record<string, number>;
  /** Shop items bought with tickets, and the train and rails currently shown. */
  ownedCosmetics: string[];
  equippedTrain: string;
  equippedRail: string;
  equippedModel: string;
  equippedSmoke: string;
  /**
   * Achievements already announced to the player. Null until the feature
   * first runs on an older save, which then records what it has silently.
   */
  seenAchievements: string[] | null;
  /** Special grounds whose rules have been introduced to the player. */
  seenTerrains: Terrain[];
  /** The weekly challenge under way, with its play time so far. */
  weeklyDraft: WeeklyDraft | null;
  /** Best time per solved weekly challenge, keyed by ISO week (`2026-W39`). */
  weeklyBestTimes: Record<string, number>;
  /** The one free play board under way; its id holds the settings and seed. */
  freeDraft: SavedDraft | null;
  /** Free play boards solved, counted per size (`6x6`). */
  freeSolves: Record<string, number>;
  /** Last free board solved, so solving it again after a restart counts once. */
  freeLastSolvedId: string | null;
  /** The latest free boards solved, oldest first, for the same reason. */
  freeSolvedIds: string[];
  /** Hardcore levels cleared in a row; the next one to play is this plus one. */
  hellCleared: number;
  /** The hardcore board under way, with its play time so far. */
  hellDraft: SavedDraft | null;
  /**
   * Tickets already earned when the local day began, so the daily leaderboard
   * counts only what was won since.
   */
  ticketDay: { date: string; startTickets: number } | null;
  /**
   * Tickets earned on the latest other days, for a day that comes back after a
   * trip across time zones or a clock change.
   */
  ticketHistory: Record<string, number>;
  /** Random id that names this player to the leaderboard server; made on first sync. */
  playerId: string | null;
  /** The player gave up their name: their online record still has to be emptied. */
  leaderboardRemoval: boolean;
};

export type WeeklyDraft = SavedDraft & {
  week: string;
};

export type AppSettings = {
  language: AppLanguage;
  vibrationEnabled: boolean;
  soundEnabled: boolean;
  reminderEnabled: boolean;
  /** Local hour of the daily reminder, one of REMINDER_HOURS. */
  reminderHour: number;
  /** Day or night look, or follow the phone. */
  themeMode: ThemeMode;
  /** Trial: play on the 3D island instead of the flat board. */
  board3d: boolean;
  /** Dragging back over laid track takes it up instead of leaving it. */
  reverseDragErases: boolean;
  /** Name shown on the online leaderboard; empty keeps the player off it. */
  playerName: string;
};

export const DEFAULT_APP_SETTINGS: Readonly<AppSettings> = {
  language: DEFAULT_LANGUAGE,
  vibrationEnabled: true,
  soundEnabled: true,
  reminderEnabled: false,
  reminderHour: 18,
  themeMode: 'system',
  board3d: false,
  reverseDragErases: false,
  playerName: '',
};

export type StorageLike = Pick<
  typeof AsyncStorage,
  'getItem' | 'setItem'
>;

export type ProgressLoadResult = {
  document: ProgressDocument;
  found: boolean;
  canPersist: boolean;
  /** The storage did not answer: reading again later may work. */
  retryable?: boolean;
  warning?: string;
};

export function createEmptyProgress(): ProgressDocument {
  return {
    version: PROGRESS_VERSION,
    settings: { ...DEFAULT_APP_SETTINGS },
    completedCampaignIds: [],
    campaignDrafts: {},
    dailyDraft: null,
    completedDaily: {},
    dailyBestTimes: {},
    tutorialSeen: false,
    campaignStars: {},
    archiveDraft: null,
    archiveBestTimes: {},
    ownedCosmetics: [],
    equippedTrain: DEFAULT_TRAIN_ID,
    equippedRail: DEFAULT_RAIL_ID,
    equippedModel: DEFAULT_MODEL_ID,
    equippedSmoke: DEFAULT_SMOKE_ID,
    seenAchievements: [],
    seenTerrains: [],
    weeklyDraft: null,
    weeklyBestTimes: {},
    freeDraft: null,
    freeSolves: {},
    freeLastSolvedId: null,
    freeSolvedIds: [],
    hellCleared: 0,
    hellDraft: null,
    ticketDay: null,
    ticketHistory: {},
    playerId: null,
    leaderboardRemoval: false,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isCell(value: unknown): value is CellState {
  if (!isRecord(value) || typeof value.kind !== 'string') {
    return false;
  }
  if (
    value.kind === 'unknown' ||
    value.kind === 'empty' ||
    value.kind === 'uncertain' ||
    value.kind === 'crossing'
  ) {
    return Object.keys(value).every((key) => key === 'kind');
  }
  if (value.kind === 'placeholder') {
    return (
      isDirection(value.incoming) &&
      Object.keys(value).every((key) => key === 'kind' || key === 'incoming')
    );
  }
  return value.kind === 'rail' && isValidConnections(value.connections);
}

function parseGrid(value: unknown): Grid | null {
  if (!Array.isArray(value) || value.length === 0 || !value.every(isCell)) {
    return null;
  }
  return value.map((cell) => {
    if (cell.kind === 'rail') {
      return {
        kind: 'rail' as const,
        connections: [cell.connections[0], cell.connections[1]] as RailConnections,
      };
    }
    if (cell.kind === 'placeholder') {
      return { kind: 'placeholder' as const, incoming: cell.incoming };
    }
    return { kind: cell.kind };
  });
}

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseDraft(value: unknown): SavedDraft | null {
  if (!isRecord(value) || typeof value.puzzleId !== 'string') {
    return null;
  }
  const grid = parseGrid(value.grid);
  if (!grid) {
    return null;
  }
  return {
    puzzleId: value.puzzleId,
    grid,
    ...(isDuration(value.elapsedMs) ? { elapsedMs: value.elapsedMs } : {}),
    ...(value.hintUsed === true ? { hintUsed: true } : {}),
    ...(value.untouched === true ? { untouched: true } : {}),
  };
}

function parseDailyDraft(value: unknown): DailyDraft | null {
  if (!isRecord(value) || !isDateKey(value.date)) {
    return null;
  }
  const draft = parseDraft(value);
  if (!draft) {
    return null;
  }
  const startedAtMs = value.startedAtMs;
  if (
    typeof startedAtMs !== 'number' ||
    !Number.isFinite(startedAtMs) ||
    startedAtMs < 0
  ) {
    return null;
  }
  return {
    ...draft,
    date: value.date,
    startedAtMs,
  };
}

function parseCompletedIds(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(
    new Set(value.filter((item): item is string => typeof item === 'string')),
  );
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isReminderHour(value: unknown): value is number {
  return (REMINDER_HOURS as readonly unknown[]).includes(value);
}

function parseCampaignStars(value: unknown): Record<string, StarCount> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, StarCount> = {};
  for (const [puzzleId, stars] of Object.entries(value)) {
    if (stars === 1 || stars === 2 || stars === 3) {
      result[puzzleId] = stars;
    }
  }
  return result;
}

function parseArchiveBestTimes(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [date, durationMs] of Object.entries(value)) {
    if (isDateKey(date) && isDuration(durationMs)) {
      result[date] = durationMs;
    }
  }
  return result;
}

function parseWeeklyDraft(value: unknown): WeeklyDraft | null {
  if (!isRecord(value) || !isWeekKey(value.week)) {
    return null;
  }
  const draft = parseDraft(value);
  return draft ? { ...draft, week: value.week } : null;
}

function parseWeeklyBestTimes(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [week, durationMs] of Object.entries(value)) {
    if (isWeekKey(week) && isDuration(durationMs)) {
      result[week] = durationMs;
    }
  }
  return result;
}

const FREE_SIZE_KEY = /^\d+x\d+$/;

function parseFreeSolves(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [size, count] of Object.entries(value)) {
    if (FREE_SIZE_KEY.test(size) && Number.isInteger(count) && (count as number) > 0) {
      result[size] = count as number;
    }
  }
  return result;
}

function parseTicketDay(value: unknown): ProgressDocument['ticketDay'] {
  if (
    !isRecord(value) ||
    typeof value.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value.date) ||
    !Number.isInteger(value.startTickets) ||
    (value.startTickets as number) < 0
  ) {
    return null;
  }
  return { date: value.date, startTickets: value.startTickets as number };
}

function parseTicketHistory(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [date, tickets] of Object.entries(value)) {
    if (isDateKey(date) && Number.isInteger(tickets) && (tickets as number) >= 0) {
      result[date] = tickets as number;
    }
  }
  return result;
}

export const PLAYER_NAME_MAX_LENGTH = 16;
export const PLAYER_ID = /^[a-z0-9]{16,32}$/;

/** A leaderboard name: one line, trimmed, at most PLAYER_NAME_MAX_LENGTH characters. */
export function normalizePlayerName(value: unknown): string {
  if (typeof value !== 'string') {
    return '';
  }
  return Array.from(value.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim())
    .slice(0, PLAYER_NAME_MAX_LENGTH)
    .join('')
    .trim();
}

function parseAppSettings(value: unknown): {
  settings: AppSettings;
  recovered: boolean;
} {
  if (!isRecord(value)) {
    return { settings: { ...DEFAULT_APP_SETTINGS }, recovered: true };
  }

  const hasValidLanguage = value.language === 'fr' || value.language === 'en';
  const hasValidVibration = typeof value.vibrationEnabled === 'boolean';
  // Saves made before sound effects existed simply get the default.
  const hasValidSound =
    value.soundEnabled === undefined || typeof value.soundEnabled === 'boolean';
  // Saves made before reminders existed simply get the defaults.
  const hasValidTheme = value.themeMode === undefined || isThemeMode(value.themeMode);
  const hasValidReminder =
    (value.reminderEnabled === undefined || typeof value.reminderEnabled === 'boolean') &&
    (value.reminderHour === undefined || isReminderHour(value.reminderHour));
  return {
    settings: {
      language:
        value.language === 'en'
          ? 'en'
          : value.language === 'fr'
            ? 'fr'
            : DEFAULT_APP_SETTINGS.language,
      vibrationEnabled: typeof value.vibrationEnabled === 'boolean'
        ? value.vibrationEnabled
        : DEFAULT_APP_SETTINGS.vibrationEnabled,
      soundEnabled: typeof value.soundEnabled === 'boolean'
        ? value.soundEnabled
        : DEFAULT_APP_SETTINGS.soundEnabled,
      reminderEnabled: typeof value.reminderEnabled === 'boolean'
        ? value.reminderEnabled
        : DEFAULT_APP_SETTINGS.reminderEnabled,
      reminderHour: isReminderHour(value.reminderHour)
        ? value.reminderHour
        : DEFAULT_APP_SETTINGS.reminderHour,
      themeMode: isThemeMode(value.themeMode)
        ? value.themeMode
        : DEFAULT_APP_SETTINGS.themeMode,
      board3d: value.board3d === true,
      reverseDragErases: value.reverseDragErases === true,
      playerName: normalizePlayerName(value.playerName),
    },
    recovered:
      !hasValidLanguage ||
      !hasValidVibration ||
      !hasValidSound ||
      !hasValidReminder ||
      !hasValidTheme,
  };
}

function parseCompletedDaily(value: unknown): Record<string, string> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [date, puzzleId] of Object.entries(value)) {
    if (isDateKey(date) && typeof puzzleId === 'string') {
      result[date] = puzzleId;
    }
  }
  return result;
}

function parseDailyBestTimes(
  value: unknown,
  completedDaily: Record<string, string>,
): { dailyBestTimes: Record<string, number>; recovered: boolean } {
  if (!isRecord(value)) {
    return { dailyBestTimes: {}, recovered: true };
  }

  const dailyBestTimes: Record<string, number> = {};
  let recovered = false;
  for (const [date, durationMs] of Object.entries(value)) {
    if (
      isDateKey(date) &&
      completedDaily[date] &&
      typeof durationMs === 'number' &&
      Number.isFinite(durationMs) &&
      durationMs >= 0
    ) {
      dailyBestTimes[date] = durationMs;
    } else {
      recovered = true;
    }
  }
  return { dailyBestTimes, recovered };
}

export function parseProgress(value: unknown): {
  document: ProgressDocument;
  recovered: boolean;
  warning?: string;
} {
  if (
    !isRecord(value) ||
    value.version !== PROGRESS_VERSION
  ) {
    return {
      document: createEmptyProgress(),
      recovered: false,
      warning: 'Les données locales ne sont pas compatibles avec cette version.',
    };
  }

  const parsedSettings = parseAppSettings(value.settings);
  let recovered = parsedSettings.recovered;
  const completedCampaignIds = parseCompletedIds(value.completedCampaignIds);
  if (!Array.isArray(value.completedCampaignIds)) {
    recovered = true;
  }

  const campaignDrafts: Record<string, SavedDraft> = {};
  if (isRecord(value.campaignDrafts)) {
    for (const [puzzleId, candidate] of Object.entries(value.campaignDrafts)) {
      const draft = parseDraft(candidate);
      if (draft && draft.puzzleId === puzzleId) {
        campaignDrafts[puzzleId] = draft;
      } else {
        recovered = true;
      }
    }
  } else {
    recovered = true;
  }

  const dailyDraft =
    value.dailyDraft === null ? null : parseDailyDraft(value.dailyDraft);
  if (value.dailyDraft !== null && !dailyDraft) {
    recovered = true;
  }

  const completedDaily = parseCompletedDaily(value.completedDaily);
  if (!isRecord(value.completedDaily)) {
    recovered = true;
  }
  const parsedDailyBestTimes = parseDailyBestTimes(
    value.dailyBestTimes,
    completedDaily,
  );
  recovered ||= parsedDailyBestTimes.recovered;
  for (const date of Object.keys(completedDaily)) {
    if (parsedDailyBestTimes.dailyBestTimes[date] === undefined) {
      delete completedDaily[date];
      recovered = true;
    }
  }

  return {
    document: {
      version: PROGRESS_VERSION,
      settings: parsedSettings.settings,
      completedCampaignIds,
      campaignDrafts,
      dailyDraft,
      completedDaily,
      dailyBestTimes: parsedDailyBestTimes.dailyBestTimes,
      // Saves from before the tutorial existed belong to players who already know the game.
      tutorialSeen:
        typeof value.tutorialSeen === 'boolean' ? value.tutorialSeen : true,
      // Fields added after version 2 shipped: older saves start them empty.
      campaignStars: parseCampaignStars(value.campaignStars),
      archiveDraft: value.archiveDraft ? parseDailyDraft(value.archiveDraft) : null,
      archiveBestTimes: parseArchiveBestTimes(value.archiveBestTimes),
      ownedCosmetics: parseCompletedIds(value.ownedCosmetics),
      equippedTrain:
        typeof value.equippedTrain === 'string' ? value.equippedTrain : DEFAULT_TRAIN_ID,
      equippedRail:
        typeof value.equippedRail === 'string' ? value.equippedRail : DEFAULT_RAIL_ID,
      equippedModel:
        typeof value.equippedModel === 'string' ? value.equippedModel : DEFAULT_MODEL_ID,
      equippedSmoke:
        typeof value.equippedSmoke === 'string' ? value.equippedSmoke : DEFAULT_SMOKE_ID,
      seenAchievements: Array.isArray(value.seenAchievements)
        ? parseCompletedIds(value.seenAchievements)
        : null,
      seenTerrains: parseCompletedIds(value.seenTerrains).filter((item): item is Terrain =>
        (TERRAINS as readonly string[]).includes(item),
      ),
      weeklyDraft: parseWeeklyDraft(value.weeklyDraft),
      weeklyBestTimes: parseWeeklyBestTimes(value.weeklyBestTimes),
      freeDraft: value.freeDraft ? parseDraft(value.freeDraft) : null,
      freeSolves: parseFreeSolves(value.freeSolves),
      freeLastSolvedId:
        typeof value.freeLastSolvedId === 'string' ? value.freeLastSolvedId : null,
      freeSolvedIds: parseCompletedIds(value.freeSolvedIds),
      hellCleared:
        Number.isInteger(value.hellCleared) && (value.hellCleared as number) > 0
          ? Math.min(9998, value.hellCleared as number)
          : 0,
      hellDraft: value.hellDraft ? parseDraft(value.hellDraft) : null,
      ticketDay: parseTicketDay(value.ticketDay),
      ticketHistory: parseTicketHistory(value.ticketHistory),
      playerId:
        typeof value.playerId === 'string' && PLAYER_ID.test(value.playerId)
          ? value.playerId
          : null,
      leaderboardRemoval: value.leaderboardRemoval === true,
    },
    recovered,
    ...(recovered
      ? { warning: 'Certaines données locales invalides ont été ignorées.' }
      : {}),
  };
}

/**
 * The text this copy of the game last read from the browser's storage or wrote
 * to it. Anything else found there comes from another tab. Web only: a phone
 * runs one copy of the app.
 */
let knownText: string | null = null;

function rememberText(text: string | null) {
  if (Platform.OS === 'web') {
    knownText = text;
  }
}

/**
 * The save another tab wrote since this one last read or wrote it, or null.
 * Read straight from the browser, so a change can be applied on top of it
 * before anything else happens.
 */
export function readOtherTabProgress(): ProgressDocument | null {
  if (Platform.OS !== 'web') {
    return null;
  }
  try {
    const raw = globalThis.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (raw === null || raw === knownText) {
      return null;
    }
    const parsed = parseProgress(JSON.parse(raw));
    if (parsed.warning && !parsed.recovered) {
      return null;
    }
    knownText = raw;
    return parsed.document;
  } catch {
    return null;
  }
}

export async function loadProgress(
  storage: StorageLike = AsyncStorage,
): Promise<ProgressLoadResult> {
  // Reopened while a save is still being written: that save is the newest one,
  // and the storage may still hold the one before.
  if (newestWrite?.storage === storage) {
    return { document: newestWrite.document, found: true, canPersist: true };
  }

  let raw: string | null;
  try {
    raw = await storage.getItem(PROGRESS_STORAGE_KEY);
  } catch {
    return {
      document: createEmptyProgress(),
      found: false,
      canPersist: false,
      retryable: true,
      warning: 'La progression locale est indisponible pour le moment.',
    };
  }
  rememberText(raw);

  if (raw === null) {
    return {
      document: createEmptyProgress(),
      found: false,
      canPersist: true,
    };
  }

  try {
    const parsed = parseProgress(JSON.parse(raw));
    return {
      document: parsed.document,
      found: true,
      canPersist: !parsed.warning || parsed.recovered,
      ...(parsed.warning ? { warning: parsed.warning } : {}),
    };
  } catch {
    return {
      document: createEmptyProgress(),
      found: true,
      canPersist: false,
      warning: 'La progression locale est illisible et n’a pas été remplacée.',
    };
  }
}

/** Keeps a copy of a save that is about to be replaced without having been read. */
export async function backUpStoredProgress(
  storage: StorageLike = AsyncStorage,
): Promise<void> {
  try {
    const raw = await storage.getItem(PROGRESS_STORAGE_KEY);
    if (raw !== null) {
      await storage.setItem(PROGRESS_BACKUP_KEY, raw);
    }
  } catch {
    // The player asked for the replacement: a missing copy must not block it.
  }
}

export function serializeProgress(document: ProgressDocument): string {
  return JSON.stringify(document);
}

async function completedWriteQueue(): Promise<void> {}

let writeQueue: Promise<void> = completedWriteQueue();

type QueuedWrite = {
  document: ProgressDocument;
  storage: StorageLike;
  operation: Promise<void>;
};

/** The write waiting for the one in flight; it always holds the newest snapshot. */
let waitingWrite: QueuedWrite | null = null;
/** The last write queued, until it settles: what the storage will hold in the end. */
let newestWrite: QueuedWrite | null = null;

async function writeAfter(
  previousWrite: Promise<void>,
  entry: QueuedWrite,
): Promise<void> {
  try {
    await previousWrite;
  } catch {
    // A failed write must not block later snapshots.
  }
  if (waitingWrite === entry) {
    waitingWrite = null;
  }
  const text = serializeProgress(entry.document);
  const previousText = knownText;
  rememberText(text);
  try {
    await entry.storage.setItem(PROGRESS_STORAGE_KEY, text);
  } catch (error) {
    rememberText(previousText);
    throw error;
  } finally {
    if (newestWrite === entry) {
      newestWrite = null;
    }
  }
}

async function keepQueueAlive(operation: Promise<void>): Promise<void> {
  try {
    await operation;
  } catch {
    // The caller still receives the original error from saveProgress.
  }
}

export async function saveProgress(
  document: ProgressDocument,
  storage: StorageLike = AsyncStorage,
): Promise<void> {
  // Placing rails quickly saves on every move: snapshots that pile up behind a
  // write in flight collapse into one, and their callers share its outcome.
  if (waitingWrite?.storage === storage) {
    waitingWrite.document = document;
    await waitingWrite.operation;
    return;
  }

  const entry: QueuedWrite = {
    document,
    storage,
    operation: completedWriteQueue(),
  };
  entry.operation = writeAfter(writeQueue, entry);
  waitingWrite = entry;
  newestWrite = entry;
  writeQueue = keepQueueAlive(entry.operation);
  await entry.operation;
}
