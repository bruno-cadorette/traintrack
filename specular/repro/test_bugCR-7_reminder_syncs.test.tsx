/**
 * CR-7: reminder syncs after the update.
 *
 * Runs the real app code and the real expo-notifications JavaScript (Android preset). Replaced:
 *   - AsyncStorage (its own in-memory mock), fetch (always fails), the clock, AppState events;
 *   - the native notification modules: `FakeAndroid`, written after the Kotlin sources of
 *     expo-notifications 57.0.21. Every call is a broadcast to one manifest receiver that uses
 *     goAsync(), so they are handled one after the other, each answered through a ResultReceiver.
 *     Alarms belong to the OS. Without SCHEDULE_EXACT_ALARM (this app does not declare it),
 *     ExpoSchedulingDelegate uses setAndAllowWhileIdle on Android 12+, which Android may deliver
 *     up to one hour late: `lateMs` is that delay.
 *
 * The same file runs on three sources (CR7_SOURCE): old (e2d8cde), new (ed7b97c), fixed (new + patch).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanupAsync, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, Platform } from 'react-native';

import App from '../App';
import { FEATURES } from '../src/app/features';
import { DailyReminderSync } from '../src/state/DailyReminderSync';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';

type Alarm = { id: string; at: number; body: string };

class FakeAndroid {
  alarms = new Map<string, Alarm>();
  shown: { at: number; body: string }[] = [];
  /** Time one broadcast takes. */
  latency: () => number = () => 0;
  lateMs = 0;
  /** Makes the n-th schedule call from now fail (0 = the next one). */
  failSchedule = -1;
  pending = 0;
  private tail: Promise<unknown> = Promise.resolve();

  private broadcast<T>(work: () => T): Promise<T> {
    this.pending += 1;
    const run = this.tail.then(async () => {
      await new Promise((resolve) => setTimeout(resolve, this.latency()));
      return work();
    });
    this.tail = run.catch(() => undefined);
    return run.finally(() => {
      this.pending -= 1;
    });
  }
  cancelAll = () => this.broadcast(() => (this.alarms.clear(), null));
  cancel = (id: string) => this.broadcast(() => (this.alarms.delete(id), null));
  getAll = () =>
    this.broadcast(() =>
      [...this.alarms.values()].map(({ id, at, body }) => ({
        identifier: id,
        content: { body },
        trigger: { type: 'date', repeats: false, value: at, channelId: 'daily-reminder' },
      })),
    );
  schedule = (id: string, content: { body: string }, trigger: { timestamp: number }) => {
    const fails = this.failSchedule === 0;
    this.failSchedule -= 1;
    return this.broadcast(() => {
      if (fails) {
        throw new Error('ERR_NOTIFICATIONS_FAILED_TO_SCHEDULE');
      }
      // DateTrigger.nextTriggerDate(): a past date is not scheduled, and the call succeeds.
      if (trigger.timestamp >= Date.now()) {
        this.alarms.set(id, { id, at: trigger.timestamp, body: content.body });
      }
      return id;
    });
  };
  /** AlarmManager delivers what is due by now, `lateMs` after its time. Needs no running app. */
  deliver() {
    [...this.alarms.values()]
      .filter(({ at }) => at + this.lateMs <= Date.now())
      .forEach((alarm) => {
        this.alarms.delete(alarm.id);
        this.shown.push({ at: alarm.at + this.lateMs, body: alarm.body });
      });
  }
  queue() {
    return [...this.alarms.values()].map(({ at }) => at).sort((a, b) => a - b).map(fmt);
  }
}
const mockOs = new FakeAndroid();

jest.mock('expo', () =>
  Object.defineProperty({ ...jest.requireActual('expo') }, 'isRunningInExpoGo', {
    value: () => false,
  }),
);
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-notifications', () => jest.requireActual('expo-notifications'));
jest.mock('expo-notifications/build/NotificationScheduler', () => ({
  __esModule: true,
  default: {
    addListener: () => undefined,
    removeListeners: () => undefined,
    cancelAllScheduledNotificationsAsync: () => mockOs.cancelAll(),
    cancelScheduledNotificationAsync: (id: string) => mockOs.cancel(id),
    getAllScheduledNotificationsAsync: () => mockOs.getAll(),
    scheduleNotificationAsync: (id: string, c: { body: string }, t: { timestamp: number }) =>
      mockOs.schedule(id, c, t),
  },
}));
jest.mock('expo-notifications/build/NotificationPermissionsModule', () => {
  const granted = async () => ({ granted: true, canAskAgain: true, status: 'granted' });
  return {
    __esModule: true,
    default: { getPermissionsAsync: granted, requestPermissionsAsync: granted },
  };
});
jest.mock('expo-notifications/build/NotificationChannelManager', () => ({
  __esModule: true,
  default: { setNotificationChannelAsync: async () => null },
}));
jest.mock('expo-notifications/build/TopicSubscriptionModule', () => ({ __esModule: true, default: {} }));
jest.mock('expo-notifications/build/NotificationChannelGroupManager', () => ({
  __esModule: true,
  default: {},
}));

