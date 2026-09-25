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
import {
  AppSettings,
  DailyDraft,
  ProgressDocument,
  SavedDraft,
  createEmptyProgress,
  loadProgress,
  saveProgress,
} from '../storage/progressStorage';
import { Grid } from '../game/types';
import { updateDailyBestTime } from '../game/dailyProgress';

type ProgressContextValue = {
  progress: ProgressDocument;
  isLoading: boolean;
  storageError: string | null;
  saveCampaignDraft: (puzzleId: string, grid: Grid) => Promise<boolean>;
  completeCampaign: (puzzleId: string) => Promise<boolean>;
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
  getCampaignDraft: (puzzleId: string) => SavedDraft | undefined;
  getDailyDraft: (date: string, puzzleId: string) => DailyDraft | undefined;
  isCampaignCompleted: (puzzleId: string) => boolean;
  isDailyCompleted: (date: string) => boolean;
  setLanguage: (language: AppLanguage) => Promise<boolean>;
  setVibrationEnabled: (enabled: boolean) => Promise<boolean>;
  setSoundEnabled: (enabled: boolean) => Promise<boolean>;
  markTutorialSeen: () => Promise<boolean>;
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
    async (puzzleId: string, grid: Grid) => {
      const current = progressRef.current;
      const next: ProgressDocument = {
        ...current,
        campaignDrafts: {
          ...current.campaignDrafts,
          [puzzleId]: { puzzleId, grid },
        },
      };
      return await commit(next);
    },
    [commit],
  );

  const completeCampaign = useCallback(
    async (puzzleId: string) => {
      const current = progressRef.current;
      const campaignDrafts = { ...current.campaignDrafts };
      delete campaignDrafts[puzzleId];
      const next: ProgressDocument = {
        ...current,
        completedCampaignIds: addUnique(current.completedCampaignIds, puzzleId),
        campaignDrafts,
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
      markTutorialSeen,
    }),
    [
      completeCampaign,
      completeDaily,
      isLoading,
      markTutorialSeen,
      prepareDailySession,
      progress,
      saveCampaignDraft,
      saveDailyDraft,
      setLanguage,
      setSoundEnabled,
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
