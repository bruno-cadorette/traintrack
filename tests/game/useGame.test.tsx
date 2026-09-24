import { act, renderHook, waitFor } from '@testing-library/react-native';

import { PUZZLES } from '../../src/content/puzzles';
import { createGameState } from '../../src/game/reducer';
import * as rules from '../../src/game/rules';
import { useGame } from '../../src/game/useGame';
import { createEmptyProgress } from '../../src/storage/progressStorage';
import { useProgress } from '../../src/state/ProgressProvider';

jest.mock('../../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);

beforeEach(() => {
  mockedUseProgress.mockReturnValue({
    progress: createEmptyProgress(),
    isLoading: false,
    storageError: null,
    saveCampaignDraft: jest.fn(async () => true),
    completeCampaign: jest.fn(async () => true),
    prepareDailySession: jest.fn(async () => true),
    saveDailyDraft: jest.fn(async () => true),
    completeDaily: jest.fn(async () => true),
    getCampaignDraft: () => undefined,
    getDailyDraft: () => undefined,
    isCampaignCompleted: () => false,
    isDailyCompleted: () => false,
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useGame', () => {
  it('updates a cell while reusing the analysis computed for that grid', async () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }

    const analyzeGrid = jest.spyOn(rules, 'analyzeGrid');
    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    analyzeGrid.mockClear();

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));

    expect(result.current.state.grid[1]?.kind).toBe('rail');
    expect(analyzeGrid).toHaveBeenCalledTimes(1);
    analyzeGrid.mockRestore();
  });

  it('restores and saves the daily timer start with the draft', async () => {
    const puzzle = PUZZLES[0];
    if (!puzzle) {
      throw new Error('Puzzle de test absent');
    }
    const date = '2025-01-01';
    const startedAtMs = 1735689600000;
    const saveDailyDraft = jest.fn(async () => true);
    mockedUseProgress.mockReturnValue({
      progress: createEmptyProgress(),
      isLoading: false,
      storageError: null,
      saveCampaignDraft: jest.fn(async () => true),
      completeCampaign: jest.fn(async () => true),
      prepareDailySession: jest.fn(async () => true),
      saveDailyDraft,
      completeDaily: jest.fn(async () => true),
      getCampaignDraft: () => undefined,
      getDailyDraft: () => ({
        date,
        puzzleId: puzzle.id,
        grid: createGameState(puzzle).grid,
        startedAtMs,
      }),
      isCampaignCompleted: () => false,
      isDailyCompleted: () => false,
    });

    const { result } = renderHook(() => useGame({ mode: 'daily', puzzle, date }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.dailyStartedAtMs).toBe(startedAtMs);

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));

    expect(saveDailyDraft).toHaveBeenCalledWith(
      date,
      puzzle.id,
      expect.any(Array),
      startedAtMs,
    );
  });
});