const SOURCE = process.env.CR7_SOURCE ?? 'new';
const OLD = SOURCE === 'old';
const DAY = '2026-12-28';
const out: string[] = [];
const say = (text = '') => out.push(text);
const two = (value: number) => String(value).padStart(2, '0');
function fmt(time: number) {
  const d = new Date(time);
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
const at = (hour: number, minute = 0, day = 28) => new Date(2026, 11, day, hour, minute, 0);

const appStateHandlers = new Set<(status: string) => void>();
const appState = (status: string) =>
  act(() => [...appStateHandlers].forEach((handler) => handler(status)));

async function pass(ms: number, step = 5) {
  for (let left = ms; left > 0; left -= step) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(Math.min(step, left));
    });
  }
}
async function settle() {
  for (let i = 0; i < 200 && (i < 3 || mockOs.pending > 0); i += 1) {
    await pass(50);
  }
  expect(mockOs.pending).toBe(0);
}
/** The clock jumps while the app is in the background; the OS delivers what is due. */
function clock(time: Date) {
  jest.setSystemTime(time);
  mockOs.deliver();
}
async function storeSave(enabled: boolean, hour: number, solvedDays: string[] = []) {
  const save = createEmptyProgress();
  save.tutorialSeen = true;
  save.settings.language = 'en';
  save.settings.reminderEnabled = enabled;
  save.settings.reminderHour = hour as typeof save.settings.reminderHour;
  solvedDays.forEach((day) => {
    save.completedDaily[day] = `daily-${day}`;
    save.dailyBestTimes[day] = 60_000;
  });
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
}

beforeEach(async () => {
  jest.useFakeTimers({ now: at(8, 30) });
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  appStateHandlers.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    type: string,
    handler: (status: string) => void,
  ) => {
    if (type === 'change') appStateHandlers.add(handler);
    return { remove: () => appStateHandlers.delete(handler) };
  }) as unknown as typeof AppState.addEventListener);
  mockOs.alarms.clear();
  mockOs.shown = [];
  mockOs.latency = () => 0;
  mockOs.lateMs = 0;
  mockOs.failSchedule = -1;
  await AsyncStorage.clear();
});
afterEach(async () => {
  await cleanupAsync();
  await jest.advanceTimersByTimeAsync(5000);
  jest.useRealTimers();
});
afterAll(() => {
  process.stdout.write(`\n[source: ${SOURCE}]\n${out.join('\n')}\n`);
});

it('setup: Android, reminders on as in a store build', () => {
  expect(Platform.OS).toBe('android');
  expect(FEATURES.dailyReminders).toBe(true);
});

describe('A. hypothesis: overlapping syncs', () => {
  const expected = (enabled: boolean, hour: number, done: boolean) =>
    enabled
      ? Array.from({ length: 7 }, (_, day) => at(hour, 0, 28 + day).getTime())
          .filter((time, day) => day > 0 || (!done && time > Date.now()))
          .map(fmt)
      : [];

  it.each([
    ['20 h then OFF', true, 0],
    ['20 h then 12 h', false, 7],
  ])('real App, two taps in a row: %s', async (name, off, wanted) => {
    await storeSave(true, 18);
    render(<App />);
    await settle();
    fireEvent.press(screen.getByLabelText('Settings'));
    await settle();
    fireEvent.press(screen.getByRole('button', { name: /^20\b/ }));
    fireEvent.press(
      off
        ? screen.getByRole('switch', { name: 'Daily reminder' })
        : screen.getByRole('button', { name: /^12\b/ }),
    );
    await settle();
    say(`A1 ${name}: ${mockOs.queue().length} reminder(s) queued, plan wants ${wanted}`);
    if (OLD) expect(mockOs.queue().length).toBeGreaterThan(wanted);
    else expect(mockOs.queue()).toHaveLength(wanted);
  });

  it('random changes, returns, solves and native delays: the queue ends equal to the plan', async () => {
    let seed = 7;
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return Math.floor((seed / 2147483648) * n);
    };
    const RUNS = 300;
    let wrong = 0;
    let wrongWithFailure = 0;
    let actions = 0;
    let first = '';
    for (let run = 0; run < RUNS; run += 1) {
      jest.setSystemTime(at(8, 30));
      mockOs.alarms.clear();
      await storeSave(true, 18);
      let api!: ReturnType<typeof useProgress>;
      const Probe = () => {
        api = useProgress();
        return null;
      };
      mockOs.latency = () => random(30);
      // One run in three has a schedule call that fails while the others are under way.
      mockOs.failSchedule = run % 3 === 0 ? random(20) : -1;
      const view = render(
        <ProgressProvider>
          <DailyReminderSync />
          <Probe />
        </ProgressProvider>,
      );
      await pass(random(60) + 1);
      const trace: string[] = [];
      for (let i = 0; i < 6; i += 1) {
        const kind = random(5);
        const hour = [9, 12, 18, 20][random(4)]!;
        trace.push(['on', 'off', 'lang', 'resume', 'solve'][kind]! + (kind === 0 ? hour : ''));
        actions += 1;
        if (kind === 3) appState('active');
        else
          act(() => {
            if (kind === 0) void api.setReminder(true, hour as never);
            if (kind === 1) void api.setReminder(false);
            if (kind === 2) void api.setLanguage(random(2) ? 'fr' : 'en');
            if (kind === 4) void api.completeDaily(DAY, `daily-${DAY}`, 60_000);
          });
        await pass(random(4) === 0 ? 0 : random(120) + 1);
      }
      mockOs.failSchedule = -1; // The last sync is not the one that fails.
      act(() => void api.setLanguage(api.progress.settings.language === 'fr' ? 'en' : 'fr'));
      await settle();
      const { reminderEnabled, reminderHour } = api.progress.settings;
      const plan = expected(reminderEnabled, reminderHour, Boolean(api.progress.completedDaily[DAY]));
      if (JSON.stringify(plan) !== JSON.stringify(mockOs.queue())) {
        if (run % 3 === 0) wrongWithFailure += 1;
        else wrong += 1;
        first ||= `run ${run} [${trace.join(', ')}] plan ${plan.length}, queued ${mockOs.queue().length}`;
      }
      view.unmount();
      await settle();
    }
    say(`A2 random, ${actions} actions: queue different from the plan at the end of`);
    say(`   ${wrong} of ${(RUNS * 2) / 3} runs where every native call works`);
    say(`   ${wrongWithFailure} of ${RUNS / 3} runs where one schedule call may fail on the way`);
    if (first) say(`   first: ${first}`);
    if (OLD) expect(wrong).toBeGreaterThan(0);
    else expect(wrong + wrongWithFailure).toBe(0);
  }, 240_000);
});

