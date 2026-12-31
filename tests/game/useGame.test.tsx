import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';

import { createGameState } from '../../src/game/reducer';
import { playSound } from '../../src/game/sounds';
import * as rules from '../../src/game/rules';
import { useGame } from '../../src/game/useGame';
import { createEmptyProgress } from '../../src/storage/progressStorage';
import { useProgress } from '../../src/state/ProgressProvider';
import { railCell } from '../../src/game/types';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';
import { mockProgressContext } from '../mocks';

const HORIZONTAL = railCell(['west', 'east']);

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
}));

jest.mock('../../src/game/sounds', () => ({
  playSound: jest.fn(),
}));

/** The time read by both clocks: the phone's and the one that only moves forward. */
let mockNowMs = 0;
jest.mock('../../src/game/clock', () => ({ monotonicNow: () => mockNowMs }));

jest.mock('../../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);
const puzzle = FULL_LINE_TEST_PUZZLE;

beforeEach(() => {
  jest.mocked(Haptics.impactAsync).mockClear();
  jest.mocked(playSound).mockClear();
  mockedUseProgress.mockReturnValue(mockProgressContext());
  mockNowMs = 1735689600000;
  jest.spyOn(Date, 'now').mockImplementation(() => mockNowMs);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useGame', () => {
  it('updates a cell while reusing the analysis computed for that grid', async () => {
    const analyzeGrid = jest.spyOn(rules, 'analyzeGrid');
    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    analyzeGrid.mockClear();

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));

    expect(result.current.state.grid[1]?.kind).toBe('uncertain');
    expect(Haptics.impactAsync).toHaveBeenCalledWith(
      Haptics.ImpactFeedbackStyle.Light,
    );
    expect(analyzeGrid).toHaveBeenCalledTimes(1);
    analyzeGrid.mockRestore();
  });

  it('vibre uniquement quand la pose ou l’effacement modifie la case', async () => {
    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);

    act(() => result.current.dispatch({ type: 'selectTool', tool: 'empty' }));
    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(2);

    act(() => {
      result.current.dispatch({ type: 'selectTool', tool: 'erase' });
      result.current.dispatch({ type: 'paintCell', index: 1 });
    });

    expect(result.current.state.grid[1]?.kind).toBe('unknown');
    expect(Haptics.impactAsync).toHaveBeenCalledTimes(3);
  });

  it('joue un son adapté à chaque action qui modifie la partie', async () => {
    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));

    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(playSound).toHaveBeenLastCalledWith('mark', true);

    act(() => result.current.dispatch({ type: 'undo' }));
    expect(playSound).toHaveBeenLastCalledWith('tap', true);

    act(() => result.current.dispatch({ type: 'selectTool', tool: 'empty' }));
    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(playSound).toHaveBeenLastCalledWith('mark', true);

    act(() => result.current.dispatch({ type: 'selectTool', tool: 'erase' }));
    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(playSound).toHaveBeenLastCalledWith('erase', true);

    const callCount = jest.mocked(playSound).mock.calls.length;
    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));
    expect(playSound).toHaveBeenCalledTimes(callCount);
  });

  it('transmet le réglage qui coupe le son', async () => {
    const progress = createEmptyProgress();
    progress.settings.soundEnabled = false;
    mockedUseProgress.mockReturnValue({
      ...mockedUseProgress(),
      progress,
    });

    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    act(() => result.current.dispatch({ type: 'paintCell', index: 1 }));

    expect(playSound).toHaveBeenCalledWith('mark', false);
  });

  it('respecte le réglage qui désactive la vibration', async () => {
    const progress = createEmptyProgress();
    progress.settings.vibrationEnabled = false;
    mockedUseProgress.mockReturnValue(mockProgressContext({ progress }));

    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));

    expect(Haptics.impactAsync).not.toHaveBeenCalled();
  });

  it('restores and saves the daily timer start with the draft', async () => {
    const date = '2025-01-01';
    const startedAtMs = 1735689600000;
    const saveDailyDraft = jest.fn(async () => true);
    mockedUseProgress.mockReturnValue(mockProgressContext({
      saveDailyDraft,
      getDailyDraft: () => ({
        date,
        puzzleId: puzzle.id,
        grid: createGameState(puzzle).grid,
        startedAtMs,
      }),
    }));

    const { result } = renderHook(() => useGame({ mode: 'daily', puzzle, date }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    mockNowMs = startedAtMs + 60000;
    expect(result.current.getElapsedMs()).toBe(60000);

    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));

    expect(saveDailyDraft).toHaveBeenCalledWith(
      date,
      puzzle.id,
      expect.any(Array),
      startedAtMs,
      { elapsedMs: 60000 },
    );
  });

  it('records the daily completion time from the saved session start', async () => {
    const date = '2025-01-01';
    mockNowMs = 10000;
    const completeDaily = jest.fn(async () => true);
    mockedUseProgress.mockReturnValue(mockProgressContext({ completeDaily }));

    const { result } = renderHook(() => useGame({ mode: 'daily', puzzle, date }));

    await waitFor(() => expect(result.current.isReady).toBe(true));
    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));
    mockNowMs = 15000;
    act(() => result.current.dispatch({ type: 'setCell', index: 2, cell: HORIZONTAL }));

    expect(completeDaily).toHaveBeenCalledTimes(1);
    expect(completeDaily).toHaveBeenCalledWith(date, puzzle.id, 5000);
    expect(result.current.completionDurationMs).toBe(5000);
  });

  it('awards campaign stars from the play time and hint use', async () => {
    mockNowMs = 100000;
    const base = mockedUseProgress();
    const completeCampaign = jest.fn(async () => true);
    const saveCampaignDraft = jest.fn(async () => true);
    // 30 seconds already played in an earlier session, no hint yet.
    mockedUseProgress.mockReturnValue({
      ...base,
      completeCampaign,
      saveCampaignDraft,
      getCampaignDraft: () => ({
        puzzleId: puzzle.id,
        grid: createGameState(puzzle).grid,
        elapsedMs: 30000,
      }),
    });

    const { result } = renderHook(() => useGame({ mode: 'campaign', puzzle }));
    await waitFor(() => expect(result.current.isReady).toBe(true));

    mockNowMs = 105000;
    act(() => result.current.markHintUsed());
    expect(result.current.hintUsed).toBe(true);
    expect(saveCampaignDraft).toHaveBeenLastCalledWith(puzzle.id, expect.any(Array), {
      elapsedMs: 35000,
      hintUsed: true,
      untouched: true,
    });

    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));
    mockNowMs = 110000;
    act(() => result.current.dispatch({ type: 'setCell', index: 2, cell: HORIZONTAL }));

    // 40 s is under the 47 s target of a 3×3 board, but the hint costs a star.
    expect(completeCampaign).toHaveBeenCalledWith(puzzle.id, 2);
    expect(result.current.campaignResult).toMatchObject({
      stars: 2,
      noHint: false,
      underTarget: true,
    });
    expect(result.current.completionDurationMs).toBe(40000);
  });

  it('keeps archive games apart from the daily puzzle', async () => {
    const date = '2025-03-04';
    mockNowMs = 20000;
    const base = mockedUseProgress();
    const saveArchiveDraft = jest.fn(async () => true);
    const completeArchive = jest.fn(async () => true);
    const saveDailyDraft = jest.fn(async () => true);
    mockedUseProgress.mockReturnValue({
      ...base,
      completeArchive,
      saveArchiveDraft,
      saveDailyDraft,
    });

    const { result } = renderHook(() => useGame({ mode: 'archive', puzzle, date }));
    await waitFor(() => expect(result.current.isReady).toBe(true));

    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));
    expect(saveArchiveDraft).toHaveBeenLastCalledWith(date, puzzle.id, expect.any(Array), 20000, {
      elapsedMs: 0,
    });
    act(() => result.current.dispatch({ type: 'setCell', index: 2, cell: HORIZONTAL }));

    expect(completeArchive).toHaveBeenCalledWith(date, puzzle.id, 0);
    expect(saveDailyDraft).not.toHaveBeenCalled();
    expect(result.current.campaignResult).toBeNull();
  });

  it('times the weekly challenge by play time and records it for its week', async () => {
    const week = '2026-W39';
    mockNowMs = 100000;
    const base = mockedUseProgress();
    const saveWeeklyDraft = jest.fn(async () => true);
    const completeWeekly = jest.fn(async () => true);
    const saveDailyDraft = jest.fn(async () => true);
    // Two minutes already spent on the board earlier in the week.
    mockedUseProgress.mockReturnValue({
      ...base,
      completeWeekly,
      saveDailyDraft,
      saveWeeklyDraft,
      getWeeklyDraft: (draftWeek, puzzleId) =>
        draftWeek === week && puzzleId === puzzle.id
          ? { week, puzzleId, grid: createGameState(puzzle).grid, elapsedMs: 120000 }
          : undefined,
    });

    const { result } = renderHook(() => useGame({ mode: 'weekly', puzzle, date: week }));
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.getElapsedMs()).toBe(120000);

    mockNowMs = 105000;
    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));
    expect(saveWeeklyDraft).toHaveBeenCalledWith(
      week,
      puzzle.id,
      expect.any(Array),
      125000,
      false,
    );

    mockNowMs = 110000;
    act(() => result.current.dispatch({ type: 'setCell', index: 2, cell: HORIZONTAL }));

    expect(completeWeekly).toHaveBeenCalledWith(week, puzzle.id, 130000);
    expect(result.current.completionDurationMs).toBe(130000);
    expect(result.current.campaignResult).toBeNull();
    expect(saveDailyDraft).not.toHaveBeenCalled();
  });

  it('resumes the free play draft and counts the solved board', async () => {
    mockNowMs = 50000;
    const base = mockedUseProgress();
    const saveFreeDraft = jest.fn(async () => true);
    const completeFree = jest.fn(async () => true);
    const saveCampaignDraft = jest.fn(async () => true);
    mockedUseProgress.mockReturnValue({
      ...base,
      completeFree,
      saveCampaignDraft,
      saveFreeDraft,
      getFreeDraft: (puzzleId) =>
        puzzleId === puzzle.id
          ? { puzzleId, grid: createGameState(puzzle).grid, elapsedMs: 8000 }
          : undefined,
    });

    const { result } = renderHook(() => useGame({ mode: 'free', puzzle }));
    await waitFor(() => expect(result.current.isReady).toBe(true));
    expect(result.current.getElapsedMs()).toBe(8000);

    mockNowMs = 52000;
    act(() => result.current.dispatch({ type: 'setCell', index: 1, cell: HORIZONTAL }));
    expect(saveFreeDraft).toHaveBeenCalledWith(puzzle.id, expect.any(Array), 10000);
    act(() => result.current.dispatch({ type: 'setCell', index: 2, cell: HORIZONTAL }));

    expect(completeFree).toHaveBeenCalledWith(puzzle.id);
    expect(result.current.completionDurationMs).toBe(10000);
    expect(result.current.campaignResult).toBeNull();
    expect(saveCampaignDraft).not.toHaveBeenCalled();
  });
});
