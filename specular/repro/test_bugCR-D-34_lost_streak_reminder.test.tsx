/**
 * CR-D-34: the streak reminder promises a streak that is already lost.
 *
 * Level 0, black box. The real <App/> runs on the real expo-notifications
 * JavaScript; only the native modules underneath it are replaced, by a
 * phone that keeps scheduled notifications and shows each one at its time. The
 * player's save is produced by playing: every daily puzzle is solved on the
 * board, and the app is closed (unmounted) between visits.
 *
 * Run with test_bugCR-D-34_run.sh, which copies this file into tests/.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { remindersSupported } from '../src/app/reminders';
import { getDailyPuzzle } from '../src/content/daily';
import { generatePuzzleWithRoute } from '../src/content/generator';
import { PuzzleBoard } from '../src/game/components/PuzzleBoard';
import { getLocalDateKey } from '../src/game/daily';

type Pending = { id: string; at: number; body: string };
type Shown = { at: Date; body: string };

const mockPhone: { pending: Pending[]; shown: Shown[] } = { pending: [], shown: [] };

// The setup file stubs the whole package; use the real JavaScript instead.
jest.mock('expo-notifications', () => jest.requireActual('expo-notifications'));
jest.mock('expo-notifications/build/NotificationScheduler', () => ({
  __esModule: true,
  default: {
    addListener: () => undefined,
    removeListeners: () => undefined,
    cancelAllScheduledNotificationsAsync: async () => {
      mockPhone.pending = [];
    },
    // Android's DateTrigger: fires once at `timestamp`, never when it is already past.
    scheduleNotificationAsync: async (
      id: string,
      content: { body: string },
      trigger: { type: string; timestamp: number },
    ) => {
      if (trigger.type !== 'date') {
        throw new Error(`unexpected trigger ${trigger.type}`);
      }
      if (trigger.timestamp >= Date.now()) {
        mockPhone.pending.push({ id, at: trigger.timestamp, body: content.body });
      }
      return id;
    },
  },
}));
jest.mock('expo-notifications/build/NotificationPermissionsModule', () => ({
  __esModule: true,
  default: {
    getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
    requestPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  },
}));
jest.mock('expo-notifications/build/NotificationChannelManager', () => ({
  __esModule: true,
  default: { setNotificationChannelAsync: async () => null },
}));
// Push topics and channel groups, unused by the app: jest-expo has no stand-in for them.
jest.mock('expo-notifications/build/NotificationChannelGroupManager', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('expo-notifications/build/TopicSubscriptionModule', () => ({
  __esModule: true,
  default: {},
}));

// jest-expo answers "Expo Go", where reminders are off; a development or store build says no.
jest.mock('expo', () => {
  const actual = jest.requireActual('expo');
  return new Proxy(actual, {
    get: (target, key) => (key === 'isRunningInExpoGo' ? () => false : Reflect.get(target, key)),
  });
});

// The provider draws nothing until a device reports its insets; the library's own stand-in.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const FR = 'fr' as const;
const day = (offset: number, hour: number, minute = 0) =>
  new Date(2026, 10, 10 + offset, hour, minute); // day 1 is Tuesday 2026-11-10
const stamp = (date: Date) =>
  `${getLocalDateKey(date)} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
const lines: string[] = [];
const say = (line: string) => lines.push(line);

let app: ReturnType<typeof render> | null = null;

async function settle(ms = 400) {
  for (let step = 0; step < 4; step += 1) {
    await act(async () => {
      jest.advanceTimersByTime(ms / 4);
      for (let turn = 0; turn < 20; turn += 1) {
        await Promise.resolve();
      }
    });
  }
}

/** Time passes with the app closed: the phone shows what falls due. */
function waitUntil(date: Date) {
  expect(app).toBeNull();
  const due = mockPhone.pending
    .filter((item) => item.at <= date.getTime())
    .sort((a, b) => a.at - b.at);
  mockPhone.pending = mockPhone.pending.filter((item) => item.at > date.getTime());
  for (const item of due) {
    mockPhone.shown.push({ at: new Date(item.at), body: item.body });
    say(`${stamp(new Date(item.at))}  PHONE SHOWS  "${item.body}"`);
  }
  jest.setSystemTime(date);
}

async function openApp(date: Date) {
  waitUntil(date);
  app = render(<App />);
  await settle();
  const skip = app.queryByLabelText(t(FR, 'tutorialSkipAccessibility'));
  if (skip) {
    fireEvent.press(skip);
    await settle(1000);
  }
  say(`${stamp(date)}  app opened`);
}

async function closeApp() {
  await settle();
  app?.unmount();
  app = null;
}

async function press(label: string) {
  fireEvent.press(app!.getAllByLabelText(label)[0]!);
  await settle(1000);
}

async function chooseReminder(hour: number) {
  await press(t(FR, 'settings'));
  fireEvent.press(app!.getByLabelText(t(FR, 'reminder')));
  await settle();
  fireEvent.press(app!.getByText(t(FR, 'reminderHour', { hour })));
  await settle();
  say(`${stamp(new Date())}  reminder switched on for ${hour}:00`);
}

function todaysRoute(): number[] {
  const puzzle = getDailyPuzzle(new Date());
  const { route } = generatePuzzleWithRoute({
    id: puzzle.id,
    rows: puzzle.rows,
    columns: puzzle.columns,
    seed: getLocalDateKey(),
  });
  return route.map(({ row, column }) => row * puzzle.columns + column);
}

