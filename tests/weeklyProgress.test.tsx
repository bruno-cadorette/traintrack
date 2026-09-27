import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import { createGameState } from '../src/game/reducer';
import { getEarnedTickets, TICKETS_PER_WEEKLY } from '../src/game/wallet';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { FULL_LINE_TEST_PUZZLE } from './puzzleFixtures';

const wrapper = ({ children }: PropsWithChildren) => (
  <ProgressProvider>{children}</ProgressProvider>
);

async function renderProgress() {
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
  const hook = renderHook(() => useProgress(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
}

it('pays tickets once per weekly challenge beaten', () => {
  const progress = createEmptyProgress();
  const before = getEarnedTickets(progress);
  progress.weeklyBestTimes = { '2026-W38': 400000, '2026-W39': 300000 };

  expect(TICKETS_PER_WEEKLY).toBe(100);
  expect(getEarnedTickets(progress) - before).toBe(2 * TICKETS_PER_WEEKLY);
});

it('saves the weekly draft, then keeps the best time once it is beaten', async () => {
  const { result } = await renderProgress();
  const week = '2026-W39';
  const puzzleId = 'weekly-2026-W39';
  const grid = createGameState(FULL_LINE_TEST_PUZZLE).grid;

  await act(async () => {
    await result.current.saveWeeklyDraft(week, puzzleId, grid, 42000);
  });
  expect(result.current.getWeeklyDraft(week, puzzleId)).toEqual({
    week,
    puzzleId,
    grid,
    elapsedMs: 42000,
  });
  expect(result.current.getWeeklyDraft('2026-W40', puzzleId)).toBeUndefined();

  await act(async () => {
    await result.current.completeWeekly(week, puzzleId, 300000);
  });
  expect(result.current.progress.weeklyDraft).toBeNull();
  expect(result.current.progress.weeklyBestTimes).toEqual({ [week]: 300000 });

  // A slower replay keeps the record; a faster one replaces it.
  await act(async () => {
    await result.current.completeWeekly(week, puzzleId, 400000);
  });
  expect(result.current.progress.weeklyBestTimes[week]).toBe(300000);
  await act(async () => {
    await result.current.completeWeekly(week, puzzleId, 200000);
  });
  expect(result.current.progress.weeklyBestTimes[week]).toBe(200000);
});
