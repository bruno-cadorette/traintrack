/**
 * CR-D-35: the daily reminder rings at another local hour after a time zone change.
 *
 * Level 0: the real <App/> is rendered, the reminder is switched on in the real
 * settings dialog, the phone changes time zone, the app comes back to the
 * foreground. No app state is injected, no app source is changed.
 *
 * Replaced parts, all outside the app:
 *  - expo-notifications' native module: an alarm queue that keeps the absolute
 *    timestamp it is given and rings at that instant (DateTrigger in
 *    NotificationTriggers.kt:56-74, setupAlarm in ExpoSchedulingDelegate.kt,
 *    DateTriggerRecord in TriggerRecords.swift:96-111). The package's own JS
 *    (scheduleNotificationAsync, cancelAllScheduledNotificationsAsync) is real.
 *  - the clock (Date only) and the zone of the process.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

import App from '../../App';
import { FEATURES } from '../../src/app/features';
import { getDailySelectionForDate } from '../../src/content/daily';
import { createEmptyProgress } from '../../src/storage/progressStorage';

type Alarm = { at: number; body: string };
const mockQueue = new Map<string, Alarm>();
let mockSyncs = 0;

jest.mock('expo-notifications/build/NotificationScheduler', () => ({
  __esModule: true,
  default: {
    addListener: () => {},
    removeListeners: () => {},
    cancelAllScheduledNotificationsAsync: async () => {
      mockSyncs += 1;
      mockQueue.clear();
    },
    scheduleNotificationAsync: async (
      id: string,
      content: { body: string },
      trigger: { type: string; timestamp: number },
    ) => {
      if (trigger.type !== 'date') {
        throw new Error(`unexpected trigger ${JSON.stringify(trigger)}`);
      }
      mockQueue.set(id, { at: trigger.timestamp, body: content.body });
      return id;
    },
  },
}));

jest.mock('expo-notifications', () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: jest.requireActual('expo-notifications/build/Notifications.types')
    .SchedulableTriggerInputTypes,
  scheduleNotificationAsync: jest.requireActual(
    'expo-notifications/build/scheduleNotificationAsync',
  ).scheduleNotificationAsync,
  cancelAllScheduledNotificationsAsync: jest.requireActual(
    'expo-notifications/build/cancelAllScheduledNotificationsAsync',
  ).cancelAllScheduledNotificationsAsync,
  getPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  requestPermissionsAsync: async () => ({ granted: true, canAskAgain: true }),
  setNotificationChannelAsync: async () => null,
}));

// Measured insets come from the native side.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

declare const setPhoneTimeZone: (zone: string) => void;

const FIXED = process.env.FIXED === '1';
let appStateHandlers: ((status: string) => void)[] = [];
let rung: { local: string; hour: number; body: string }[] = [];

const local = (at = Date.now()) => {
  const d = new Date(at);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
const log = (line: string) => process.stdout.write(`${line}\n`);
const settle = () => act(async () => {
  for (let i = 0; i < 30; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
});

/** Lets time pass; the phone rings the alarms that come due, in its current zone. */
function passUntil(iso: string) {
  const target = Date.parse(iso);
  for (const [id, alarm] of [...mockQueue].sort((a, b) => a[1].at - b[1].at)) {
    if (alarm.at <= target) {
      mockQueue.delete(id);
      rung.push({ local: local(alarm.at), hour: new Date(alarm.at).getHours(), body: alarm.body });
      log(`    RING   ${local(alarm.at)}  "${alarm.body}"`);
    }
  }
  jest.setSystemTime(target);
}

async function setAppState(status: 'background' | 'active') {
  await act(async () => {
    (AppState as { currentState: string }).currentState = status;
    appStateHandlers.forEach((handler) => handler(status));
  });
  await settle();
  log(`    app ${status} at ${local()} (${Intl.DateTimeFormat().resolvedOptions().timeZone}), syncs so far: ${mockSyncs}`);
}

async function openApp() {
  const screen = render(<App />);
  await settle();
  return screen;
}

async function chooseReminder(screen: ReturnType<typeof render>, hour: number) {
  fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
  fireEvent.press(screen.getByRole('switch', { name: 'Rappel quotidien' }));
  await settle();
  fireEvent.press(screen.getByRole('button', { name: `${hour} h` }));
  await settle();
  fireEvent.press(screen.getByRole('button', { name: 'Fermer les paramètres' }));
  await settle();
  log(`    player picks "${hour} h" in the settings at ${local()}; next alarm: ${local(Math.min(...[...mockQueue.values()].map((a) => a.at)))}`);
}

/** A returning player: tutorial seen, yesterday's daily puzzle solved. */
async function installSave(yesterday: string) {
  const save = createEmptyProgress();
  save.tutorialSeen = true;
  save.settings.language = 'fr';
  save.completedDaily[yesterday] = getDailySelectionForDate(yesterday).puzzleId;
  save.dailyBestTimes[yesterday] = 87000;
  const { saveProgress } = jest.requireActual('../../src/storage/progressStorage');
  await saveProgress(save);
}

