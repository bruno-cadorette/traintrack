import {
  PropsWithChildren,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Platform } from 'react-native';

import { AppLanguage } from '../app/locale';
import type { ThemeMode } from '../app/ThemeProvider';
import {
  AppSettings,
  DailyDraft,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  SavedDraft,
  StarCount,
  WeeklyDraft,
  backUpStoredProgress,
  createEmptyProgress,
  loadProgress,
  normalizePlayerName,
  readOtherTabProgress,
  saveProgress,
} from '../storage/progressStorage';
import { Grid, Terrain } from '../game/types';
import { getLocalDateKey } from '../game/daily';
import { betterTime, updateDailyBestTime } from '../game/dailyProgress';
import { bestStars } from '../game/stars';
import { getTicketBalance, startTicketDay } from '../game/wallet';
import { getCosmetic, isCosmeticOwned } from '../content/cosmetics';
import { freePlaySizeKey, isFreeBoardSolved, parseFreePuzzleId } from '../content/freePlay';
import { parseHellPuzzleId } from '../content/hell';

export type CampaignDraftMeta = Pick<SavedDraft, 'elapsedMs' | 'hintUsed' | 'untouched'>;
export type DateDraftMeta = Pick<SavedDraft, 'elapsedMs' | 'untouched'>;

type ProgressContextValue = {
  progress: ProgressDocument;
  isLoading: boolean;
  /** False while the save cannot be read: nothing done now would be kept. */
  canPersist: boolean;
  /** Goes up with each imported save, so open games start again from it. */
  importCount: number;
  storageError: string | null;
  saveCampaignDraft: (
    puzzleId: string,
    grid: Grid,
    meta?: CampaignDraftMeta,
  ) => Promise<boolean>;
  completeCampaign: (puzzleId: string, stars?: StarCount) => Promise<boolean>;
  saveDailyDraft: (
    date: string,
    puzzleId: string,
    grid: Grid,
    startedAtMs: number,
    meta?: DateDraftMeta,
  ) => Promise<boolean>;
  completeDaily: (
    date: string,
    puzzleId: string,
    durationMs: number,
  ) => Promise<boolean>;
  saveArchiveDraft: (
    date: string,
    puzzleId: string,
    grid: Grid,
    startedAtMs: number,
    meta?: DateDraftMeta,
  ) => Promise<boolean>;
  completeArchive: (
    date: string,
    puzzleId: string,
    durationMs: number,
  ) => Promise<boolean>;
  getArchiveDraft: (date: string, puzzleId: string) => DailyDraft | undefined;
  /** Weekly challenge, keyed by ISO week; the draft keeps the play time so far. */
  saveWeeklyDraft: (
    week: string,
    puzzleId: string,
    grid: Grid,
    elapsedMs: number,
    untouched?: boolean,
  ) => Promise<boolean>;
  completeWeekly: (week: string, puzzleId: string, durationMs: number) => Promise<boolean>;
  getWeeklyDraft: (week: string, puzzleId: string) => WeeklyDraft | undefined;
  /** Free play keeps one board under way, replaced by the next one started. */
  saveFreeDraft: (puzzleId: string, grid: Grid, elapsedMs: number) => Promise<boolean>;
  /** Counts a solved free play board once, whatever the number of replays. */
  completeFree: (puzzleId: string) => Promise<boolean>;
  saveHellDraft: (
    puzzleId: string,
    grid: Grid,
    elapsedMs: number,
    untouched?: boolean,
  ) => Promise<boolean>;
  /** Clears a hardcore level; only the next one in the climb moves it on. */
  completeHell: (puzzleId: string) => Promise<boolean>;
  getHellDraft: (puzzleId: string) => SavedDraft | undefined;
  getFreeDraft: (puzzleId: string) => SavedDraft | undefined;
  getCampaignStars: (puzzleId: string) => StarCount | undefined;
  getCampaignDraft: (puzzleId: string) => SavedDraft | undefined;
  getDailyDraft: (date: string, puzzleId: string) => DailyDraft | undefined;
  isCampaignCompleted: (puzzleId: string) => boolean;
  isDailyCompleted: (date: string) => boolean;
  setLanguage: (language: AppLanguage) => Promise<boolean>;
  setVibrationEnabled: (enabled: boolean) => Promise<boolean>;
  setSoundEnabled: (enabled: boolean) => Promise<boolean>;
  setBoard3d: (enabled: boolean) => Promise<boolean>;
  setReverseDragErases: (enabled: boolean) => Promise<boolean>;
  setPlayerName: (name: string) => Promise<boolean>;
  /** Starts the local day's ticket count, if no change has started it yet. */
  beginTicketDay: () => Promise<boolean>;
  /** Saves the leaderboard id the first time; later calls keep the first one. */
  setPlayerId: (playerId: string) => Promise<boolean>;
  /** The player's online record was emptied after they gave up their name. */
  markLeaderboardRemoved: () => Promise<boolean>;
  /** Replaces the whole progress with an imported save. */
  replaceProgress: (next: ProgressDocument) => Promise<boolean>;
  markTutorialSeen: () => Promise<boolean>;
  /** Records that a special ground's rules were shown, so they are shown only once. */
  markTerrainSeen: (terrain: Terrain) => Promise<boolean>;
  setReminder: (enabled: boolean, hour?: number) => Promise<boolean>;
  setThemeMode: (mode: ThemeMode) => Promise<boolean>;
  /** Records achievements as announced so they are not announced again. */
  markAchievementsSeen: (ids: readonly string[]) => Promise<boolean>;
  /** Buys a shop item with tickets and puts it on; false if it cannot be afforded. */
  buyCosmetic: (id: string) => Promise<boolean>;
  /** Puts on a train or rails the player already owns. */
  equipCosmetic: (id: string) => Promise<boolean>;
};

