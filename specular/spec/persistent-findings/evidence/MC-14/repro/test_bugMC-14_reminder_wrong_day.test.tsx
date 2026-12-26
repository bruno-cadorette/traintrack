/**
 * MC-14: after midnight in the foreground, reminders are planned for the wrong day.
 *
 * Level 0 (black box). The real, unmodified <App /> is driven only through its
 * buttons, its board and the phone's AppState. Replaced: native modules and the
 * clock. The notification scheduler below keeps what the app schedules and
 * delivers it when its time comes, as Android and iOS do.
 *
 * Each test asserts what the app DOES. Tests named BUG pass when the wrong
 * outcome happens; tests named CONTROL pass when the outcome is right.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { DeviceEventEmitter } from 'react-native';

import App from '../App';
import { FEATURES } from '../src/app/features';
import { getDailySelectionForDate } from '../src/content/daily';
import { getPuzzleById } from '../src/content/puzzles';
import { getLocalDateKey } from '../src/game/daily';
import { getDailyProgressSummary } from '../src/game/dailyProgress';
import {
  createEmptyProgress,
  loadProgress,
  ProgressDocument,
  saveProgress,
} from '../src/storage/progressStorage';

// React Native's jest preset replaces AppState with a stub that never calls back.
jest.mock('react-native/Libraries/AppState/AppState', () =>
  jest.requireActual('react-native/Libraries/AppState/AppState'),
);
jest.mock('react-native/src/private/specs_DEPRECATED/modules/NativeAppState', () => ({
  __esModule: true,
  default: {
    getConstants: () => ({ initialAppState: 'active' }),
    getCurrentAppState: (done: (state: { app_state: string }) => void) => done({ app_state: 'active' }),
    addListener: () => undefined,
    removeListeners: () => undefined,
  },
}));

type Reminder = { at: number; body: string };
let scheduled: Reminder[] = [];
let rung: { when: string; body: string; dayAlreadySolved: boolean }[] = [];
let screen: ReturnType<typeof render>;

const day = (n: number, h = 0, m = 0, s = 0) => new Date(2026, 9, 12 + n, h, m, s);
const key = (n: number) => getLocalDateKey(day(n));
const stamp = (at: number) => {
  const d = new Date(at);
  return `${getLocalDateKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const upcoming = () => [...scheduled].sort((a, b) => a.at - b.at).map(({ at }) => stamp(at));
const stored = async (): Promise<ProgressDocument> => (await loadProgress()).document;
const say = (text: string) => process.stdout.write(`    ${text}\n`);

async function settle() {
  await act(async () => {
    for (let i = 0; i < 60; i += 1) await Promise.resolve();
  });
}

/** The phone delivers every reminder whose time has come. */
async function deliver() {
  const due = scheduled.filter(({ at }) => at <= Date.now());
  scheduled = scheduled.filter(({ at }) => at > Date.now());
  const { completedDaily } = await stored();
  for (const { at, body } of due.sort((a, b) => a.at - b.at)) {
    const dayAlreadySolved = Boolean(completedDaily[getLocalDateKey(new Date(at))]);
    rung.push({ when: stamp(at), body, dayAlreadySolved });
    say(`${stamp(at)}  >> NOTIFICATION "${body}" (that day's puzzle solved: ${dayAlreadySolved})`);
  }
}

/** Time in the foreground: the app's timers run. */
async function playUntil(to: Date) {
  while (Date.now() < to.getTime()) {
    await act(async () => {
      jest.advanceTimersByTime(Math.min(60_000, to.getTime() - Date.now()));
    });
    await settle();
    await deliver();
  }
}
async function appState(state: 'active' | 'background') {
  act(() => {
    DeviceEventEmitter.emit('appStateDidChange', { app_state: state });
  });
  await settle();
  say(`${stamp(Date.now())}  app goes to ${state}; queue: ${upcoming().join(', ')}`);
}
/** Time in the background: no app code runs, the phone still delivers. */
async function sleepUntil(to: Date) {
  jest.setSystemTime(to);
  await deliver();
}

