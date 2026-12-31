/**
 * MC-28: a new <ProgressProvider> starts from a save that is still being
 * written (progressStorage.ts, loadProgress). When that write then fails, only
 * the unmounted provider hears about it: the new one shows the change as saved.
 *
 * Escalation level 1. The real <App /> is driven through its own buttons, with
 * AsyncStorage's own JavaScript. Replaced: the native half of AsyncStorage,
 * sound, 3D, notifications and `fetch`. No application source is changed and no
 * state is injected. The test only controls:
 *   - how long a native write takes, and whether it ends with an SQLite error
 *     (AsyncStorageModule.java multiSet: catch -> callback.invoke(error));
 *   - when the root is unmounted and mounted again in the same JavaScript
 *     runtime, as React Native does when Android recreates the activity
 *     (ReactDelegate.kt: onHostDestroy -> unloadApp -> surface.stop()).
 * A process kill is a new module registry: nothing but the table survives.
 *
 * MC28_EXPECT=silent  ed7b97c                 the bug is asserted
 * MC28_EXPECT=told    ed7b97c + candidate fix the player must be told
 * MC28_EXPECT=old     e2d8cde                 nothing is said, but the app shows what is stored
 * Run it with repro/test_bugMC-28_run.sh.
 */
import type { ProgressDocument } from '../src/storage/progressStorage';

const EXPECT = process.env.MC28_EXPECT ?? 'silent';
const KEY = '@traintrack/progress-v2';
/** A day whose board takes few hints to solve. */
const NOON = new Date(2026, 11, 28, 12);
const TODAY = '2026-12-28';
const FAST_MS = 5;
/** The native write of the change: slow, on a phone that is short of space. */
const SLOW_MS = 1500;
/** From the last tap to the new root being mounted. */
const RECREATE_MS = 300;
const HOUR = 3600_000;

jest.setTimeout(180_000);

// --- the native half of AsyncStorage: one call at a time, in order ----------------

type NativeCall = { name: string; run: () => unknown; done: (result: unknown) => void };
const mockDevice = {
  table: new Map<string, string>(),
  writeMs: FAST_MS,
  /** Writes end with an error and change nothing. */
  full: false,
  queue: [] as NativeCall[],
  active: false,
  writes: 0,
};

function mockEnqueue(call: NativeCall) {
  mockDevice.queue.push(call);
  if (!mockDevice.active) {
    mockRunNext();
  }
}

function mockRunNext() {
  const call = mockDevice.queue.shift();
  mockDevice.active = call !== undefined;
  if (!call) {
    return;
  }
  setTimeout(() => {
    const result = call.run();
    mockLog(`native: ${call.name}${result instanceof Error ? ` -> ERROR ${result.message}` : ' -> ok'}`);
    call.done(result);
    mockRunNext();
  }, call.name.startsWith('read') ? FAST_MS : mockDevice.writeMs);
}

jest.mock('@react-native-async-storage/async-storage', () => {
  const nativeModules = require('react-native/Libraries/BatchedBridge/NativeModules').default;
  Object.defineProperty(nativeModules, 'RNCAsyncStorage', {
    configurable: true,
    enumerable: true,
    value: {
      multiGet: (keys: string[], done: (errors: unknown, rows?: unknown) => void) =>
        mockEnqueue({
          name: 'read',
          run: () => keys.map((key) => [key, mockDevice.table.get(key) ?? null]),
          done: (rows) => done(null, rows),
        }),
      multiSet: (pairs: [string, string][], done: (error?: unknown) => void) => {
        mockDevice.writes += 1;
        mockEnqueue({
          name: `write ${mockDescribe(pairs[0]![1])}`,
          run: () => {
            if (mockDevice.full) {
              return new Error('database or disk is full (code 13 SQLITE_FULL)');
            }
            pairs.forEach(([key, value]) => mockDevice.table.set(key, value));
            return undefined;
          },
          // getError(null, message) gives JavaScript a plain { message } map.
          done: (error) => (error instanceof Error ? done({ message: error.message }) : done()),
        });
      },
    },
  });
  return jest.requireActual('@react-native-async-storage/async-storage');
});

function mockDescribe(text: string) {
  const { completedDaily, settings } = JSON.parse(text) as ProgressDocument;
  return `{daily ${Object.keys(completedDaily).length ? 'WON' : 'not won'}, sound ${settings.soundEnabled ? 'on' : 'off'}}`;
}

