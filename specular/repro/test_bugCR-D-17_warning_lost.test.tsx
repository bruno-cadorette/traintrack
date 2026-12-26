/**
 * CR-D-17, symptom half. Starts the real <App/> on a stored save.
 *
 * STATE INJECTION (Level 2): the partly invalid save is made by hand. A valid
 * document has one draft cell changed to a kind this version does not know.
 * test_bugCR-D-17_reachability.test.ts checks whether any version of the app
 * can write such a save itself.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import App from '../App';
import * as locale from '../src/app/locale';
import { getLocalDateKey } from '../src/game/daily';
import { shiftDateKey } from '../src/game/dailyProgress';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress, PROGRESS_STORAGE_KEY } from '../src/storage/progressStorage';

// The library's own Jest mock: without it the provider waits for a native layout.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const WARNING = 'Certaines données locales invalides ont été ignorées.';
const WRITE_MS = 60;
const today = getLocalDateKey();
const say = (label: string, value: unknown) =>
  process.stdout.write(`  ${label}: ${JSON.stringify(value)}\n`);

function save({ day, damaged }: { day: string; damaged: boolean }): string {
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  document.playerId = 'abcdefghijklmnopqrstuvwx';
  document.ticketDay = { date: day, startTickets: 0 };
  document.campaignDrafts['campaign-001'] = {
    puzzleId: 'campaign-001',
    grid: [{ kind: 'uncertain' }, { kind: 'unknown' }],
    elapsedMs: 90_000,
  };
  const raw = JSON.stringify(document);
  return damaged ? raw.replace('"kind":"uncertain"', '"kind":"signal"') : raw;
}

const stored = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY)) ?? 'null');
const setItem = AsyncStorage.setItem as jest.Mock;
const plainSetItem = setItem.getMockImplementation() as any;
const pause = (ms: number) => act(async () => new Promise<void>((done) => setTimeout(done, ms)));

beforeEach(async () => {
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as any;
  await AsyncStorage.clear();
  setItem.mockClear();
  // A device write takes some time; the app's own logic is untouched.
  setItem.mockImplementation(async (key: string, value: string) => {
    await new Promise((done) => setTimeout(done, WRITE_MS));
    return plainSetItem(key, value);
  });
});

async function launch(raw: string) {
  await plainSetItem(PROGRESS_STORAGE_KEY, raw);
  const drawn = jest.spyOn(locale, 'translateStorageError');
  const app = render(<App />);
  await waitFor(() => expect(app.queryByLabelText('Configuration')).toBeTruthy());
  const visible: boolean[] = [];
  for (let sample = 0; sample < 12; sample += 1) {
    visible.push(app.queryByText(WARNING) !== null);
    await pause(20);
  }
  const result = {
    drawnAtLeastOnce: drawn.mock.calls.some(([message]) => message === WARNING),
    warningSampledEvery20ms: visible.map((seen) => (seen ? 'W' : '.')).join(''),
    writesAtStartup: setItem.mock.calls.length,
    storedDrafts: Object.keys((await stored()).campaignDrafts),
    allKeys: await AsyncStorage.getAllKeys(),
  };
  drawn.mockRestore();
  app.unmount();
  return result;
}

it('A. damaged save, first launch of a new day', async () => {
  const first = await launch(save({ day: shiftDateKey(today, -1), damaged: true }));
  say('A first launch ', first);
  setItem.mockClear();
  const second = await launch((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY)) as string);
  say('A second launch', second);
  expect(first.drawnAtLeastOnce).toBe(true);
  expect(first.warningSampledEvery20ms.endsWith('.')).toBe(true);
  expect(first.storedDrafts).toEqual([]);
  expect(second.drawnAtLeastOnce).toBe(false);
}, 30_000);

it('B. control: same damaged save, day already opened', async () => {
  const result = await launch(save({ day: today, damaged: true }));
  say('B', result);
  expect(result.warningSampledEvery20ms).toBe('WWWWWWWWWWWW');
  expect(result.storedDrafts).toEqual(['campaign-001']);
}, 30_000);

it('C. control: intact save, first launch of a new day', async () => {
  const result = await launch(save({ day: shiftDateKey(today, -1), damaged: false }));
  say('C', result);
  expect(result.drawnAtLeastOnce).toBe(false);
  expect(result.storedDrafts).toEqual(['campaign-001']);
}, 30_000);

it('D. control: on a day already opened, any player change clears and overwrites too', async () => {
  await plainSetItem(PROGRESS_STORAGE_KEY, save({ day: today, damaged: true }));
  const wrapper = ({ children }: PropsWithChildren) => (
    <ProgressProvider>
      <LeaderboardSync />
      {children}
    </ProgressProvider>
  );
  const hook = renderHook(() => useProgress(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await pause(100);
  const before = hook.result.current.storageError;
  await act(async () => {
    await hook.result.current.setSoundEnabled(false);
  });
  say('D', {
    before,
    after: hook.result.current.storageError,
    storedDrafts: Object.keys((await stored()).campaignDrafts),
  });
  expect(before).toBe(WARNING);
  expect(hook.result.current.storageError).toBeNull();
}, 30_000);
