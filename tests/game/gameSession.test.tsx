import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import { getCampaignTargetMs } from '../../src/game/stars';
import { GameMode, useGame } from '../../src/game/useGame';
import { railCell } from '../../src/game/types';
import { ProgressProvider, useProgress } from '../../src/state/ProgressProvider';
import {
  createEmptyProgress,
  isUnderWay,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../../src/storage/progressStorage';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

/*
 * Whole games: the real `useGame` on the real progress and storage. The board
 * is won by laying a rail on cells 1 and 2.
 */

const mockClock = { ms: 0 };
jest.mock('../../src/game/clock', () => ({ monotonicNow: () => mockClock.ms }));
jest.mock('../../src/game/sounds', () => ({ playSound: jest.fn() }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
}));

const puzzle = FULL_LINE_TEST_PUZZLE;
const HORIZONTAL = railCell(['west', 'east']);
const DATE = '2026-11-06';
const WEEK = '2026-W45';
const NOON = new Date(2026, 10, 6, 12).getTime();

const wrapper = ({ children }: PropsWithChildren) => (
  <ProgressProvider>{children}</ProgressProvider>
);

/** Both clocks move on. */
async function pass(ms: number) {
  mockClock.ms += ms;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Runs `action`, then lets the saves it started finish. */
async function settled(action: () => void) {
  await act(async () => {
    action();
    await jest.advanceTimersByTimeAsync(0);
  });
}

async function openGame(mode: GameMode, date?: string) {
  const hook = renderHook(
    () => ({
      game: useGame({ mode, puzzle, ...(date ? { date } : {}) }),
      progress: useProgress(),
    }),
    { wrapper },
  );
  await pass(0);
  expect(hook.result.current.game.isReady).toBe(true);
  const rail = (index: number) =>
    settled(() =>
      hook.result.current.game.dispatch({ type: 'setCell', index, cell: HORIZONTAL }),
    );
  return {
    ...hook,
    game: () => hook.result.current.game,
    progress: () => hook.result.current.progress.progress,
    rail,
    win: async () => {
      await rail(1);
      await rail(2);
    },
    close: async () => {
      hook.unmount();
      await pass(0);
    },
  };
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOON });
  mockClock.ms = 1000;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(
    PROGRESS_STORAGE_KEY,
    serializeProgress({ ...createEmptyProgress(), tutorialSeen: true }),
  );
});

afterEach(() => {
  jest.useRealTimers();
});

describe('the clock', () => {
  it('stops while the player is away from the board', async () => {
    const { game, rail, win, progress } = await openGame('weekly', WEEK);
    await rail(1);
    await pass(5000);
    await settled(() => game().setActive(false));
    await pass(3 * 3600_000);
    await settled(() => game().setActive(true));
    await pass(2000);
    await win();

    expect(progress().weeklyBestTimes).toEqual({ [WEEK]: 7000 });
  });

  it('counts the time since the last move when the game is left', async () => {
    const first = await openGame('campaign');
    await first.rail(1);
    await pass(40_000);
    await first.close();
    expect((await stored()).campaignDrafts[puzzle.id]?.elapsedMs).toBe(40_000);

    const second = await openGame('campaign');
    await pass(20_000);
    await second.rail(2);
    expect(second.game().completionDurationMs).toBe(60_000);
    expect(second.game().campaignResult?.underTarget).toBe(60_000 <= getCampaignTargetMs(puzzle));
  });

  it('keeps running on a daily puzzle from its first opening', async () => {
    const first = await openGame('daily', DATE);
    await first.close();
    expect(isUnderWay((await stored()).dailyDraft)).toBe(false);
    await pass(60_000);

    const second = await openGame('daily', DATE);
    await second.win();
    expect(second.progress().dailyBestTimes).toEqual({ [DATE]: 60_000 });
  });

  it('keeps the time played when the phone’s clock is set back', async () => {
    const { rail, win, progress } = await openGame('daily', DATE);
    await rail(1);
    await pass(90_000);
    jest.setSystemTime(NOON - 3600_000);
    await win();

    expect(progress().dailyBestTimes).toEqual({ [DATE]: 90_000 });
  });
});

describe('a board already won', () => {
  it('is not saved as a game under way when a move is undone', async () => {
    const { game, win } = await openGame('daily', DATE);
    await win();
    await settled(() => game().dispatch({ type: 'undo' }));
    await settled(() => game().dispatch({ type: 'redo' }));
    await settled(() => game().dispatch({ type: 'undo' }));
    await pass(0);

    expect((await stored()).completedDaily).toHaveProperty(DATE);
    expect((await stored()).dailyDraft).toBeNull();
  });

  it('starts its next replay at zero after a reset that was not followed by a move', async () => {
    const first = await openGame('daily', DATE);
    await pass(50_000);
    await first.win();
    await settled(() => first.game().dispatch({ type: 'restart' }));
    await first.close();
    await pass(3600_000);

    const second = await openGame('daily', DATE);
    await pass(20_000);
    await second.win();
    expect(second.game().completionDurationMs).toBe(20_000);
    expect(second.progress().dailyBestTimes).toEqual({ [DATE]: 20_000 });
  });

  it('ignores a reset confirmed once the screen is closed', async () => {
    const first = await openGame('daily', DATE);
    await first.win();
    const { dispatch } = first.game();
    await first.close();
    await settled(() => dispatch({ type: 'restart' }));
    await pass(0);
    expect((await stored()).dailyDraft).toBeNull();
  });

  it('gives back the no-hint star when it is restarted', async () => {
    const { game, win, progress } = await openGame('campaign');
    await settled(() => game().markHintUsed());
    // Restarted before the win, the level keeps the hint.
    await settled(() => game().dispatch({ type: 'restart' }));
    expect(game().hintUsed).toBe(true);
    await win();
    expect(progress().campaignStars[puzzle.id]).toBe(2);

    await settled(() => game().dispatch({ type: 'restart' }));
    expect(game().hintUsed).toBe(false);
    await win();
    expect(progress().campaignStars[puzzle.id]).toBe(3);
  });
});

it('starts again from the imported save, and writes nothing old into it', async () => {
  const { result, game, rail } = await openGame('campaign');
  await rail(1);
  await act(async () => {
    await result.current.progress.replaceProgress({
      ...createEmptyProgress(),
      completedCampaignIds: [puzzle.id],
      campaignStars: { [puzzle.id]: 1 },
    });
  });

  expect(game().state.grid[1]?.kind).toBe('unknown');
  expect(game().canUndo).toBe(false);
  await settled(() => game().setActive(false));
  await pass(0);
  expect((await stored()).campaignDrafts).toEqual({});
  expect((await stored()).campaignStars).toEqual({ [puzzle.id]: 1 });
});

it('takes up the newer grid when the same board was played on another screen', async () => {
  const { result, game } = await openGame('weekly', WEEK);
  await settled(() => game().setActive(false));
  const newer = game().state.grid.map((cell, index) => (index === 1 ? HORIZONTAL : cell));
  await act(async () => {
    await result.current.progress.saveWeeklyDraft(WEEK, puzzle.id, newer, 30_000);
  });
  await settled(() => game().setActive(true));

  expect(game().state.grid[1]).toEqual(HORIZONTAL);
  expect(game().getElapsedMs()).toBe(30_000);
  await settled(() => game().setActive(false));
  await pass(0);
  expect((await stored()).weeklyDraft?.grid[1]).toEqual(HORIZONTAL);
});