// --- output -----------------------------------------------------------------------

const lines: string[] = [];
let startedAt = 0;
let logging = false;
function mockLog(text: string) {
  if (logging) {
    lines.push(`    t=${String(Date.now() - startedAt).padStart(5)} ms  ${text}`);
  }
}
const say = (text: string) => lines.push(`  ${text}`);
function watch() {
  startedAt = Date.now();
  logging = true;
}

// --- the phone --------------------------------------------------------------------

/** Starts the app's process: every module is new, as after a kill. */
function startProcess() {
  const now = Date.now();
  jest.resetModules();
  jest.clearAllTimers();
  mockDevice.queue = [];
  mockDevice.active = false;
  const { act, fireEvent, render, within } = require('@testing-library/react-native');
  const { AppState } = require('react-native');
  const App = require('../App').default;
  const { navigationRef } = require('../src/app/navigation');
  const { t, translateStorageError } = require('../src/app/locale');
  const { getEarnedTickets } = require('../src/game/wallet');
  // Loading the modules again puts the real date back.
  jest.setSystemTime(now);
  const listeners = new Set<(status: string) => void>();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type: unknown, listener: never) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  });

  const pass = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  let screen: ReturnType<typeof render>;

  const mount = async () => {
    screen = render(<App />);
    act(() => {
      fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
        nativeEvent: {
          insets: { top: 24, bottom: 16, left: 0, right: 0 },
          frame: { x: 0, y: 0, width: 390, height: 844 },
        },
      });
    });
    await pass(50);
  };
  const press = (label: string) => {
    const found = screen.queryAllByLabelText(t('fr', label));
    if (found.length === 0) {
      throw new Error(`nothing on screen is labelled "${t('fr', label)}"`);
    }
    fireEvent.press(found[found.length - 1]!);
  };
  const failed = translateStorageError('La dernière modification n’a pas pu être sauvegardée.', 'fr');
  return {
    mount,
    pass,
    press,
    /** Android recreates the activity: the root goes and comes back, same runtime. */
    async recreateActivity() {
      screen.unmount();
      mockLog('activity destroyed (root unmounted)');
      await pass(RECREATE_MS - 50);
      mockLog('new activity (root mounted again)');
      await mount();
    },
    unmount: () => screen.unmount(),
    async back() {
      act(() => navigationRef.goBack());
      await pass(1000);
    },
    async returnToApp() {
      await act(async () => [...listeners].forEach((listener) => listener('active')));
      await pass(100);
    },
    async toggleSound() {
      press('settings');
      await pass(0);
      press('sound');
      await pass(0);
      press('closeSettings');
      await pass(0);
    },
    /** What the player reads on the menu. */
    menu() {
      expect(navigationRef.getRootState().routes.map(({ name }: { name: string }) => name)).toEqual(['Home']);
      const daily = screen.getByLabelText(t('fr', 'dailyPuzzle')).props.accessibilityHint as string;
      const warned = within(screen.UNSAFE_root).queryAllByText(failed).length > 0;
      return { daily, warned };
    },
    /** The sound switch, as the settings show it. */
    async soundSwitch() {
      press('settings');
      await pass(0);
      const found = screen.queryAllByLabelText(t('fr', 'sound'));
      const { checked } = found[found.length - 1]!.props.accessibilityState;
      press('closeSettings');
      await pass(0);
      return checked as boolean;
    },
    tickets: getEarnedTickets as (document: ProgressDocument) => number,
    won: t('fr', 'completed') as string,
  };
}

const stored = () => JSON.parse(mockDevice.table.get(KEY)!) as ProgressDocument;
const wonOnDisk = () => stored().completedDaily[TODAY] !== undefined;

/** A returning player: tutorial done, grounds met, an id, today's ticket count begun. */
function install() {
  jest.setSystemTime(NOON);
  const { createEmptyProgress, PROGRESS_STORAGE_KEY, serializeProgress } =
    require('../src/storage/progressStorage');
  expect(PROGRESS_STORAGE_KEY).toBe(KEY);
  const { TERRAINS } = require('../src/game/types');
  const document = createEmptyProgress();
  document.settings.language = 'fr';
  document.tutorialSeen = true;
  document.seenTerrains = [...TERRAINS];
  document.seenAchievements = [];
  document.playerId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
  document.ticketDay = { date: TODAY, startTickets: 0 };
  mockDevice.table = new Map([[KEY, serializeProgress(document)]]);
  Object.assign(mockDevice, { writeMs: FAST_MS, full: false, writes: 0 });
}

