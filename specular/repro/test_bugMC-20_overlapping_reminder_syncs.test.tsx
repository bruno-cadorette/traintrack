/**
 * MC-20: overlapping reminder syncs leave outdated or duplicate notifications.
 *
 * Runs the real <App /> (navigation, ProgressProvider, DailyReminderSync, Settings dialog) and the
 * real expo-notifications JavaScript with the Android preset. Only the native side is replaced:
 *   - AsyncStorage: the package's own in-memory mock (from jest.setup.js);
 *   - fetch: always fails (no request leaves the process);
 *   - the three expo-notifications native modules: `FakeAndroid` below, written after the Kotlin
 *     sources of expo-notifications 57.0.21 (NotificationScheduler.kt, NotificationsService.kt,
 *     ExpoSchedulingDelegate.kt): cancel-all and schedule are each a broadcast that does its work
 *     when it is delivered and answers through a ResultReceiver; alarms belong to the OS and
 *     survive the app; a delivered alarm is removed.
 * Nothing in src/ is changed. The player only taps buttons of the Settings dialog.
 *
 * MC20_FIXED=1 runs the same steps against a patched reminders.ts and expects no wrong reminder.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanupAsync, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

import App from '../App';
import { FEATURES } from '../src/app/features';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';

type Alarm = { id: string; at: Date; body: string };
type Latency = { deliver: number; reply: number; direct: number };

class FakeAndroid {
  alarms = new Map<string, Alarm>();
  shown: Alarm[] = [];
  log: string[] = [];
  latency: Latency = { deliver: 0, reply: 0, direct: 0 };
  /** Level 1 hook: while set, getPermissionsAsync answers only once it resolves. */
  permissionGate: Promise<void> | null = null;
  start = 0;
  /** Native calls not answered yet. */
  pending = 0;

  private wait(ms: number) {
    this.pending += 1;
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        this.pending -= 1;
        resolve();
      }, ms),
    );
  }
  note(text: string) {
    this.log.push(`+${String(Date.now() - this.start).padStart(3)} ms  ${text}`);
  }
  mark(text: string) {
    this.note(text);
  }
  /** NotificationsService.doWork: sendBroadcast, work in onReceive, ResultReceiver answer. */
  private async broadcast(work: () => void) {
    await this.wait(this.latency.deliver);
    work();
    await this.wait(this.latency.reply);
  }
  async cancelAll() {
    this.note('JS -> native  cancelAllScheduledNotificationsAsync()');
    await this.broadcast(() => {
      this.note(`OS            cancel-all removes ${this.alarms.size} alarm(s)`);
      this.alarms.clear();
    });
    return null;
  }
  async schedule(id: string, content: { body: string }, trigger: { timestamp: number }) {
    const at = new Date(trigger.timestamp);
    this.note(`JS -> native  scheduleNotificationAsync(${fmt(at)})`);
    await this.broadcast(() => {
      this.alarms.set(id, { id, at, body: content.body });
    });
    return id;
  }
  async permissions() {
    await this.wait(this.latency.direct);
    if (this.permissionGate) {
      await this.permissionGate;
    }
    return { granted: true, canAskAgain: true, status: 'granted' };
  }
  async channel() {
    await this.wait(this.latency.direct);
    return null;
  }
  /** AlarmManager: rings every alarm due up to `until`; needs no running app. */
  ringUntil(until: Date) {
    const due = [...this.alarms.values()]
      .filter(({ at }) => at.getTime() <= until.getTime())
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    due.forEach((alarm) => {
      this.alarms.delete(alarm.id);
      this.shown.push(alarm);
    });
    return due;
  }
  queue() {
    return [...this.alarms.values()]
      .sort((a, b) => a.at.getTime() - b.at.getTime())
      .map(({ at }) => fmt(at));
  }
}

const mockOs = new FakeAndroid();

