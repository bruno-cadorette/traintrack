/**
 * MC-7: a remount of <ProgressProvider> in a living JavaScript runtime loses a
 * change that waits in the module-level write queue, and the next change then
 * erases it from storage.
 *
 * Escalation level 1. Everything the bug depends on is the shipped code: the
 * real <App />, its buttons, ProgressProvider, progressStorage and
 * AsyncStorage's own JavaScript. Replaced: the native half of AsyncStorage
 * (below), sound, 3D, notifications and `fetch`. No application source is
 * changed and no state is injected; only time is controlled:
 *   - LATENCY_MS: how long one native storage call takes (a slow device);
 *   - the moment the root is unmounted and mounted again, which is what React
 *     Native does when Android recreates the activity (ReactDelegate.kt:
 *     onHostDestroy -> unloadApp -> surface.stop(), then onCreate -> loadApp ->
 *     surface.start(), on the same ReactInstance).
 *
 * Run it with repro/test_bugMC-7_run.sh.
 */
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { Text } from 'react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { getLocalDateKey } from '../src/game/daily';
import { TERRAINS } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

// --- the native half of AsyncStorage --------------------------------------------
// Same contract as AsyncStorageModule.java + SerialExecutor.java (2.2.0): one
// executor runs the calls strictly in the order JavaScript made them, each one
// completes before the next starts, and answers come back in that order. So a
// read made after a write was handed over always sees that write.

type NativeCall = { name: string; run: () => unknown; done: (result: unknown) => void };
type Device = {
  table: Map<string, string>;
  latencyMs: number;
  queue: NativeCall[];
  active: boolean;
  log: string[] | null;
};

const mockDevice: Device = { table: new Map(), latencyMs: 0, queue: [], active: false, log: null };

function mockEnqueue(call: NativeCall): void {
  mockDevice.log?.push(`JS -> native  ${call.name}`);
  mockDevice.queue.push(call);
  if (!mockDevice.active) {
    mockRunNext();
  }
}

function mockRunNext(): void {
  const call = mockDevice.queue.shift();
  mockDevice.active = call !== undefined;
  if (!call) {
    return;
  }
  setTimeout(() => {
    const result = call.run();
    mockDevice.log?.push(`native done   ${call.name}`);
    call.done(result);
    mockRunNext();
  }, mockDevice.latencyMs);
}

jest.mock('@react-native-async-storage/async-storage', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const nativeModules = require('react-native/Libraries/BatchedBridge/NativeModules').default;
  Object.defineProperty(nativeModules, 'RNCAsyncStorage', {
    configurable: true,
    enumerable: true,
    value: {
      multiGet: (keys: string[], done: (errors: null, rows: unknown) => void) =>
        mockEnqueue({
          name: 'multiGet',
          run: () => keys.map((key) => [key, mockDevice.table.get(key) ?? null]),
          done: (rows) => done(null, rows),
        }),
      multiSet: (pairs: [string, string][], done: () => void) =>
        mockEnqueue({
          name: `multiSet ${mockDescribe(pairs[0]![1])}`,
          run: () => pairs.forEach(([key, value]) => mockDevice.table.set(key, value)),
          done: () => done(),
        }),
    },
  });
  return jest.requireActual('@react-native-async-storage/async-storage');
});

function mockDescribe(text: string): string {
  const { completedDaily, dailyDraft, settings } = JSON.parse(text) as ProgressDocument;
  return `[daily ${Object.keys(completedDaily).length > 0 ? 'COMPLETED' : dailyDraft ? 'draft' : 'none'}, sound ${settings.soundEnabled ? 'on' : 'off'}]`;
}

// --- helpers ----------------------------------------------------------------------

const TODAY = getLocalDateKey();
const LANGUAGE = 'fr';
const LATENCY_MS = 400;
/** One stalled write. The whole app takes a few hundred ms to redraw under jest, hence its length. */
const STALL_MS = 2500;
const FAST_MS = 20;
const RELAUNCH_MS = 100;
const say = (text: string) => process.stdout.write(`${text}\n`);

const sleep = (ms: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });

async function storageSettles(): Promise<void> {
  for (let quiet = 0; quiet < 5; quiet += 1) {
    await sleep(1);
    if (mockDevice.active) {
      quiet = -1;
    }
  }
}

/** A returning player: tutorial done, grounds met, an id, today's ticket count begun. */
function returningPlayer(): ProgressDocument {
  const document = createEmptyProgress();
  document.settings.language = LANGUAGE;
  document.tutorialSeen = true;
  document.seenTerrains = [...TERRAINS];
  document.playerId = 'savedplayer0000000000001';
  document.ticketDay = { date: TODAY, startTickets: 0 };
  return document;
}

