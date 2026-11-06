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

import { AppLanguage } from '../app/locale';
import type { ThemeMode } from '../app/ThemeProvider';
import {
  AppSettings,
  DailyDraft,
  ProgressDocument,
  SavedDraft,
  StarCount,
  WeeklyDraft,
  createEmptyProgress,
  loadProgress,
  normalizePlayerName,
  saveProgress,
} from '../storage/progressStorage';
import { Grid, Terrain } from '../game/types';
import { updateDailyBestTime } from '../game/dailyProgress';
import { bestStars } from '../game/stars';
import { getTicketBalance } from '../game/wallet';
import { getCosmetic, isCosmeticOwned } from '../content/cosmetics';
import { freePlaySizeKey, parseFreePuzzleId } from '../content/freePlay';
import { parseHellPuzzleId } from '../content/hell';

export type CampaignDraftMeta = Pick<SavedDraft, 'elapsedMs' | 'hintUsed'>;

type ProgressContextValue = {
  progress: ProgressDocument;
  isLoading: boolean;
  storageError: string | null;
  saveCampaignDraft: (
    puzzleId: string,
    grid: Grid,
    meta?: CampaignDraftMeta,
  ) => Promise<boolean>;
  completeCampaign: (puzzleId: string, stars?: StarCount) => Promise<boolean>;
  prepareDailySession: (date: string, puzzleId: string) => Promise<boolean>;
  saveDailyDraft: (
    date: string,
    puzzleId: string,
    grid: Grid,
    startedAtMs: number,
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
  ) => Promise<boolean>;
  completeWeekly: (week: string, puzzleId: string, durationMs: number) => Promise<boolean>;
  getWeeklyDraft: (week: string, puzzleId: string) => WeeklyDraft | undefined;
  /** Free play keeps one board under way, replaced by the next one started. */
  saveFreeDraft: (puzzleId: string, grid: Grid, elapsedMs: number) => Promise<boolean>;
  /** Counts a solved free play board once, whatever the number of replays. */
  completeFree: (puzzleId: string) => Promise<boolean>;
  saveHellDraft: (puzzleId: string, grid: Grid, elapsedMs: number) => Promise<boolean>;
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
  /** Starts the local day's ticket count for the daily leaderboard. */
  setTicketDay: (date: string, startTickets: number) => Promise<boolean>;
  /** Saves the leaderboard id the first time; later calls keep the first one. */
  setPlayerId: (playerId: string) => Promise<boolean>;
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

function addUnique(items: string[], value: string): string[] {
  return items.includes(value) ? items : [...items, value];
}

export function ProgressProvider({ children }: PropsWithChildren) {
  const [progress, setProgress] = useState<ProgressDocument>(createEmptyProgress);
  const [isLoading, setIsLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const progressRef = useRef(progress);
  const canPersistRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const hydrateProgress = async () => {
      const result = await loadProgress();
      if (!mountedRef.current) {
        return;
      }
      progressRef.current = result.document;
      setProgress(result.document);
      canPersistRef.current = result.canPersist;
      setStorageError(result.warning ?? null);
      setIsLoading(false);
    };

    void hydrateProgress();

    return () => {
      mountedRef.current = false;
    };
  }, []);

  const commit = useCallback(
    async (next: ProgressDocument): Promise<boolean> => {
      progressRef.current = next;
      setProgress(next);
      if (!canPersistRef.current) {
        return false;
      }

      try {
        await saveProgress(next);
        if (mountedRef.current) {
          setStorageError((current) =>
            current?.includes('indisponible') ? current : null,
          );
        }
        return true;
      } catch {
        if (mountedRef.current) {
          setStorageError('La dernière modification n’a pas pu être sauvegardée.');
        }
        return false;
      }
    },
    [],
  );

  const saveCampaignDraft = useCallback(
    async (puzzleId: string, grid: Grid, meta: CampaignDraftMeta = {}) => {
      const current = progressRef.current;
      const next: ProgressDocument = {
        ...current,
        campaignDrafts: {
          ...current.campaignDrafts,
          [puzzleId]: { puzzleId, grid, ...meta },
        },
      };
      return await commit(next);
    },
    [commit],
  );

  const completeCampaign = useCallback(
    async (puzzleId: string, stars: StarCount = 1) => {
      const current = progressRef.current;
      const campaignDrafts = { ...current.campaignDrafts };
      delete campaignDrafts[puzzleId];
      const next: ProgressDocument = {
        ...current,
        completedCampaignIds: addUnique(current.completedCampaignIds, puzzleId),
        campaignDrafts,
        campaignStars: {
          ...current.campaignStars,
          [puzzleId]: bestStars(current.campaignStars[puzzleId], stars),
        },
      };
      return await commit(next);
    },
    [commit],
  );

  const prepareDailySession = useCallback(
    async (date: string, puzzleId: string) => {
      const current = progressRef.current;
      if (
        !current.dailyDraft ||
        (current.dailyDraft.date === date && current.dailyDraft.puzzleId === puzzleId)
      ) {
        return true;
      }
      return await commit({ ...current, dailyDraft: null });
    },
    [commit],
  );

  const saveDailyDraft = useCallback(
    async (date: string, puzzleId: string, grid: Grid, startedAtMs: number) => {
      const current = progressRef.current;
      const next: ProgressDocument = {
        ...current,
        dailyDraft: { date, puzzleId, grid, startedAtMs },
      };
      return await commit(next);
    },
    [commit],
  );

  const completeDaily = useCallback(
    async (date: string, puzzleId: string, durationMs: number) => {
      const current = progressRef.current;
      const next: ProgressDocument = {
        ...current,
        dailyDraft: null,
        completedDaily: {
          ...current.completedDaily,
          [date]: puzzleId,
        },
        dailyBestTimes: updateDailyBestTime(
          current.dailyBestTimes,
          date,
          durationMs,
        ),
      };
      return await commit(next);
    },
    [commit],
  );

  const saveArchiveDraft = useCallback(
    async (date: string, puzzleId: string, grid: Grid, startedAtMs: number) => {
      const current = progressRef.current;
      return await commit({
        ...current,
        archiveDraft: { date, puzzleId, grid, startedAtMs },
      });
    },
    [commit],
  );

  const completeArchive = useCallback(
    async (date: string, puzzleId: string, durationMs: number) => {
      const current = progressRef.current;
      const archiveDraft =
        current.archiveDraft?.date === date && current.archiveDraft.puzzleId === puzzleId
          ? null
          : current.archiveDraft;
      return await commit({
        ...current,
        archiveDraft,
        archiveBestTimes: updateDailyBestTime(current.archiveBestTimes, date, durationMs),
      });
    },
    [commit],
  );

  const saveWeeklyDraft = useCallback(
    async (week: string, puzzleId: string, grid: Grid, elapsedMs: number) => {
      const current = progressRef.current;
      return await commit({
        ...current,
        weeklyDraft: { week, puzzleId, grid, elapsedMs },
      });
    },
    [commit],
  );

  const completeWeekly = useCallback(
    async (week: string, puzzleId: string, durationMs: number) => {
      const current = progressRef.current;
      const weeklyDraft =
        current.weeklyDraft?.week === week && current.weeklyDraft.puzzleId === puzzleId
          ? null
          : current.weeklyDraft;
      const best = current.weeklyBestTimes[week];
      return await commit({
        ...current,
        weeklyDraft,
        weeklyBestTimes: {
          ...current.weeklyBestTimes,
          [week]: best === undefined ? durationMs : Math.min(best, durationMs),
        },
      });
    },
    [commit],
  );

  const saveFreeDraft = useCallback(
    async (puzzleId: string, grid: Grid, elapsedMs: number) => {
      const current = progressRef.current;
      return await commit({ ...current, freeDraft: { puzzleId, grid, elapsedMs } });
    },
    [commit],
  );

  const completeFree = useCallback(
    async (puzzleId: string) => {
      const current = progressRef.current;
      const freeDraft = current.freeDraft?.puzzleId === puzzleId ? null : current.freeDraft;
      const settings = parseFreePuzzleId(puzzleId);
      if (!settings || current.freeLastSolvedId === puzzleId) {
        return await commit({ ...current, freeDraft });
      }
      const key = freePlaySizeKey(settings.size);
      return await commit({
        ...current,
        freeDraft,
        freeSolves: { ...current.freeSolves, [key]: (current.freeSolves[key] ?? 0) + 1 },
        freeLastSolvedId: puzzleId,
      });
    },
    [commit],
  );

  const saveHellDraft = useCallback(
    async (puzzleId: string, grid: Grid, elapsedMs: number) => {
      const current = progressRef.current;
      return await commit({ ...current, hellDraft: { puzzleId, grid, elapsedMs } });
    },
    [commit],
  );

  const completeHell = useCallback(
    async (puzzleId: string) => {
      const current = progressRef.current;
      const hellDraft = current.hellDraft?.puzzleId === puzzleId ? null : current.hellDraft;
      const level = parseHellPuzzleId(puzzleId);
      const hellCleared =
        level === current.hellCleared + 1 ? level : current.hellCleared;
      return await commit({ ...current, hellDraft, hellCleared });
    },
    [commit],
  );

  const setReminder = useCallback(
    async (enabled: boolean, hour?: number) => {
      const current = progressRef.current;
      const reminderHour = hour ?? current.settings.reminderHour;
      if (
        current.settings.reminderEnabled === enabled &&
        current.settings.reminderHour === reminderHour
      ) {
        return true;
      }
      const settings: AppSettings = {
        ...current.settings,
        reminderEnabled: enabled,
        reminderHour,
      };
      return await commit({ ...current, settings });
    },
    [commit],
  );

  const equipIn = (document: ProgressDocument, id: string): ProgressDocument => {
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
  };

  const buyCosmetic = useCallback(
    async (id: string) => {
      const current = progressRef.current;
      const item = getCosmetic(id);
      if (
        !item ||
        isCosmeticOwned(id, current.ownedCosmetics) ||
        getTicketBalance(current) < item.price
      ) {
        return false;
      }
      return await commit(
        equipIn({ ...current, ownedCosmetics: [...current.ownedCosmetics, id] }, id),
      );
    },
    [commit],
  );

  const equipCosmetic = useCallback(
    async (id: string) => {
      const current = progressRef.current;
      if (!isCosmeticOwned(id, current.ownedCosmetics)) {
        return false;
      }
      return await commit(equipIn(current, id));
    },
    [commit],
  );

  const markAchievementsSeen = useCallback(
    async (ids: readonly string[]) => {
      const current = progressRef.current;
      const seen = current.seenAchievements ?? [];
      const fresh = ids.filter((id) => !seen.includes(id));
      if (current.seenAchievements !== null && fresh.length === 0) {
        return true;
      }
      return await commit({ ...current, seenAchievements: [...seen, ...fresh] });
    },
    [commit],
  );

  const setThemeMode = useCallback(
    async (themeMode: ThemeMode) => {
      const current = progressRef.current;
      if (current.settings.themeMode === themeMode) {
        return true;
      }
      return await commit({ ...current, settings: { ...current.settings, themeMode } });
    },
    [commit],
  );

  const setLanguage = useCallback(
    async (language: AppLanguage) => {
      const current = progressRef.current;
      if (current.settings.language === language) {
        return true;
      }
      const settings: AppSettings = { ...current.settings, language };
      return await commit({ ...current, settings });
    },
    [commit],
  );

  const setVibrationEnabled = useCallback(
    async (enabled: boolean) => {
      const current = progressRef.current;
      if (current.settings.vibrationEnabled === enabled) {
        return true;
      }
      const settings: AppSettings = {
        ...current.settings,
        vibrationEnabled: enabled,
      };
      return await commit({ ...current, settings });
    },
    [commit],
  );

  const setBoard3d = useCallback(
    async (enabled: boolean) => {
      const current = progressRef.current;
      if (current.settings.board3d === enabled) {
        return true;
      }
      return await commit({ ...current, settings: { ...current.settings, board3d: enabled } });
    },
    [commit],
  );

  const setPlayerName = useCallback(
    async (name: string) => {
      const current = progressRef.current;
      const playerName = normalizePlayerName(name);
      if (current.settings.playerName === playerName) {
        return true;
      }
      return await commit({ ...current, settings: { ...current.settings, playerName } });
    },
    [commit],
  );

  const setTicketDay = useCallback(
    async (date: string, startTickets: number) => {
      const current = progressRef.current;
      if (current.ticketDay?.date === date) {
        return true;
      }
      return await commit({ ...current, ticketDay: { date, startTickets } });
    },
    [commit],
  );

  const replaceProgress = useCallback(
    async (next: ProgressDocument) => {
      const current = progressRef.current;
      // A save from before the leaderboard keeps this device's player id.
      return await commit({ ...next, playerId: next.playerId ?? current.playerId });
    },
    [commit],
  );

  const setPlayerId = useCallback(
    async (playerId: string) => {
      const current = progressRef.current;
      if (current.playerId) {
        return true;
      }
      return await commit({ ...current, playerId });
    },
    [commit],
  );

  const setReverseDragErases = useCallback(
    async (enabled: boolean) => {
      const current = progressRef.current;
      if (current.settings.reverseDragErases === enabled) {
        return true;
      }
      return await commit({
        ...current,
        settings: { ...current.settings, reverseDragErases: enabled },
      });
    },
    [commit],
  );

  const setSoundEnabled = useCallback(
    async (enabled: boolean) => {
      const current = progressRef.current;
      if (current.settings.soundEnabled === enabled) {
        return true;
      }
      const settings: AppSettings = {
        ...current.settings,
        soundEnabled: enabled,
      };
      return await commit({ ...current, settings });
    },
    [commit],
  );

  const markTutorialSeen = useCallback(async () => {
    const current = progressRef.current;
    if (current.tutorialSeen) {
      return true;
    }
    return await commit({ ...current, tutorialSeen: true });
  }, [commit]);

  const markTerrainSeen = useCallback(
    async (terrain: Terrain) => {
      const current = progressRef.current;
      if (current.seenTerrains.includes(terrain)) {
        return true;
      }
      return await commit({ ...current, seenTerrains: [...current.seenTerrains, terrain] });
    },
    [commit],
  );

  // A fresh object on every provider render would redraw every consumer,
  // including screens kept mounted underneath the game in the stack.
  const value = useMemo<ProgressContextValue>(
    () => ({
      progress,
      isLoading,
      storageError,
      saveCampaignDraft,
      completeCampaign,
      prepareDailySession,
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
      setTicketDay,
      setPlayerId,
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
      markTutorialSeen,
      markTerrainSeen,
      prepareDailySession,
      progress,
      saveCampaignDraft,
      saveDailyDraft,
      setLanguage,
      setSoundEnabled,
      setBoard3d,
      setReverseDragErases,
      setPlayerName,
      setTicketDay,
      setPlayerId,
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