// jest-expo reports Expo Go, where the app turns reminders off (src/app/features.ts); a store or
// development build reports false.
jest.mock('expo', () =>
  Object.defineProperty({ ...jest.requireActual('expo') }, 'isRunningInExpoGo', {
    value: () => false,
  }),
);
// Without a native host the provider never learns its insets and renders nothing.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-notifications', () => jest.requireActual('expo-notifications'));
jest.mock('expo-notifications/build/NotificationScheduler', () => ({
  __esModule: true,
  default: {
    addListener: () => undefined,
    cancelAllScheduledNotificationsAsync: () => mockOs.cancelAll(),
    removeListeners: () => undefined,
    scheduleNotificationAsync: (
      id: string,
      content: { body: string },
      trigger: { timestamp: number },
    ) => mockOs.schedule(id, content, trigger),
  },
}));
jest.mock('expo-notifications/build/NotificationPermissionsModule', () => ({
  __esModule: true,
  default: {
    getPermissionsAsync: () => mockOs.permissions(),
    requestPermissionsAsync: () => mockOs.permissions(),
  },
}));
jest.mock('expo-notifications/build/NotificationChannelManager', () => ({
  __esModule: true,
  default: { setNotificationChannelAsync: () => mockOs.channel() },
}));
// Loaded by the package's index, never called by the app; Jest has no native module for them.
jest.mock('expo-notifications/build/TopicSubscriptionModule', () => ({
  __esModule: true,
  default: {},
}));
jest.mock('expo-notifications/build/NotificationChannelGroupManager', () => ({
  __esModule: true,
  default: {},
}));

const FIXED = process.env.MC20_FIXED === '1';
const MORNING = new Date(2026, 11, 26, 8, 30, 0);
const out: string[] = [];
const say = (text = '') => out.push(text);