const ProgressContext = createContext<ProgressContextValue | undefined>(undefined);

const SAVE_FAILED = 'La dernière modification n’a pas pu être sauvegardée.';
/** A save still not written after this long is announced as failed, until it lands. */
const SLOW_SAVE_MS = 10_000;
/** Waits between two tries at reading a save the phone would not give. */
const FIRST_RETRY_MS = 2_000;
const LAST_RETRY_MS = 60_000;
/** Free boards remembered as solved, so that finding one again does not count twice. */
const FREE_SOLVED_MEMORY = 50;

/**
 * One change to the progress. It must work on any document, not only the one on
 * screen: it is applied again when the save turns out to be another one, read
 * late or written by another tab.
 */
type Change = (current: ProgressDocument) => ProgressDocument;

function addUnique(items: string[], value: string): string[] {
  return items.includes(value) ? items : [...items, value];
}

/** The day's ticket count starts from what was earned before the change. */
function applyChange(current: ProgressDocument, change: Change): ProgressDocument {
  const today = getLocalDateKey();
  // Twice, because an import brings its own ticket day.
  return startTicketDay(change(startTicketDay(current, today)), today);
}

function changeSettings(settings: Partial<AppSettings>): Change {
  return (current) =>
    Object.entries(settings).every(
      ([key, value]) => current.settings[key as keyof AppSettings] === value,
    )
      ? current
      : { ...current, settings: { ...current.settings, ...settings } };
}

/**
 * One draft is kept per mode. A board that was only looked at does not take the
 * place of another one the player has worked on.
 */
function keepsDraft(kept: SavedDraft | null, next: SavedDraft, sameGame: boolean): boolean {
  return kept !== null && !sameGame && next.untouched === true && !kept.untouched;
}

function equip(document: ProgressDocument, id: string): ProgressDocument {
  const item = getCosmetic(id);
  if (!item) {
    return document;
  }
  switch (item.kind) {
    case 'train':
      return { ...document, equippedTrain: id };
    case 'rail':
      return { ...document, equippedRail: id };
    case 'model':
      return { ...document, equippedModel: id };
    case 'smoke':
      return { ...document, equippedSmoke: id };
  }
}

function canBuy(document: ProgressDocument, id: string): boolean {
  const item = getCosmetic(id);
  return (
    item !== undefined &&
    !isCosmeticOwned(id, document.ownedCosmetics) &&
    getTicketBalance(document) >= item.price
  );
}

