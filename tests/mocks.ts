import { createGameState } from '../src/game/reducer';
import { analyzeGrid } from '../src/game/rules';
import type { PuzzleDefinition } from '../src/game/types';
import type { useGame } from '../src/game/useGame';
import type { useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress } from '../src/storage/progressStorage';

type ProgressContext = ReturnType<typeof useProgress>;
type Game = ReturnType<typeof useGame>;

const saved = () => jest.fn(async () => true);

/** What `useProgress` gives a new player whose every change is saved. */
export function mockProgressContext(overrides: Partial<ProgressContext> = {}): ProgressContext {
  return {
    progress: createEmptyProgress(),
    isLoading: false,
    canPersist: true,
    importCount: 0,
    storageError: null,
    saveCampaignDraft: saved(),
    completeCampaign: saved(),
    saveDailyDraft: saved(),
    completeDaily: saved(),
    getCampaignDraft: () => undefined,
    getDailyDraft: () => undefined,
    isCampaignCompleted: () => false,
    isDailyCompleted: () => false,
    setLanguage: saved(),
    setVibrationEnabled: saved(),
    setSoundEnabled: saved(),
    setBoard3d: saved(),
    setReverseDragErases: saved(),
    setPlayerName: saved(),
    beginTicketDay: saved(),
    setPlayerId: saved(),
    markLeaderboardRemoved: saved(),
    replaceProgress: saved(),
    markTutorialSeen: saved(),
    markTerrainSeen: saved(),
    saveWeeklyDraft: saved(),
    completeWeekly: saved(),
    getWeeklyDraft: () => undefined,
    saveFreeDraft: saved(),
    completeFree: saved(),
    saveHellDraft: saved(),
    completeHell: saved(),
    getHellDraft: () => undefined,
    getFreeDraft: () => undefined,
    saveArchiveDraft: saved(),
    completeArchive: saved(),
    getArchiveDraft: () => undefined,
    getCampaignStars: () => undefined,
    setReminder: saved(),
    buyCosmetic: saved(),
    equipCosmetic: saved(),
    setThemeMode: saved(),
    markAchievementsSeen: saved(),
    ...overrides,
  };
}

/** What `useGame` gives for a board that has just been opened. */
export function mockGame(puzzle: PuzzleDefinition, overrides: Partial<Game> = {}): Game {
  const state = createGameState(puzzle);
  return {
    state,
    analysis: analyzeGrid(puzzle, state.grid),
    dispatch: jest.fn(),
    setActive: jest.fn(),
    sessionId: 1,
    getElapsedMs: () => 0,
    completionDurationMs: null,
    hintUsed: false,
    markHintUsed: jest.fn(),
    campaignResult: null,
    isReady: true,
    canUndo: false,
    canRedo: false,
    hasStorageError: null,
    ...overrides,
  };
}

/** A navigation object for a screen drawn on its own; pass it with `as never`. */
export function mockNavigation() {
  return {
    addListener: jest.fn((_event: string, _listener: () => void) => jest.fn()),
    goBack: jest.fn(),
    isFocused: jest.fn(() => true),
    navigate: jest.fn(),
    popTo: jest.fn(),
    popToTop: jest.fn(),
    replace: jest.fn(),
  };
}