async function launch(at: Date, change: (document: ProgressDocument) => void = () => undefined) {
  jest.setSystemTime(at);
  const document = { ...createEmptyProgress(), tutorialSeen: true };
  change(document);
  await saveProgress(document);
  screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await settle();
  // The player turns the reminder on in the settings (default hour: 18).
  await tap('Configuration');
  await tap('Rappel quotidien');
  await tap('Fermer les paramètres');
  expect((await stored()).settings).toMatchObject({ reminderEnabled: true, reminderHour: 18 });
  say(`${stamp(Date.now())}  reminders on; queue: ${upcoming().join(', ')}`);
}

async function tap(name: string) {
  const target = [...screen.queryAllByLabelText(name), ...screen.queryAllByText(name)][0];
  if (!target) throw new Error(`nothing on screen reads "${name}"`);
  await act(async () => {
    fireEvent.press(target);
  });
  await settle();
}

/** One finger stroke along the route of day n's puzzle, between two shares of it. */
async function draw(n: number, from: number, to: number) {
  const puzzle = getPuzzleById(getDailySelectionForDate(key(n)).puzzleId)!;
  const route = puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);
  const last = route.length - 1;
  const cells = route.slice(Math.floor(from * last), Math.floor(to * last) + 1);
  const cell = (index: number) =>
    screen.UNSAFE_root.findAll(
      ({ props }) => props.index === index && typeof props.onDragStart === 'function',
    )[0]!;
  const size = cell(cells[0]!).props.size as number;
  const at = (index: number) => ({
    pageX: ((index % puzzle.columns) + 0.5) * size,
    pageY: (Math.floor(index / puzzle.columns) + 0.5) * size,
  });
  const finger = within(cell(cells[0]!)).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  act(() => {
    fireEvent(finger, 'pressIn', {
      nativeEvent: { ...at(cells[0]!), locationX: size / 2, locationY: size / 2 },
    });
  });
  for (const index of cells.slice(1)) {
    act(() => {
      fireEvent(finger, 'touchMove', { nativeEvent: at(index) });
    });
  }
  act(() => {
    fireEvent(finger, 'touchEnd', { nativeEvent: at(cells[cells.length - 1]!) });
  });
  await settle();
}