/** Opens today's puzzle from the menu and draws the track in one stroke. */
async function solveToday(): Promise<string> {
  await press(t(FR, 'dailyPuzzle'));
  act(() => app!.UNSAFE_getByType(PuzzleBoard).props.onDragPath(todaysRoute()));
  await settle();
  expect(await savedDays()).toContain(getLocalDateKey());
  await settle(8000); // the train runs along the track, then the summary opens by itself
  const streak = app!.getByLabelText(new RegExp(`^${t(FR, 'streak')} \\d+`)).props
    .accessibilityLabel as string;
  say(`${stamp(new Date())}  daily puzzle solved; summary screen says "${streak}"`);
  return streak;
}

async function streakOnStatsScreen(): Promise<string> {
  await press(t(FR, 'statsTitle'));
  const tile = app!.getByLabelText(new RegExp(`^${t(FR, 'statsCurrentStreak')} : `)).props
    .accessibilityLabel as string;
  say(`${stamp(new Date())}  statistics screen says "${tile}"`);
  return tile;
}

async function savedDays(): Promise<string[]> {
  for (const key of await AsyncStorage.getAllKeys()) {
    const value = JSON.parse((await AsyncStorage.getItem(key)) ?? 'null');
    if (value?.completedDaily) {
      return Object.keys(value.completedDaily).sort();
    }
  }
  return [];
}

/** Four days in a row, each solved at 08:00: a real 4-day streak. */
async function playFourDays(hour: number) {
  for (let offset = 0; offset < 4; offset += 1) {
    await openApp(day(offset, 8));
    if (offset === 0) {
      await chooseReminder(hour);
      await closeApp();
      await openApp(day(offset, 8, 5));
    }
    await solveToday();
    await closeApp();
  }
}

const streakText = (streak: number) => t(FR, 'reminderStreakBody', { streak });
const shownOn = (offset: number) =>
  mockPhone.shown.filter((item) => getLocalDateKey(item.at) === getLocalDateKey(day(offset, 12)));

const fetchSpy = jest.fn(async () => {
  throw new Error('offline');
});

beforeEach(async () => {
  jest.spyOn(console, 'error').mockImplementation(() => undefined); // animation noise under jest
  jest.useFakeTimers({ now: day(0, 7) });
  await AsyncStorage.clear();
  mockPhone.pending = [];
  mockPhone.shown = [];
  lines.length = 0;
  fetchSpy.mockClear();
  global.fetch = fetchSpy as never;
});

afterEach(() => {
  cleanup();
  app = null;
  process.stdout.write(`\n--- ${expect.getState().currentTestName}\n${lines.join('\n')}\n`);
  expect(fetchSpy).not.toHaveBeenCalled();
  jest.useRealTimers();
});

it('runs the Android build with reminders on', async () => {
  expect(Platform.OS).toBe('android');
  expect(remindersSupported()).toBe(true);
  const Notifications = require('expo-notifications') as typeof import('expo-notifications');
  expect((await Notifications.getPermissionsAsync()).granted).toBe(true);
  // The real package, not the stub of jest.setup.js.
  expect(jest.isMockFunction(Notifications.scheduleNotificationAsync)).toBe(false);
});

describe('today unsolved, app opened after the reminder hour, next day not opened before it', () => {
  // 18:00 is the default hour; the player opens the app from that day's reminder.
  // 09:00 is another offered hour; any later visit without solving is enough.
  it.each([
    { hour: 18, visit: day(4, 18, 5) },
    { hour: 9, visit: day(4, 12, 30) },
  ])('BUG: the $hour:00 reminder announces a streak at stake that is already lost', async ({ hour, visit }) => {
    await playFourDays(hour);

    await openApp(visit); // day 5: looks at the menu, does not solve the puzzle
    expect(shownOn(4).map((item) => item.body)).toEqual([streakText(4)]); // true that day
    await closeApp();

    await openApp(day(5, hour, 1)); // day 6: opened from the reminder
    const reminder = shownOn(5).map((item) => item.body);
    expect(await streakOnStatsScreen()).toBe(`${t(FR, 'statsCurrentStreak')} : 0 jours`);
    await closeApp();

    // The player does what the reminder asks: solves before midnight.
    await openApp(day(5, hour, 5));
    expect(await solveToday()).toBe(`${t(FR, 'streak')} 1 ${t(FR, 'day')}`);
    await closeApp();

    // Correct behaviour: the reminder must not say that a 4-day streak can be saved.
    expect(reminder).toEqual([t(FR, 'reminderBody')]);
  });
});

describe('controls', () => {
  it('opened before the reminder hour on day 5: day 6 gets the plain text', async () => {
    await playFourDays(18);
    await openApp(day(4, 12));
    await closeApp();
    await openApp(day(5, 18, 1));
    expect(shownOn(4).map((item) => item.body)).toEqual([streakText(4)]);
    expect(shownOn(5).map((item) => item.body)).toEqual([t(FR, 'reminderBody')]);
    await closeApp();
  });

  it('opened again on day 6 before the hour: the wrong text is replaced in time', async () => {
    await playFourDays(18);
    await openApp(day(4, 18, 5));
    await closeApp();
    await openApp(day(5, 10));
    await closeApp();
    await openApp(day(5, 18, 1));
    expect(shownOn(5).map((item) => item.body)).toEqual([t(FR, 'reminderBody')]);
    await closeApp();
  });

  it('solved on day 5 after the hour: the day 6 streak text is true', async () => {
    await playFourDays(18);
    await openApp(day(4, 18, 5));
    await solveToday();
    await closeApp();
    await openApp(day(5, 18, 1));
    expect(shownOn(5).map((item) => item.body)).toEqual([streakText(5)]);
    expect(await solveToday()).toBe(`${t(FR, 'streak')} 6 ${t(FR, 'days')}`);
    await closeApp();
  });
});