function install(document: ProgressDocument): void {
  mockDevice.table.clear();
  mockDevice.table.set(PROGRESS_STORAGE_KEY, serializeProgress(document));
  mockDevice.latencyMs = 0;
  mockDevice.log = null;
}

const stored = () =>
  parseProgress(JSON.parse(mockDevice.table.get(PROGRESS_STORAGE_KEY)!)).document;

const summary = (document: ProgressDocument) =>
  `completedDaily=${JSON.stringify(document.completedDaily)} bestTime=${
    document.dailyBestTimes[TODAY] === undefined ? 'none' : 'set'
  } draft=${document.dailyDraft ? 'yes' : 'no'} tickets=${getEarnedTickets(document)} sound=${document.settings.soundEnabled}`;

type Screen = ReturnType<typeof render>;

function mountApp(): Screen {
  const screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  return screen;
}

function press(screen: Screen, label: string): void {
  const found = screen.queryAllByLabelText(label);
  if (found.length === 0) {
    throw new Error(`nothing on screen is labelled "${label}"`);
  }
  fireEvent.press(found[found.length - 1]!);
}

/** What the player reads on the Home screen's daily button (HomeScreen.tsx). */
const homeDailyStatus = (screen: Screen): string =>
  screen.getByLabelText(t(LANGUAGE, 'dailyPuzzle')).props.accessibilityHint as string;

const errorShown = (screen: Screen): boolean =>
  within(screen.UNSAFE_root).queryAllByText(/sauvegardée|indisponible|illisible|ignorées/).length > 0;

/** Android recreates the activity: stop the surface, start a new one, same runtime. */
async function recreateActivity(screen: Screen): Promise<Screen> {
  screen.unmount();
  mockDevice.log?.push('------------- root unmounted (old activity destroyed)');
  await sleep(RELAUNCH_MS);
  mockDevice.log?.push('------------- root mounted again (new activity)');
  return mountApp();
}

async function openDaily(): Promise<Screen> {
  const screen = mountApp();
  await storageSettles();
  press(screen, t(LANGUAGE, 'dailyPuzzle'));
  await storageSettles();
  return screen;
}

const hint = (screen: Screen) => press(screen, t(LANGUAGE, 'hint'));

/** Presses of the Hint button that solve today's board; the last one records the win. */
let pressesToSolve = 0;

/** Plays today's board up to its last two moves, everything stored. */
async function playUntilTwoMovesLeft(): Promise<Screen> {
  const screen = await openDaily();
  for (let count = 0; count < pressesToSolve - 2; count += 1) {
    hint(screen);
  }
  await storageSettles();
  expect(stored().dailyDraft).not.toBeNull();
  expect(stored().completedDaily).toEqual({});
  return screen;
}

async function toggleSound(screen: Screen): Promise<void> {
  press(screen, t(LANGUAGE, 'settings'));
  await sleep(1);
  press(screen, t(LANGUAGE, 'sound'));
}

