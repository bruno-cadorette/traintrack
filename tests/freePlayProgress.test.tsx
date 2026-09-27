import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import { createGameState } from '../src/game/reducer';
import { getEarnedTickets, TICKETS_PER_FREE } from '../src/game/wallet';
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

it('pays a few tickets per free board of 6×6 or more', () => {
  const progress = createEmptyProgress();
  const before = getEarnedTickets(progress);
  progress.freeSolves = { '4x4': 20, '6x6': 2, '8x8': 1 };

  expect(TICKETS_PER_FREE).toBe(5);
  expect(getEarnedTickets(progress) - before).toBe(3 * TICKETS_PER_FREE);
});

it('keeps one free draft and counts each solved board once', async () => {
  const { result } = await renderProgress();
  const grid = createGameState(FULL_LINE_TEST_PUZZLE).grid;
  const first = 'free-6x6-t-aaa111';
  const second = 'free-6x6-t-bbb222';

  await act(async () => {
    await result.current.saveFreeDraft(first, grid, 5000);
  });
  expect(result.current.getFreeDraft(first)).toEqual({ puzzleId: first, grid, elapsedMs: 5000 });

  // Starting another board replaces the one on the table.
  await act(async () => {
    await result.current.saveFreeDraft(second, grid, 1000);
  });
  expect(result.current.getFreeDraft(first)).toBeUndefined();
  expect(result.current.getFreeDraft(second)?.elapsedMs).toBe(1000);

  await act(async () => {
    await result.current.completeFree(second);
  });
  expect(result.current.progress.freeDraft).toBeNull();
  expect(result.current.progress.freeSolves).toEqual({ '6x6': 1 });
  expect(result.current.progress.freeLastSolvedId).toBe(second);

  // Restarting and solving the same board again does not pay twice.
  await act(async () => {
    await result.current.completeFree(second);
  });
  expect(result.current.progress.freeSolves).toEqual({ '6x6': 1 });

  await act(async () => {
    await result.current.completeFree('free-4x4-n-ccc333');
  });
  expect(result.current.progress.freeSolves).toEqual({ '6x6': 1, '4x4': 1 });
});