function fmt(date: Date) {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}h`;
}
/** What DailyReminderSync's plan asks for at `MORNING`, today not solved. */
function wanted(settings: { reminderEnabled: boolean; reminderHour: number }) {
  if (!settings.reminderEnabled) {
    return [];
  }
  return Array.from({ length: 7 }, (_, day) =>
    fmt(new Date(2026, 11, 26 + day, settings.reminderHour)),
  );
}
/**
 * Lets `ms` go by in small steps: React applies state changes when an act() ends, so one long act()
 * would hold back every render and effect until its end and distort the timings.
 */
async function pass(ms: number) {
  let left = ms;
  while (left > 0) {
    const step = Math.min(left, ms - left < 400 ? 1 : 50);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(step);
    });
    left -= step;
  }
}
async function storedSettings() {
  const raw = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  return parseProgress(JSON.parse(raw!)).document.settings;
}
/** The process ends: timers and JavaScript stop, the OS alarms stay. */
async function endProcess() {
  await cleanupAsync();
  await pass(1000);
}
const appStateHandlers = new Set<(status: string) => void>();

async function launch(reminder: { enabled: boolean; hour: number } | null, settleMs = 1000) {
  if (reminder) {
    const save = createEmptyProgress();
    save.tutorialSeen = true;
    save.settings.language = 'en';
    save.settings.reminderEnabled = reminder.enabled;
    save.settings.reminderHour = reminder.hour;
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
  }
  mockOs.start = Date.now();
  render(<App />);
  await pass(settleMs);
}
async function openSettings() {
  fireEvent.press(screen.getByLabelText('Settings'));
  await pass(100);
}
const reminderSwitch = () => screen.getByRole('switch', { name: 'Daily reminder' });
const hourButton = (hour: number) => screen.getByRole('button', { name: new RegExp(`^${hour}\\b`) });
function tap(what: string, element: ReturnType<typeof reminderSwitch>) {
  mockOs.mark(`PLAYER        taps ${what}`);
  fireEvent.press(element);
}
function startLog() {
  mockOs.log = [];
  mockOs.start = Date.now();
}
async function report(title: string) {
  const settings = await storedSettings();
  const plan = wanted(settings);
  const queue = mockOs.queue();
  say(`\n--- ${title}`);
  mockOs.log.forEach((line) => say(`    ${line}`));
  say(`    saved setting : ${settings.reminderEnabled ? `on, ${settings.reminderHour}h` : 'OFF'}`);
  say(`    plan wants    : ${plan.length} reminder(s) ${plan.slice(0, 2).join(', ')}`);
  say(`    OS queue holds: ${queue.length} reminder(s) ${queue.join(', ')}`);
  const matches = JSON.stringify(plan) === JSON.stringify(queue);
  say(`    ScheduledMatchesPlan: ${matches}`);
  return { matches, plan, queue, settings };
}

beforeEach(async () => {
  jest.useFakeTimers({ now: MORNING });
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  appStateHandlers.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    type: string,
    handler: (status: string) => void,
  ) => {
    if (type === 'change') {
      appStateHandlers.add(handler);
    }
    return { remove: () => appStateHandlers.delete(handler) };
  }) as unknown as typeof AppState.addEventListener);
  mockOs.alarms.clear();
  mockOs.shown = [];
  mockOs.log = [];
  mockOs.permissionGate = null;
  mockOs.pending = 0;
  mockOs.latency = { deliver: 0, reply: 0, direct: 0 };
  await AsyncStorage.clear();
});
afterEach(async () => {
  await cleanupAsync();
  jest.useRealTimers();
});
afterAll(() => {
  process.stdout.write(`${out.join('\n')}\n`);
});

it('setup: real Android build path, reminders supported, feature on as in a store build', () => {
  expect(Platform.OS).toBe('android');
  expect(FEATURES.dailyReminders).toBe(true);
});

it('setup: one undisturbed launch queues exactly the plan', async () => {
  // syncDailyReminders hides every error, so prove that the real library runs on the stub.
  await launch({ enabled: true, hour: 18 });
  const result = await report('Setup: launch with reminders on at 18h');
  expect(result.queue).toHaveLength(7);
  expect(result.matches).toBe(true);
});

describe('Level 0: two taps handled before the first native answer, no added delay', () => {
  it('changes the hour, then switches reminders off: reminders stay queued', async () => {
    await launch({ enabled: true, hour: 18 });
    await openSettings();
    startLog();
    tap('"20 h"', hourButton(20));
    tap('the reminder switch (off)', reminderSwitch());
    await pass(1000);
    const result = await report('Level 0-a: 18h -> tap 20h -> tap OFF');
    expect(result.settings.reminderEnabled).toBe(false);
    expect(result.matches).toBe(FIXED);
    expect(result.queue).toHaveLength(FIXED ? 0 : 7);
  });

  it('taps two hours in a row: every day rings twice', async () => {
    await launch({ enabled: true, hour: 18 });
    await openSettings();
    startLog();
    tap('"20 h"', hourButton(20));
    tap('"12 h"', hourButton(12));
    await pass(1000);
    const result = await report('Level 0-b: 18h -> tap 20h -> tap 12h');
    expect(result.settings.reminderHour).toBe(12);
    expect(result.queue).toHaveLength(FIXED ? 7 : 14);
  });

  it('control: the same taps, the second after the first sync ended', async () => {
    await launch({ enabled: true, hour: 18 });
    await openSettings();
    startLog();
    tap('"20 h"', hourButton(20));
    await pass(1000);
    expect(mockOs.queue()).toEqual(wanted({ reminderEnabled: true, reminderHour: 20 }));
    tap('the reminder switch (off)', reminderSwitch());
    await pass(1000);
    const result = await report('Control: 18h -> tap 20h -> 1 s -> tap OFF');
    expect(result.matches).toBe(true);
  });
});

describe('Level 1: native answers take time', () => {
  it('replays the counterexample: launch sync still running when reminders go off', async () => {
    await launch({ enabled: true, hour: 18 });
    await endProcess();
    startLog();
    let answer: () => void = () => undefined;
    mockOs.permissionGate = new Promise((resolve) => {
      answer = resolve;
    });
    await launch(null, 500);
    await openSettings();
    tap('the reminder switch (off)', reminderSwitch());
    await pass(200);
    mockOs.note('OS            answers the launch sync\'s getPermissionsAsync()');
    answer();
    await pass(1000);
    const result = await report('Level 1-a: counterexample order (launch sync, OFF, late schedule)');
    expect(result.settings.reminderEnabled).toBe(false);
    expect(result.queue).toHaveLength(FIXED ? 0 : 7);
  });

  it('double tap on the switch: reminders stay queued although it ends up off', async () => {
    await launch({ enabled: false, hour: 18 });
    await openSettings();
    mockOs.latency = { deliver: 40, reply: 40, direct: 3 };
    startLog();
    tap('the reminder switch (on)', reminderSwitch());
    await pass(80);
    tap('the reminder switch (off)', reminderSwitch());
    await pass(1000);
    const result = await report(
      'Level 1-b: OFF -> double tap 80 ms apart (assumed 80 ms per broadcast round trip)',
    );
    expect(result.settings.reminderEnabled).toBe(false);
    expect(result.queue).toHaveLength(FIXED ? 0 : 7);
  });
});

describe('Level 1-c: gaps between two taps (ON then OFF) that leave reminders queued', () => {
  it.each([10, 20, 40, 80, 160])(
    'broadcast round trip %i ms',
    async (roundTrip) => {
      await launch({ enabled: false, hour: 18 });
      await openSettings();
      mockOs.latency = { deliver: roundTrip / 2, reply: roundTrip / 2, direct: 3 };
      // Two syncs one after the other need three round trips; `pending` proves the wait is enough.
      const settle = async () => {
        await pass(4 * roundTrip + 50);
        expect(mockOs.pending).toBe(0);
      };
      const wrong: number[] = [];
      for (let gap = 5; gap <= 250; gap += 5) {
        expect(mockOs.queue()).toEqual([]);
        tap('on', reminderSwitch());
        await pass(gap);
        tap('off', reminderSwitch());
        await settle();
        expect((await storedSettings()).reminderEnabled).toBe(false);
        if (mockOs.queue().length > 0) {
          wrong.push(gap);
          // Clean start for the next gap, through the app: on, settle, off, settle.
          tap('on', reminderSwitch());
          await settle();
          tap('off', reminderSwitch());
          await settle();
        }
      }
      say(
        `Level 1-c, broadcast round trip ${String(roundTrip).padStart(3)} ms: ` +
          `${wrong.length} of 50 gaps (5..250 ms) leave reminders queued` +
          (wrong.length ? `: ${wrong[0]}..${wrong[wrong.length - 1]} ms` : ''),
      );
      expect(wrong.length > 0).toBe(!FIXED);
    },
    60000,
  );
});

describe('consequence: what the player gets, and what repairs it', () => {
  async function leaveRemindersBehind() {
    await launch({ enabled: true, hour: 18 });
    await openSettings();
    tap('"20 h"', hourButton(20));
    tap('the reminder switch (off)', reminderSwitch());
    await pass(1000);
    expect((await storedSettings()).reminderEnabled).toBe(false);
    act(() => appStateHandlers.forEach((handler) => handler('background')));
  }
  async function comeBack(at: Date) {
    jest.setSystemTime(at);
    act(() => appStateHandlers.forEach((handler) => handler('active')));
    await pass(800);
  }

  it('rings every day of the week although reminders are off, if the app stays closed', async () => {
    await leaveRemindersBehind();
    const rung = mockOs.ringUntil(new Date(2027, 0, 5));
    say('\n--- Consequence 1: setting OFF, app not opened again');
    rung.forEach(({ at, body }) => say(`    ${fmt(at)}  notification shown: "${body}"`));
    if (rung.length === 0) say('    no notification shown');
    expect(rung).toHaveLength(FIXED ? 0 : 7);
  });

  it('survives coming back the same day; the next day or a new launch repairs it', async () => {
    await leaveRemindersBehind();
    say('\n--- Consequence 2: setting OFF, app reopened');
    await comeBack(new Date(2026, 11, 26, 14, 0));
    say(`    back the same day at 14h      : ${mockOs.queue().length} reminder(s) still queued`);
    expect(mockOs.queue()).toHaveLength(FIXED ? 0 : 7);
    const rung = mockOs.ringUntil(new Date(2026, 11, 26, 23, 0));
    say(`    that evening                  : ${rung.length} notification(s) shown`);
    expect(rung).toHaveLength(FIXED ? 0 : 1);
    await comeBack(new Date(2026, 11, 27, 9, 0));
    say(`    back the next day at 9h       : ${mockOs.queue().length} reminder(s) still queued`);
    expect(mockOs.queue()).toHaveLength(0);
  });

  it('a new launch repairs it', async () => {
    await leaveRemindersBehind();
    const before = mockOs.queue().length;
    await endProcess();
    await launch(null);
    expect(before).toBe(FIXED ? 0 : 7);
    say('\n--- Consequence 3: setting OFF, process restarted');
    say(`    ${before} reminder(s) queued before the launch, ${mockOs.queue().length} after it`);
    expect(mockOs.queue()).toHaveLength(0);
  });
});