/** Presses of the Hint button that solve today's board; the last one wins. */
let pressesToSolve = 0;

async function open() {
  install();
  const phone = startProcess();
  await phone.mount();
  await phone.pass(1000);
  return phone;
}

async function openDaily() {
  const phone = await open();
  phone.press('dailyPuzzle');
  await phone.pass(1000);
  return phone;
}

/** Plays today's puzzle up to the last move; all of it is stored. */
async function oneMoveLeft() {
  if (pressesToSolve === 0) {
    const trial = await openDaily();
    while (!wonOnDisk()) {
      trial.press('hint');
      pressesToSolve += 1;
      await trial.pass(20);
      expect(pressesToSolve).toBeLessThan(400);
    }
    trial.unmount();
  }
  const phone = await openDaily();
  for (let count = 0; count < pressesToSolve - 1; count += 1) {
    phone.press('hint');
    await phone.pass(20);
  }
  await phone.pass(1000);
  expect(stored().dailyDraft).not.toBeNull();
  expect(wonOnDisk()).toBe(false);
  return phone;
}

function phoneRunsOutOfSpace(writeMs = SLOW_MS) {
  mockDevice.full = true;
  mockDevice.writeMs = writeMs;
}

/** The app is killed; the space problem is over; the player starts it again. */
async function killAndStartAgain() {
  Object.assign(mockDevice, { full: false, writeMs: FAST_MS });
  const phone = startProcess();
  await phone.mount();
  await phone.pass(1000);
  return phone;
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOON });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  lines.length = 0;
  logging = false;
});