beforeEach(async () => {
  jest.useFakeTimers({
    doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick', 'performance', 'hrtime', 'requestAnimationFrame', 'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback'],
  });
  global.fetch = jest.fn(async () => { throw new Error('offline'); }) as never;
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  FEATURES.dailyReminders = true;
  mockQueue.clear();
  mockSyncs = 0;
  rung = [];
  appStateHandlers = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, handler: never) => {
    if (type === 'change') appStateHandlers.push(handler);
    return { remove: () => { appStateHandlers = appStateHandlers.filter((h) => h !== handler); } };
  }) as never);
  await AsyncStorage.clear();
});

afterEach(() => jest.useRealTimers());

async function parisToNewYork() {
  setPhoneTimeZone('Europe/Paris');
  jest.setSystemTime(Date.parse('2026-11-10T07:00:00Z')); // 08:00 in Paris
  await installSave('2026-11-09');
  const screen = await openApp();
  await chooseReminder(screen, 18);
  await setAppState('background');
  passUntil('2026-11-10T17:30:00Z');
  setPhoneTimeZone('America/New_York'); // landed
  jest.setSystemTime(Date.parse('2026-11-10T18:00:00Z')); // 13:00 in New York, same date
  rung = [];
  const syncs = mockSyncs;
  await setAppState('active');
  const resynced = mockSyncs > syncs;
  log(`    re-synced on return: ${resynced}; next alarm: ${local(Math.min(...[...mockQueue.values()].map((a) => a.at)))}`);
  await setAppState('background');
  return { screen, resynced };
}

it('control: without a time zone change every reminder rings at 18:00', async () => {
  log('\n[control] stays in Paris, reminder 18 h');
  setPhoneTimeZone('Europe/Paris');
  jest.setSystemTime(Date.parse('2026-11-10T07:00:00Z'));
  await installSave('2026-11-09');
  await chooseReminder(await openApp(), 18);
  await setAppState('background');
  jest.setSystemTime(Date.parse('2026-11-10T12:00:00Z'));
  await setAppState('active');
  await setAppState('background');
  passUntil('2026-11-13T12:00:00Z');
  expect(rung.map((r) => r.hour)).toEqual([18, 18, 18]);
});

it('west: Paris -> New York, app reopened there on the same date', async () => {
  log('\n[west] Paris -> New York, reminder 18 h');
  const { resynced } = await parisToNewYork();
  passUntil('2026-11-13T23:30:00Z'); // 18:30 in New York, three days later
  log(`    rang at local hours ${JSON.stringify(rung.map((r) => r.hour))}, chosen hour 18`);
  expect(resynced).toBe(FIXED);
  expect(rung.map((r) => r.hour)).toEqual(FIXED ? [18, 18, 18, 18] : [12, 12, 12]);
});

it('east: New York -> London, "before midnight" rings after midnight', async () => {
  log('\n[east] New York -> London, reminder 20 h, one-day streak at stake');
  setPhoneTimeZone('America/New_York');
  jest.setSystemTime(Date.parse('2026-11-10T12:00:00Z')); // 07:00 in New York
  await installSave('2026-11-09');
  await chooseReminder(await openApp(), 20);
  await setAppState('background');
  setPhoneTimeZone('Europe/London');
  jest.setSystemTime(Date.parse('2026-11-10T19:30:00Z')); // 19:30 in London, same date
  await setAppState('active');
  await setAppState('background');
  passUntil('2026-11-12T12:00:00Z');
  log(`    rang at ${JSON.stringify(rung.map((r) => r.local))}, chosen hour 20`);
  expect(rung.map((r) => r.local)).toEqual(
    FIXED
      ? ['2026-11-10 20:00', '2026-11-11 20:00']
      : ['2026-11-11 01:00', '2026-11-12 01:00'],
  );
  expect(rung[0]!.body).toContain('avant minuit');
});

it('what repairs the queue: a later date, and only then', async () => {
  log('\n[repair] Paris -> New York, then reopened the next day');
  await parisToNewYork();
  passUntil('2026-11-11T18:00:00Z'); // 13:00 in New York the next day
  const wrongBefore = rung.map((r) => r.hour).filter((h) => h !== 18);
  await setAppState('active');
  await setAppState('background');
  rung = [];
  passUntil('2026-11-13T23:30:00Z');
  log(`    wrong rings before the repair: ${wrongBefore.length}; after it, local hours ${JSON.stringify(rung.map((r) => r.hour))}`);
  expect(wrongBefore).toEqual(FIXED ? [] : [12]);
  expect(rung.map((r) => r.hour)).toEqual([18, 18, 18]);
});