export function ProgressProvider({ children }: PropsWithChildren) {
  const [progress, setProgress] = useState<ProgressDocument>(createEmptyProgress);
  const [isLoading, setIsLoading] = useState(true);
  const [canPersist, setCanPersist] = useState(false);
  const [importCount, setImportCount] = useState(0);
  const [storageError, setStorageError] = useState<string | null>(null);
  const progressRef = useRef(progress);
  const canPersistRef = useRef(false);
  const mountedRef = useRef(true);
  /** Changes made here that no finished save holds yet, oldest first. */
  const unsavedRef = useRef<Change[]>([]);
  const readingRef = useRef<Promise<void> | null>(null);
  /** The save could not be read, but may be later. */
  const retryableRef = useRef(false);
  const retryDelayRef = useRef(FIRST_RETRY_MS);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const show = useCallback((next: ProgressDocument) => {
    progressRef.current = next;
    if (mountedRef.current) {
      setProgress(next);
    }
  }, []);

  /** Moves this session's unsaved changes onto a save that was not made here. */
  const rebase = useCallback(
    (document: ProgressDocument) => show(unsavedRef.current.reduce(applyChange, document)),
    [show],
  );

  const write = useCallback(async (): Promise<boolean> => {
    const last = unsavedRef.current[unsavedRef.current.length - 1];
    const setError = (message: string | null) => {
      if (mountedRef.current) {
        setStorageError(message);
      }
    };
    const slowTimer = setTimeout(() => setError(SAVE_FAILED), SLOW_SAVE_MS);
    try {
      await saveProgress(progressRef.current);
      const saved = last ? unsavedRef.current.indexOf(last) + 1 : 0;
      unsavedRef.current.splice(0, saved);
      setError(null);
      return true;
    } catch {
      setError(SAVE_FAILED);
      return false;
    } finally {
      clearTimeout(slowTimer);
    }
  }, []);

  /**
   * Reads the save, or joins the read under way. After a failed one the game is
   * played without saving, and the read is tried again: a save must never be
   * replaced because it could not be read once.
   */
  const read = useCallback((): Promise<void> => {
    if (readingRef.current) {
      return readingRef.current;
    }
    const attempt = async () => {
      const result = await loadProgress();
      readingRef.current = null;
      if (!mountedRef.current) {
        return;
      }
      retryableRef.current = result.retryable === true;
      canPersistRef.current = result.canPersist;
      setCanPersist(result.canPersist);
      setStorageError(result.warning ?? null);
      if (result.canPersist) {
        rebase(result.document);
        if (unsavedRef.current.length > 0) {
          void write();
        }
      }
      setIsLoading(false);
      if (retryableRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => void read(), retryDelayRef.current);
        retryDelayRef.current = Math.min(LAST_RETRY_MS, retryDelayRef.current * 2);
      }
    };
    readingRef.current = attempt();
    return readingRef.current;
  }, [rebase, write]);

  useEffect(() => {
    mountedRef.current = true;
    void read();
    const subscription = AppState.addEventListener('change', (status) => {
      if (status === 'active' && retryableRef.current) {
        void read();
      }
    });
    return () => {
      mountedRef.current = false;
      clearTimeout(retryTimerRef.current);
      subscription.remove();
    };
  }, [read]);

  // Another tab of the web version saved: show its progress here too, so that
  // the next change made in this tab does not bring the old one back.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof globalThis.addEventListener !== 'function') {
      return undefined;
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== PROGRESS_STORAGE_KEY || !canPersistRef.current) {
        return;
      }
      const document = readOtherTabProgress();
      if (document) {
        rebase(document);
      }
    };
    globalThis.addEventListener('storage', onStorage);
    return () => globalThis.removeEventListener('storage', onStorage);
  }, [rebase]);

  /** Applies a change, shows it, and saves it; false if it could not be saved. */
  const update = useCallback(
    async (change: Change): Promise<boolean> => {
      if (canPersistRef.current) {
        const document = readOtherTabProgress();
        if (document) {
          rebase(document);
        }
      }
      const next = applyChange(progressRef.current, change);
      if (next === progressRef.current) {
        return true;
      }
      unsavedRef.current.push(change);
      show(next);
      if (!canPersistRef.current) {
        if (readingRef.current || retryableRef.current) {
          await read();
        }
        // Once the save is read, the change is applied to it and written with it.
        return canPersistRef.current ? await write() : false;
      }
      return await write();
    },
    [read, rebase, show, write],
  );

  const saveCampaignDraft = useCallback(
    (puzzleId: string, grid: Grid, meta: CampaignDraftMeta = {}) =>
      update((current) => ({
        ...current,
        campaignDrafts: { ...current.campaignDrafts, [puzzleId]: { puzzleId, grid, ...meta } },
      })),
    [update],
  );

  const completeCampaign = useCallback(
    (puzzleId: string, stars: StarCount = 1) =>
      update((current) => {
        const campaignDrafts = { ...current.campaignDrafts };
        delete campaignDrafts[puzzleId];
        return {
          ...current,
          completedCampaignIds: addUnique(current.completedCampaignIds, puzzleId),
          campaignDrafts,
          campaignStars: {
            ...current.campaignStars,
            [puzzleId]: bestStars(current.campaignStars[puzzleId], stars),
          },
        };
      }),
    [update],
  );

  const saveDailyDraft = useCallback(
    (date: string, puzzleId: string, grid: Grid, startedAtMs: number, meta: DateDraftMeta = {}) =>
      update((current) => {
        const kept = current.dailyDraft;
        // A game of an earlier day left open past midnight must not erase today's.
        if (kept && kept.date > date && kept.date <= getLocalDateKey()) {
          return current;
        }
        return { ...current, dailyDraft: { date, puzzleId, grid, startedAtMs, ...meta } };
      }),
    [update],
  );

  const completeDaily = useCallback(
    (date: string, puzzleId: string, durationMs: number) =>
      update((current) => ({
        ...current,
        dailyDraft:
          current.dailyDraft?.date === date && current.dailyDraft.puzzleId === puzzleId
            ? null
            : current.dailyDraft,
        completedDaily: { ...current.completedDaily, [date]: puzzleId },
        dailyBestTimes: updateDailyBestTime(current.dailyBestTimes, date, durationMs),
      })),
    [update],
  );

  const saveArchiveDraft = useCallback(
    (date: string, puzzleId: string, grid: Grid, startedAtMs: number, meta: DateDraftMeta = {}) =>
      update((current) => {
        const draft: DailyDraft = { date, puzzleId, grid, startedAtMs, ...meta };
        return keepsDraft(current.archiveDraft, draft, current.archiveDraft?.date === date)
          ? current
          : { ...current, archiveDraft: draft };
      }),
    [update],
  );

  const completeArchive = useCallback(
    (date: string, puzzleId: string, durationMs: number) =>
      update((current) => ({
        ...current,
        archiveDraft:
          current.archiveDraft?.date === date && current.archiveDraft.puzzleId === puzzleId
            ? null
            : current.archiveDraft,
        archiveBestTimes: updateDailyBestTime(current.archiveBestTimes, date, durationMs),
      })),
    [update],
  );

  const saveWeeklyDraft = useCallback(
    (week: string, puzzleId: string, grid: Grid, elapsedMs: number, untouched = false) =>
      update((current) => {
        const draft: WeeklyDraft = {
          week,
          puzzleId,
          grid,
          elapsedMs,
          ...(untouched ? { untouched } : {}),
        };
        return keepsDraft(current.weeklyDraft, draft, current.weeklyDraft?.week === week)
          ? current
          : { ...current, weeklyDraft: draft };
      }),
    [update],
  );

  const completeWeekly = useCallback(
    (week: string, puzzleId: string, durationMs: number) =>
      update((current) => ({
        ...current,
        weeklyDraft:
          current.weeklyDraft?.week === week && current.weeklyDraft.puzzleId === puzzleId
            ? null
            : current.weeklyDraft,
        weeklyBestTimes: {
          ...current.weeklyBestTimes,
          [week]: betterTime(current.weeklyBestTimes[week], durationMs),
        },
      })),
    [update],
  );

  const saveFreeDraft = useCallback(
    (puzzleId: string, grid: Grid, elapsedMs: number) =>
      update((current) => ({ ...current, freeDraft: { puzzleId, grid, elapsedMs } })),
    [update],
  );

  const completeFree = useCallback(
    (puzzleId: string) =>
      update((current) => {
        const freeDraft = current.freeDraft?.puzzleId === puzzleId ? null : current.freeDraft;
        const settings = parseFreePuzzleId(puzzleId);
        if (!settings || isFreeBoardSolved(current, puzzleId)) {
          return freeDraft === current.freeDraft ? current : { ...current, freeDraft };
        }
        const key = freePlaySizeKey(settings.size);
        return {
          ...current,
          freeDraft,
          freeSolves: { ...current.freeSolves, [key]: (current.freeSolves[key] ?? 0) + 1 },
          freeLastSolvedId: puzzleId,
          freeSolvedIds: [...current.freeSolvedIds, puzzleId].slice(-FREE_SOLVED_MEMORY),
        };
      }),
    [update],
  );

  const saveHellDraft = useCallback(
    (puzzleId: string, grid: Grid, elapsedMs: number, untouched = false) =>
      update((current) => {
        const draft: SavedDraft = {
          puzzleId,
          grid,
          elapsedMs,
          ...(untouched ? { untouched } : {}),
        };
        return keepsDraft(current.hellDraft, draft, current.hellDraft?.puzzleId === puzzleId)
          ? current
          : { ...current, hellDraft: draft };
      }),
    [update],
  );

  const completeHell = useCallback(
    (puzzleId: string) =>
      update((current) => {
        const level = parseHellPuzzleId(puzzleId);
        return {
          ...current,
          hellDraft: current.hellDraft?.puzzleId === puzzleId ? null : current.hellDraft,
          hellCleared: level === current.hellCleared + 1 ? level : current.hellCleared,
        };
      }),
    [update],
  );

  const setReminder = useCallback(
    (enabled: boolean, hour?: number) =>
      update(
        changeSettings({
          reminderEnabled: enabled,
          ...(hour === undefined ? {} : { reminderHour: hour }),
        }),
      ),
    [update],
  );

  const buyCosmetic = useCallback(
    async (id: string) => {
      if (!canBuy(progressRef.current, id)) {
        return false;
      }
      const saved = await update((current) =>
        canBuy(current, id)
          ? equip({ ...current, ownedCosmetics: [...current.ownedCosmetics, id] }, id)
          : current,
      );
      return saved && isCosmeticOwned(id, progressRef.current.ownedCosmetics);
    },
    [update],
  );

  const equipCosmetic = useCallback(
    async (id: string) => {
      if (!isCosmeticOwned(id, progressRef.current.ownedCosmetics)) {
        return false;
      }
      return await update((current) =>
        isCosmeticOwned(id, current.ownedCosmetics) ? equip(current, id) : current,
      );
    },
    [update],
  );

  const markAchievementsSeen = useCallback(
    (ids: readonly string[]) =>
      update((current) => {
        const seen = current.seenAchievements ?? [];
        const fresh = ids.filter((id) => !seen.includes(id));
        return current.seenAchievements !== null && fresh.length === 0
          ? current
          : { ...current, seenAchievements: [...seen, ...fresh] };
      }),
    [update],
  );

  const setThemeMode = useCallback(
    (themeMode: ThemeMode) => update(changeSettings({ themeMode })),
    [update],
  );

  const setLanguage = useCallback(
    (language: AppLanguage) => update(changeSettings({ language })),
    [update],
  );

  const setVibrationEnabled = useCallback(
    (vibrationEnabled: boolean) => update(changeSettings({ vibrationEnabled })),
    [update],
  );

  const setBoard3d = useCallback(
    (board3d: boolean) => update(changeSettings({ board3d })),
    [update],
  );

  const setReverseDragErases = useCallback(
    (reverseDragErases: boolean) => update(changeSettings({ reverseDragErases })),
    [update],
  );

  const setSoundEnabled = useCallback(
    (soundEnabled: boolean) => update(changeSettings({ soundEnabled })),
    [update],
  );

  const setPlayerName = useCallback(
    (name: string) => {
      const playerName = normalizePlayerName(name);
      return update((current) => {
        const next = changeSettings({ playerName })(current);
        return next === current
          ? current
          : { ...next, leaderboardRemoval: playerName === '' && current.playerId !== null };
      });
    },
    [update],
  );

  const beginTicketDay = useCallback(
    // Every change starts the day it is made on: this one changes nothing else.
    () => update((current) => current),
    [update],
  );

  const setPlayerId = useCallback(
    (playerId: string) =>
      update((current) => (current.playerId ? current : { ...current, playerId })),
    [update],
  );

  const markLeaderboardRemoved = useCallback(
    () =>
      update((current) =>
        current.leaderboardRemoval ? { ...current, leaderboardRemoval: false } : current,
      ),
    [update],
  );

  const replaceProgress = useCallback(
    async (next: ProgressDocument) => {
      if (readingRef.current) {
        await readingRef.current;
      }
      if (!canPersistRef.current) {
        // The player chose to replace a save that this version could not use.
        clearTimeout(retryTimerRef.current);
        retryableRef.current = false;
        await backUpStoredProgress();
        canPersistRef.current = true;
        setCanPersist(true);
      }
      unsavedRef.current = [];
      setImportCount((count) => count + 1);
      return await update((current) => {
        // A save from before the leaderboard keeps this device's player id.
        const playerId = next.playerId ?? current.playerId;
        const leavesLeaderboard =
          playerId !== null &&
          playerId === current.playerId &&
          (current.settings.playerName !== '' || current.leaderboardRemoval);
        return {
          ...next,
          playerId,
          leaderboardRemoval:
            next.settings.playerName === '' && (next.leaderboardRemoval || leavesLeaderboard),
        };
      });
    },
    [update],
  );

  const markTutorialSeen = useCallback(
    () =>
      update((current) => (current.tutorialSeen ? current : { ...current, tutorialSeen: true })),
    [update],
  );

  const markTerrainSeen = useCallback(
    (terrain: Terrain) =>
      update((current) =>
        current.seenTerrains.includes(terrain)
          ? current
          : { ...current, seenTerrains: [...current.seenTerrains, terrain] },
      ),
    [update],
  );

  // A fresh object on every provider render would redraw every consumer,
  // including screens kept mounted underneath the game in the stack.
  const value = useMemo<ProgressContextValue>(
    () => ({
      progress,
      isLoading,
      canPersist,
      importCount,
      storageError,
      saveCampaignDraft,
      completeCampaign,
      saveDailyDraft,
      completeDaily,
      saveArchiveDraft,
      completeArchive,
      getArchiveDraft: (date, puzzleId) =>
        progress.archiveDraft?.date === date && progress.archiveDraft.puzzleId === puzzleId
          ? progress.archiveDraft
          : undefined,
      saveWeeklyDraft,
      completeWeekly,
      getWeeklyDraft: (week, puzzleId) =>
        progress.weeklyDraft?.week === week && progress.weeklyDraft.puzzleId === puzzleId
          ? progress.weeklyDraft
          : undefined,
      saveFreeDraft,
      completeFree,
      getFreeDraft: (puzzleId) =>
        progress.freeDraft?.puzzleId === puzzleId ? progress.freeDraft : undefined,
      saveHellDraft,
      completeHell,
      getHellDraft: (puzzleId) =>
        progress.hellDraft?.puzzleId === puzzleId ? progress.hellDraft : undefined,
      getCampaignStars: (puzzleId) =>
        progress.completedCampaignIds.includes(puzzleId)
          ? progress.campaignStars[puzzleId] ?? 1
          : undefined,
      getCampaignDraft: (puzzleId) => progress.campaignDrafts[puzzleId],
      getDailyDraft: (date, puzzleId) =>
        progress.dailyDraft?.date === date && progress.dailyDraft.puzzleId === puzzleId
          ? progress.dailyDraft
          : undefined,
      isCampaignCompleted: (puzzleId) =>
        progress.completedCampaignIds.includes(puzzleId),
      isDailyCompleted: (date) => Boolean(progress.completedDaily[date]),
      setLanguage,
      setVibrationEnabled,
      setSoundEnabled,
      setBoard3d,
      setReverseDragErases,
      setPlayerName,
      beginTicketDay,
      setPlayerId,
      markLeaderboardRemoved,
      replaceProgress,
      markTutorialSeen,
      markTerrainSeen,
      setReminder,
      buyCosmetic,
      equipCosmetic,
      setThemeMode,
      markAchievementsSeen,
    }),
    [
      markAchievementsSeen,
      setThemeMode,
      buyCosmetic,
      equipCosmetic,
      completeArchive,
      saveArchiveDraft,
      saveWeeklyDraft,
      completeWeekly,
      saveFreeDraft,
      completeFree,
      saveHellDraft,
      completeHell,
      setReminder,
      completeCampaign,
      completeDaily,
      isLoading,
      canPersist,
      importCount,
      markTutorialSeen,
      markTerrainSeen,
      progress,
      saveCampaignDraft,
      saveDailyDraft,
      setLanguage,
      setSoundEnabled,
      setBoard3d,
      setReverseDragErases,
      setPlayerName,
      beginTicketDay,
      setPlayerId,
      markLeaderboardRemoved,
      replaceProgress,
      setVibrationEnabled,
      storageError,
    ],
  );

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>;
}

export function useProgress(): ProgressContextValue {
  const context = useContext(ProgressContext);
  if (!context) {
    throw new Error('useProgress doit être utilisé dans ProgressProvider.');
  }
  return context;
}