beforeEach(async () => {
  jest.useFakeTimers({
    now: day(1, 20),
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate', 'clearImmediate', 'performance'],
  });
  await AsyncStorage.clear();
  scheduled = [];
  rung = [];
  // As in a development or store build (features.ts); jest-expo poses as Expo Go.
  FEATURES.dailyReminders = true;
  // No request may leave the test.
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  jest.mocked(Notifications.cancelAllScheduledNotificationsAsync).mockImplementation(async () => {
    scheduled = [];
  });
  jest.mocked(Notifications.scheduleNotificationAsync).mockImplementation(async (request) => {
    const { date } = request.trigger as { date: Date };
    scheduled.push({ at: date.getTime(), body: String(request.content.body) });
    return `reminder-${date.getTime()}`;
  });
  say(`--- ${expect.getState().currentTestName}`);
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

const streakOfThree = (document: ProgressDocument) => {
  for (const n of [-2, -1, 0]) {
    document.completedDaily[key(n)] = getDailySelectionForDate(key(n)).puzzleId;
    document.dailyBestTimes[key(n)] = 60_000;
  }
};

describe('(a) today, opened after midnight, is solved', () => {
  it('BUG: the reminder of the solved day still rings', async () => {
    await launch(day(1, 23, 50));
    await playUntil(day(2, 0, 5));
    await tap('Puzzle du jour');
    await draw(2, 0, 1);
    expect((await stored()).completedDaily[key(2)]).toBeTruthy();
    say(`${stamp(Date.now())}  solved the puzzle of ${key(2)}; queue: ${upcoming().join(', ')}`);

    await appState('background');
    await sleepUntil(day(2, 18, 0, 1));
    expect(rung).toEqual([
      expect.objectContaining({ when: `${key(2)} 18:00`, dayAlreadySolved: true }),
    ]);
    say(`expected: no notification on ${key(2)}; actual: 1`);
  });

  it('CONTROL: same steps, but the app was resumed after midnight: it does not ring', async () => {
    await launch(day(1, 23, 50));
    await appState('background');
    await sleepUntil(day(2, 0, 4));
    await appState('active');
    await playUntil(day(2, 0, 5));
    await tap('Puzzle du jour');
    await draw(2, 0, 1);
    expect((await stored()).completedDaily[key(2)]).toBeTruthy();
    say(`${stamp(Date.now())}  solved the puzzle of ${key(2)}; queue: ${upcoming().join(', ')}`);

    await appState('background');
    await sleepUntil(day(2, 18, 0, 1));
    expect(rung).toEqual([]);
  });
});

describe("(b) yesterday's puzzle is finished after midnight", () => {
  it('BUG: the new, unsolved day gets no reminder, and the streak is lost', async () => {
    await launch(day(1, 23, 50), streakOfThree);
    await tap('Puzzle du jour');
    await draw(1, 0, 0.5);
    await playUntil(day(2, 0, 5));
    expect(upcoming()[0]).toBe(`${key(2)} 18:00`);
    say(`${stamp(Date.now())}  still playing ${key(1)}; queue: ${upcoming().join(', ')}`);
    await draw(1, 0.5, 1);
    const { completedDaily } = await stored();
    expect(completedDaily[key(1)]).toBeTruthy();
    expect(completedDaily[key(2)]).toBeUndefined();
    say(`${stamp(Date.now())}  solved the puzzle of ${key(1)}; queue: ${upcoming().join(', ')}`);

    await appState('background');
    await sleepUntil(day(2, 23, 59, 59));
    expect(rung).toEqual([]);
    say(`expected: a notification on ${key(2)} at 18:00 (4-day streak at stake); actual: none`);

    await sleepUntil(day(3, 18, 0, 1));
    const after = await stored();
    const { currentStreak } = getDailyProgressSummary(after.completedDaily, after.dailyBestTimes, key(3));
    expect(currentStreak).toBe(0);
    expect(rung).toEqual([
      { when: `${key(3)} 18:00`, body: expect.stringContaining('4 jours en jeu'), dayAlreadySolved: false },
    ]);
    say(`the first reminder comes on ${key(3)}, promises a 4-day streak; the streak is ${currentStreak}`);
  });

  it('CONTROL: same puzzle finished before midnight: the next day rings', async () => {
    await launch(day(1, 23, 50), streakOfThree);
    await tap('Puzzle du jour');
    await draw(1, 0, 0.5);
    await playUntil(day(1, 23, 55));
    await draw(1, 0.5, 1);
    expect((await stored()).completedDaily[key(1)]).toBeTruthy();
    say(`${stamp(Date.now())}  solved the puzzle of ${key(1)}; queue: ${upcoming().join(', ')}`);

    await appState('background');
    await sleepUntil(day(2, 18, 0, 1));
    expect(rung).toEqual([
      { when: `${key(2)} 18:00`, body: expect.stringContaining('4 jours en jeu'), dayAlreadySolved: false },
    ]);
  });

  it('MASK CHECK: only reopening the app before the hour repairs the queue', async () => {
    await launch(day(1, 23, 50), streakOfThree);
    await tap('Puzzle du jour');
    await playUntil(day(2, 0, 5));
    await draw(1, 0, 1);
    expect((await stored()).completedDaily[key(1)]).toBeTruthy();
    // Nothing repairs it while the app stays open, however long.
    await playUntil(day(2, 1, 0));
    expect(upcoming()[0]).toBe(`${key(3)} 18:00`);
    await appState('background');
    await sleepUntil(day(2, 9));
    await appState('active');
    expect(upcoming()[0]).toBe(`${key(2)} 18:00`);
  });
});