afterEach(() => {
  process.stdout.write(`\n[${expect.getState().currentTestName}]\n${lines.join('\n')}\n`);
  jest.clearAllTimers();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// --- controls ---------------------------------------------------------------------

it('control: the writes succeed and the activity is recreated: the win is kept', async () => {
  const phone = await oneMoveLeft();
  mockDevice.writeMs = SLOW_MS;
  watch();
  phone.press('hint');
  await phone.pass(0);
  await phone.recreateActivity();
  await phone.pass(20_000);
  say(`${pressesToSolve} hints solve the board; menu=${JSON.stringify(phone.menu())} won on disk=${wonOnDisk()}`);
  expect(wonOnDisk()).toBe(true);
  if (EXPECT !== 'old') {
    expect(phone.menu()).toEqual({ daily: phone.won, warned: false });
  }
});

it('control: the write fails and the activity stays: the player is told', async () => {
  const phone = await oneMoveLeft();
  phoneRunsOutOfSpace();
  watch();
  phone.press('hint');
  await phone.pass(20_000);
  await phone.back();
  say(`menu=${JSON.stringify(phone.menu())} won on disk=${wonOnDisk()}`);
  expect(phone.menu().warned).toBe(true);
  expect(wonOnDisk()).toBe(false);
});

// --- the bug ----------------------------------------------------------------------

it('MC-28: the write of a win fails after the activity was recreated', async () => {
  const phone = await oneMoveLeft();
  phoneRunsOutOfSpace();
  watch();
  mockLog('the player makes the winning move');
  phone.press('hint');
  await phone.pass(0);
  await phone.recreateActivity();
  mockLog(`menu=${JSON.stringify(phone.menu())}`);
  await phone.pass(10_000);
  mockLog(`menu=${JSON.stringify(phone.menu())} won on disk=${wonOnDisk()}`);

  // Does anything put it right later? Six hours, back to the game every hour.
  const writes = mockDevice.writes;
  Object.assign(mockDevice, { full: false, writeMs: FAST_MS });
  for (let hour = 0; hour < 6; hour += 1) {
    await phone.pass(HOUR);
    await phone.returnToApp();
  }
  const later = phone.menu();
  say(`six hours later, with space again: ${mockDevice.writes - writes} more writes, menu=${JSON.stringify(later)} won on disk=${wonOnDisk()}`);

  const next = await killAndStartAgain();
  const nextMenu = next.menu();
  say(`after a kill and a new start: menu=${JSON.stringify(nextMenu)} tickets on disk=${next.tickets(stored())}`);

  if (EXPECT === 'silent') {
    expect(later).toEqual({ daily: phone.won, warned: false }); // shown as won, nothing said
    expect(wonOnDisk()).toBe(false); // but never stored
    expect(nextMenu.daily).not.toBe(next.won); // and lost
  } else if (EXPECT === 'told') {
    expect(later.warned || wonOnDisk()).toBe(true);
  } else {
    expect(later.daily).not.toBe(phone.won); // the old version showed what is stored
    expect(wonOnDisk()).toBe(false);
  }
});

it('counterexample: a setting is changed, the activity recreated, the write fails', async () => {
  const phone = await open();
  phoneRunsOutOfSpace();
  watch();
  mockLog('the player turns the sound off');
  await phone.toggleSound();
  await phone.recreateActivity();
  await phone.pass(10_000);
  const { warned } = phone.menu();
  const shown = await phone.soundSwitch();
  say(`warned=${warned} sound switch=${shown} sound on disk=${stored().settings.soundEnabled}`);
  expect(stored().settings.soundEnabled).toBe(true);
  if (EXPECT === 'silent') {
    expect({ warned, shown }).toEqual({ warned: false, shown: false });
  } else if (EXPECT === 'told') {
    expect(warned).toBe(true);
  } else {
    expect({ warned, shown }).toEqual({ warned: false, shown: true });
  }
});

it('a write without an answer: announced after 10 s, but not once the activity was recreated', async () => {
  const results: Record<string, boolean> = {};
  for (const recreated of [false, true]) {
    const phone = await open();
    phoneRunsOutOfSpace(60_000);
    await phone.toggleSound();
    if (recreated) {
      await phone.recreateActivity();
    }
    await phone.pass(30_000);
    results[recreated ? 'recreated' : 'stays'] = phone.menu().warned;
  }
  say(`30 s after the change, told that it is not saved: ${JSON.stringify(results)}`);
  if (EXPECT === 'silent') {
    expect(results).toEqual({ stays: true, recreated: false });
  } else if (EXPECT === 'told') {
    expect(results).toEqual({ stays: true, recreated: true });
  }
});

// --- limits -----------------------------------------------------------------------

it('how slow the failing write must be', async () => {
  const silent: number[] = [];
  const times = [5, 50, 150, 250, 300, 500, 1000, 5000];
  for (const writeMs of times) {
    const phone = await open();
    phoneRunsOutOfSpace(writeMs);
    await phone.toggleSound();
    await phone.recreateActivity();
    await phone.pass(20_000);
    const { warned } = phone.menu();
    const shown = await phone.soundSwitch();
    if (!warned && shown !== stored().settings.soundEnabled) {
      silent.push(writeMs);
    }
  }
  say(`new root ${RECREATE_MS} ms after the change; shown but not stored, nothing said, when the write takes: ${silent.join(', ') || 'none'} (of ${times.join(', ')}) ms`);
  if (EXPECT === 'silent') {
    expect(silent.length).toBeGreaterThan(0);
  } else {
    expect(silent).toEqual([]);
  }
});

it('limit: the next change stores everything, or tells the player', async () => {
  for (const full of [false, true]) {
    const phone = await oneMoveLeft();
    phoneRunsOutOfSpace();
    phone.press('hint');
    await phone.pass(0);
    await phone.recreateActivity();
    await phone.pass(10_000);
    Object.assign(mockDevice, { full, writeMs: FAST_MS });
    await phone.toggleSound();
    await phone.pass(1000);
    say(`next change, storage ${full ? 'still full' : 'working again'}: warned=${phone.menu().warned} won on disk=${wonOnDisk()}`);
    if (EXPECT !== 'old') {
      expect(full ? phone.menu().warned : wonOnDisk()).toBe(true);
    }
  }
  const phone = await oneMoveLeft();
  phoneRunsOutOfSpace();
  phone.press('hint');
  await phone.pass(0);
  await phone.recreateActivity();
  await phone.pass(10_000);
  Object.assign(mockDevice, { full: false, writeMs: FAST_MS });
  await phone.pass(13 * HOUR);
  await phone.returnToApp();
  say(`left open past midnight, no change by the player: won on disk=${wonOnDisk()}`);
  if (EXPECT !== 'old') {
    expect(wonOnDisk()).toBe(true); // the new ticket day is a change too
  }
});