describe('B. a return to the app before Android delivers a late reminder', () => {
  const SOLVED = ['2026-12-25', '2026-12-26', '2026-12-27'];

  /** What the phone shows on 28 December, puzzle never solved that day. */
  async function evening(name: string, lateMin: number, steps: () => Promise<void>) {
    mockOs.lateMs = lateMin * 60_000;
    await steps();
    clock(at(23, 59));
    const today = mockOs.shown.filter((n) => fmt(n.at).startsWith('12-28'));
    say(`B  ${name}`);
    say(`     shown today: ${today.map((n) => `${fmt(n.at)} "${n.body}"`).join(' | ') || 'NOTHING'}`);
    return today.length;
  }
  async function launchAt(time: Date) {
    jest.setSystemTime(time);
    render(<App />);
    await settle();
  }
  async function comeBack(time: Date) {
    clock(time);
    appState('active');
    await settle();
    appState('background');
  }
  beforeEach(() => storeSave(true, 18, SOLVED));

  it('back at 18:05, reminder 20 min late', async () => {
    const shown = await evening('opened 08:30, back at 18:05, alarm 20 min late', 20, async () => {
      await launchAt(at(8, 30));
      appState('background');
      await comeBack(at(18, 5));
    });
    // The update loses the reminder that the old version delivered.
    expect(shown).toBe(SOURCE === 'new' ? 0 : 1);
  });

  it('control: not back before the delivery', async () => {
    const shown = await evening('opened 08:30, not back, alarm 20 min late', 20, async () => {
      await launchAt(at(8, 30));
      appState('background');
    });
    expect(shown).toBe(1);
  });

  it('control: back before the hour', async () => {
    const shown = await evening('opened 08:30, back at 17:50, alarm 20 min late', 20, async () => {
      await launchAt(at(8, 30));
      appState('background');
      await comeBack(at(17, 50));
    });
    expect(shown).toBe(1);
  });

  it('control: exact alarm (iOS, Android 11 or older)', async () => {
    const shown = await evening('opened 08:30, back at 18:05, alarm on time', 0, async () => {
      await launchAt(at(8, 30));
      appState('background');
      await comeBack(at(18, 5));
    });
    expect(shown).toBe(1);
  });

  it('control: another hour chosen at 18:05 replaces the late reminder', async () => {
    const shown = await evening('back at 18:05 and picks 20 h, alarm 20 min late', 20, async () => {
      await launchAt(at(8, 30));
      appState('background');
      clock(at(18, 5));
      appState('active');
      await settle();
      fireEvent.press(screen.getByLabelText('Settings'));
      await settle();
      fireEvent.press(screen.getByRole('button', { name: /^20\b/ }));
      await settle();
    });
    expect(shown).toBe(1);
  });

  it('scope: a new launch at 18:05 already lost it in the old version', async () => {
    const shown = await evening('closed since 27 Dec, launched at 18:05, alarm 20 min late', 20, async () => {
      await launchAt(at(20, 0, 27));
      await cleanupAsync();
      await launchAt(at(18, 5));
    });
    expect(shown).toBe(SOURCE === 'fixed' ? 1 : 0);
  });
});
