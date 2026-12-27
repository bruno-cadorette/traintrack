import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { getWeeklySelection } from '../src/content/weekly';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

/* The whole app, with its real navigation: what happens to a game left under other screens. */

const originalFetch = globalThis.fetch;

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function go(action: () => void) {
  act(action);
  // The transition to the next screen.
  await pass(1000);
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

const stack = () => navigationRef.getRootState()!.routes.map(({ name }) => name);

async function start() {
  const screen = render(<App />);
  act(() => {
    // First layout pass of the native SafeAreaProvider.
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
  return screen;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  // Nothing may reach a real server.
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  await AsyncStorage.clear();
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

it('stops a game’s clock under another screen, and closes the game on the way to the menu', async () => {
  const { puzzleId, week } = getWeeklySelection(new Date());
  const screen = await start();
  expect(stack()).toEqual(['Home']);

  await go(() => navigationRef.navigate('Game', { mode: 'weekly', puzzleId, date: week }));
  await pass(10_000);
  await go(() => navigationRef.navigate('Tutorial'));
  const played = (await stored()).weeklyDraft!.elapsedMs!;
  expect(played).toBeGreaterThanOrEqual(10_000);
  expect(played).toBeLessThanOrEqual(12_000);

  // A long lesson does not count as time spent on the weekly board.
  await pass(600_000);
  await go(() => navigationRef.goBack());
  expect(stack()).toEqual(['Home', 'Game']);
  await go(() => navigationRef.goBack());
  expect(stack()).toEqual(['Home']);
  expect((await stored()).weeklyDraft!.elapsedMs!).toBeLessThanOrEqual(played + 2_500);
  screen.unmount();
});