beforeAll(() => {
  // Nothing may leave this process.
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as unknown as typeof fetch;
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

// --- the real app -------------------------------------------------------------------

describe('the real app, today’s puzzle being solved', () => {
  it('control A: without a remount the win is stored and stays stored', async () => {
    install(returningPlayer());
    const screen = await openDaily();
    while (Object.keys(stored().completedDaily).length === 0) {
      hint(screen);
      pressesToSolve += 1;
      await storageSettles();
      if (pressesToSolve > 400) {
        throw new Error('hints did not solve the board');
      }
    }
    say(`\n[control A] ${pressesToSolve} hints solve today's board`);
    await toggleSound(screen);
    await storageSettles();
    say(`[control A] storage: ${summary(stored())}`);
    expect(stored().completedDaily[TODAY]).toBeDefined();
    screen.unmount();
  });

  it('control B: a remount after the queue is empty keeps the win', async () => {
    install(returningPlayer());
    let screen = await playUntilTwoMovesLeft();
    mockDevice.latencyMs = STALL_MS;
    hint(screen);
    await sleep(50);
    mockDevice.latencyMs = FAST_MS;
    hint(screen);
    await storageSettles();
    screen = await recreateActivity(screen);
    await storageSettles();
    const home = homeDailyStatus(screen);
    await toggleSound(screen);
    await storageSettles();
    say(`\n[control B] home says "${home}"; storage: ${summary(stored())}`);
    expect(home).toBe(t(LANGUAGE, 'completed'));
    expect(stored().completedDaily[TODAY]).toBeDefined();
    screen.unmount();
  });

  it('MC-7: a remount while the win waits in the queue loses it, then erases it', async () => {
    install(returningPlayer());
    let screen = await playUntilTwoMovesLeft();
    mockDevice.latencyMs = STALL_MS;
    mockDevice.log = [];

    hint(screen); // the move before last: this write is under way, and slow
    await sleep(50);
    mockDevice.latencyMs = FAST_MS; // every later call is quick again
    hint(screen); // the winning move: this write waits behind it
    await sleep(50);
    screen = await recreateActivity(screen);
    await storageSettles();

    const afterRemount = summary(stored());
    const home = homeDailyStatus(screen);
    const error = errorShown(screen);
    mockDevice.log.push('------------- everything settled; the player turns the sound off');
    await toggleSound(screen);
    await storageSettles();
    const afterNextChange = summary(stored());

    // The next process start reads only what storage holds.
    screen = await recreateActivity(screen);
    await storageSettles();
    const homeLater = homeDailyStatus(screen);

    say('\n[MC-7] order of the native storage calls:');
    mockDevice.log.forEach((line) => say(`         ${line}`));
    say(`[MC-7] after the remount    home says "${home}", error shown: ${error}`);
    say(`[MC-7]                      storage: ${afterRemount}`);
    say(`[MC-7] after one more tap   storage: ${afterNextChange}`);
    say(`[MC-7] at the next start    home says "${homeLater}"`);

    // Expected by ARCHITECTURE.md section 8 (an old save never replaces a newer
    // one): "Terminé" and a stored win. These assertions pin the wrong outcome.
    expect(afterRemount).toContain(TODAY); // the win did reach storage ...
    expect(home).toBe(t(LANGUAGE, 'inProgress')); // ... but the app no longer knows it
    expect(error).toBe(false);
    expect(stored().completedDaily).toEqual({}); // and has now erased it
    expect(homeLater).toBe(t(LANGUAGE, 'inProgress'));
    screen.unmount();
  });
});

// --- the provider alone: what the first caller is told, and when it happens ----------

type Api = ReturnType<typeof useProgress>;

async function providerRun(latencyMs: number, gapMs: number, changes: 1 | 2) {
  install(returningPlayer());
  let api!: Api;
  const Probe = () => {
    api = useProgress();
    return <Text>probe</Text>;
  };
  const mount = () =>
    render(
      <ProgressProvider>
        <Probe />
      </ProgressProvider>,
    );
  let screen = mount();
  await storageSettles();
  mockDevice.latencyMs = latencyMs;
  let first!: Promise<boolean>;
  if (changes === 2) {
    // A separate event, as two moves are: changes made in the same tick share one write.
    await act(async () => {
      void api.setVibrationEnabled(false);
    });
  }
  act(() => {
    first = api.completeDaily(TODAY, 'daily-puzzle', 60_000);
  });
  screen.unmount();
  if (gapMs > 0) {
    await sleep(gapMs);
  }
  screen = mount();
  await storageSettles();
  const told = await first;
  const inMemory = api.progress.completedDaily[TODAY] !== undefined;
  const onDiskBefore = stored().completedDaily[TODAY] !== undefined;
  const error = api.storageError;
  await act(async () => {
    await api.setSoundEnabled(false);
  });
  await storageSettles();
  const onDiskAfter = stored().completedDaily[TODAY] !== undefined;
  screen.unmount();
  return { told, inMemory, onDiskBefore, onDiskAfter, error };
}

describe('ProgressProvider alone', () => {
  it('tells the first caller true for a win that is then erased', async () => {
    const result = await providerRun(LATENCY_MS, RELAUNCH_MS, 2);
    say(`\n[provider] completeDaily() returned ${result.told}; after the remount ${JSON.stringify(result)}`);
    expect(result).toEqual({
      told: true, inMemory: false, onDiskBefore: true, onDiskAfter: false, error: null,
    });
  });

  it('needs a WAITING write: one write under way is safe, the in-order storage serves the read after it', async () => {
    const result = await providerRun(LATENCY_MS, RELAUNCH_MS, 1);
    say(`\n[provider] single write under way: ${JSON.stringify(result)}`);
    expect(result.inMemory).toBe(true);
    expect(result.onDiskAfter).toBe(true);
  });

  it('happens when the new root mounts before the write under way is answered', async () => {
    const rows: string[] = [];
    for (const latencyMs of [5, 60, 400]) {
      const cells: string[] = [];
      for (const gapMs of [20, 150]) {
        const { onDiskAfter } = await providerRun(latencyMs, gapMs, 2);
        cells.push(`${gapMs} ms: ${onDiskAfter ? 'kept' : 'LOST'}`);
        if (gapMs >= latencyMs * 2) {
          expect(onDiskAfter).toBe(true);
        }
        if (gapMs * 2 <= latencyMs) {
          expect(onDiskAfter).toBe(false);
        }
      }
      rows.push(`  one storage call takes ${String(latencyMs).padStart(3)} ms | remount after ${cells.join(' | ')}`);
    }
    say(`\n[window]\n${rows.join('\n')}`);
  });
});
