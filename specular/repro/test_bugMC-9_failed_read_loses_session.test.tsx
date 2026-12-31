/**
 * MC-9: one failed read at launch means nothing is saved for the whole session.
 *
 * The real <App /> is driven through its own buttons only. AsyncStorage's own
 * JavaScript runs; the native module under it is a real SQLite file. The one
 * fault is a real SQLITE_BUSY error, made by a second connection that holds the
 * lock during a single call and then lets go. The source is not changed.
 *
 * One jest process per app process (see test_bugMC-9_run.sh):
 *   MC9_PHASE=session   first run of the app, Friday 2026-11-06
 *   MC9_PHASE=relaunch  next run of the app, Saturday 2026-11-07
 *   MC9_CASE=healthy | read_fails_once | writes_fail_then_recover
 */
import { act, fireEvent, render, within } from '@testing-library/react-native';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage'),
);

type Database = import('node:sqlite').DatabaseSync;
type NativeError = { message: string };

const { DatabaseSync } = (process as unknown as {
  getBuiltinModule: (id: string) => typeof import('node:sqlite');
}).getBuiltinModule('node:sqlite');

const FILE = process.env.MC9_DB!;
const PHASE = process.env.MC9_PHASE!;
const CASE = process.env.MC9_CASE!;
const KEY = '@traintrack/progress-v2';
const nodeImmediate = jest.requireActual<typeof import('timers')>('timers').setImmediate;

const log = (line: string) => process.stdout.write(`${line}\n`);

// --- the phone's storage: AsyncStorageModule.java's contract over a real SQLite file ---------

const calls = { reads: 0, failedReads: 0, writes: 0, failedWrites: 0 };
let rival: Database | null = null;
let releaseAfterFailedRead = false;

function open(): Database {
  const db = new DatabaseSync(FILE);
  db.exec('PRAGMA busy_timeout = 20');
  return db;
}
const device = open();
device.exec('CREATE TABLE IF NOT EXISTS catalystLocalStorage (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

function lock(kind: 'EXCLUSIVE' | 'IMMEDIATE') {
  rival = open();
  rival.exec(`BEGIN ${kind}`);
}
function unlock() {
  rival?.exec('ROLLBACK');
  rival?.close();
  rival = null;
}

const nativeStorage = {
  multiGet(keys: string[], done: (errors: NativeError[] | null, rows?: [string, string | null][]) => void) {
    nodeImmediate(() => {
      const ours = keys.includes(KEY);
      try {
        const rows = keys.map((key): [string, string | null] => {
          const row = device.prepare('SELECT value FROM catalystLocalStorage WHERE key = ?').get(key) as
            | { value: string }
            | undefined;
          return [key, row?.value ?? null];
        });
        calls.reads += ours ? 1 : 0;
        done(null, rows);
      } catch (error) {
        calls.failedReads += ours ? 1 : 0;
        const { message } = error as Error;
        log(`  [device] read of the save failed: ${message}`);
        if (releaseAfterFailedRead) {
          releaseAfterFailedRead = false;
          unlock();
          log('  [device] storage works again from here on');
        }
        done([{ message }]);
      }
    });
  },
  multiSet(pairs: [string, string][], done: (errors?: NativeError[]) => void) {
    nodeImmediate(() => {
      const ours = pairs.some(([key]) => key === KEY);
      try {
        for (const [key, value] of pairs) {
          device.prepare('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?, ?)').run(key, value);
        }
        calls.writes += ours ? 1 : 0;
        done();
      } catch (error) {
        calls.failedWrites += ours ? 1 : 0;
        done([{ message: (error as Error).message }]);
      }
    });
  },
};

/* eslint-disable @typescript-eslint/no-require-imports */
Object.defineProperty(require('react-native/Libraries/BatchedBridge/NativeModules').default, 'RNCAsyncStorage', {
  configurable: true,
  enumerable: true,
  value: nativeStorage,
});
const { AppState } = require('react-native') as typeof import('react-native');
const appStateHandlers = new Set<(status: string) => void>();
(AppState as { addEventListener: unknown }).addEventListener = (
  _type: string,
  handler: (status: string) => void,
) => {
  appStateHandlers.add(handler);
  return { remove: () => appStateHandlers.delete(handler) };
};
globalThis.fetch = (() => {
  throw new Error('MC-9: no network in this test');
}) as unknown as typeof fetch;

const AsyncStorage = require('@react-native-async-storage/async-storage')
  .default as typeof import('@react-native-async-storage/async-storage').default;
const App = require('../../App').default as typeof import('../../App').default;
const { navigationRef } = require('../../src/app/navigation') as typeof import('../../src/app/navigation');
const { t } = require('../../src/app/locale') as typeof import('../../src/app/locale');
const storage = require('../../src/storage/progressStorage') as typeof import('../../src/storage/progressStorage');
const { TERRAINS } = require('../../src/game/types') as typeof import('../../src/game/types');
const { getDailySelectionForDate } = require('../../src/content/daily') as typeof import('../../src/content/daily');
const { getUnlockedAchievementIds } =
  require('../../src/game/achievements') as typeof import('../../src/game/achievements');
const { getEarnedTickets } = require('../../src/game/wallet') as typeof import('../../src/game/wallet');
/* eslint-enable @typescript-eslint/no-require-imports */

type Key = Parameters<typeof t>[1];
type Screen = ReturnType<typeof render>;
type Node = Screen['UNSAFE_root'];
const fr = (key: Key) => t('fr', key);
const NOTICES: Key[] = [
  'storageIncompatible', 'storageRecovered', 'storageUnavailable', 'storageUnreadable', 'storageSaveFailed',
];

// --- the player --------------------------------------------------------------------------------

let screen: Screen;

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => nodeImmediate(() => resolve()));
      await new Promise<void>((resolve) => nodeImmediate(() => resolve()));
      jest.advanceTimersByTime(1);
    });
  }
}
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 1000) {
    act(() => {
      jest.advanceTimersByTime(Math.min(1000, left));
    });
  }
  await settle();
}
function top(): Node {
  const { routes } = navigationRef.getRootState()!;
  const { key } = routes[routes.length - 1]!;
  return screen.UNSAFE_root.findAll(({ props }: Node) => (props as { screenId?: string }).screenId === key)[0]!;
}
const routeName = () => {
  const { routes } = navigationRef.getRootState()!;
  return routes[routes.length - 1]!.name;
};
function find(text: string) {
  const view = within(top());
  return [...view.queryAllByLabelText(text), ...view.queryAllByText(text)][0];
}
async function tap(key: Key) {
  const target = find(fr(key));
  if (!target) {
    throw new Error(`nothing on ${routeName()} reads "${fr(key)}"`);
  }
  act(() => {
    fireEvent.press(target);
  });
  await settle();
}
const notices = (language: 'fr' | 'en' = 'fr') =>
  NOTICES.map((key) => t(language, key)).filter((text) => find(text) !== undefined);
const look = (where: string) =>
  log(`  [screen] ${where} (${routeName()}): storage notice = ${JSON.stringify(notices())}`);

async function launch() {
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
}
/** Solves the open board with the Hint button, then watches the train arrive. */
async function solveWithHints() {
  for (let taps = 0; taps < 150; taps += 1) {
    if (find(fr('terrainIntroStart'))) {
      await tap('terrainIntroStart');
      continue;
    }
    if (top().findAll(({ props }: Node) => (props as { trainRunning?: boolean }).trainRunning === true).length > 0) {
      await pass(20000);
      return;
    }
    await tap('hint');
  }
  throw new Error('the hints did not solve the board');
}
async function storageProbe(when: string) {
  let answer = 'no answer';
  await act(async () => {
    try {
      await AsyncStorage.setItem('mc9-probe', when);
      answer = (await AsyncStorage.getItem('mc9-probe')) === when ? 'write and read back OK' : 'wrong value';
    } catch (error) {
      answer = `failed: ${(error as Error).message}`;
    }
  });
  log(`  [device] probe through the same AsyncStorage, ${when}: ${answer}`);
  return answer;
}

// --- the stored save ----------------------------------------------------------------------------

function returningPlayer() {
  const document = {
    ...storage.createEmptyProgress(),
    tutorialSeen: true,
    seenTerrains: [...TERRAINS],
    playerId: 'savedplayer0000000000001',
  };
  for (const date of ['2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05']) {
    document.completedDaily[date] = getDailySelectionForDate(date).puzzleId;
    document.dailyBestTimes[date] = 60000;
  }
  document.seenAchievements = getUnlockedAchievementIds(document);
  return document;
}
const stored = () =>
  (device.prepare('SELECT value FROM catalystLocalStorage WHERE key = ?').get(KEY) as { value: string }).value;
function describeStored(text: string) {
  const { document } = storage.parseProgress(JSON.parse(text));
  return {
    dailies: Object.keys(document.completedDaily).map((date) => date.slice(5)),
    weeklies: Object.keys(document.weeklyBestTimes),
    earnedTickets: getEarnedTickets(document),
  };
}

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask'] });
  jest.setSystemTime(PHASE === 'session' ? new Date(2026, 10, 6, 10) : new Date(2026, 10, 7, 9));
});
afterEach(() => {
  unlock();
  jest.useRealTimers();
});

if (PHASE === 'session') {
  it(`session, ${CASE}`, async () => {
    const installed = storage.serializeProgress(returningPlayer());
    device.prepare('INSERT OR REPLACE INTO catalystLocalStorage VALUES (?, ?)').run(KEY, installed);
    log(`\n=== ${CASE}: session of Friday 2026-11-06`);
    log(`  [disk] before: ${JSON.stringify(describeStored(stored()))}`);

    if (CASE === 'read_fails_once') {
      lock('EXCLUSIVE');
      releaseAfterFailedRead = true;
    }
    await launch();
    const probes = [await storageProbe('right after launch')];
    look('at launch');
    if (routeName() === 'Tutorial') {
      await tap('tutorialSkipAccessibility');
    }
    look('menu');

    if (CASE === 'writes_fail_then_recover') {
      lock('IMMEDIATE');
    }
    await tap('dailyPuzzle');
    look('daily board');
    await solveWithHints();
    look('daily won');
    expect(routeName()).toBe('DailySummary');
    if (CASE === 'writes_fail_then_recover') {
      expect(notices()).toEqual([fr('storageSaveFailed')]);
      unlock();
      log('  [device] storage works again from here on');
    }
    await tap('backToMenu');

    await tap('weeklyChallenge');
    await solveWithHints();
    const won = t('fr', 'weeklyResult', { tickets: 100 });
    log(`  [screen] weekly result dialog says: ${JSON.stringify(find(won) ? won : null)}`);
    expect(find(won)).toBeDefined();
    await tap('backToMenu');
    look('menu after both wins');
    probes.push(await storageProbe('after both wins'));

    // Ten minutes in the app, a trip to the background and back, ten more minutes.
    await pass(600000);
    act(() => appStateHandlers.forEach((handler) => handler('background')));
    act(() => appStateHandlers.forEach((handler) => handler('active')));
    await pass(600000);
    probes.push(await storageProbe('20 minutes later'));
    look('menu 20 minutes later');
    log(`  [device] calls for the save: ${JSON.stringify(calls)}`);
    log(`  [disk] at exit: ${JSON.stringify(describeStored(stored()))}`);
    log(`  [disk] save identical to the one before the session: ${stored() === installed}`);
    expect(probes).toEqual(Array(3).fill('write and read back OK'));
  }, 240000);
} else {
  it(`relaunch, ${CASE}`, async () => {
    log(`=== ${CASE}: relaunch on Saturday 2026-11-07, storage healthy`);
    await launch();
    look('menu');
    const weekly = find(fr('weeklyChallenge'))!.props.accessibilityHint as string;
    log(`  [screen] weekly ticket: ${JSON.stringify(weekly)}`);
    await tap('statsTitle');
    const texts = within(top())
      .queryAllByText(/./)
      .map(({ props }: Node) => String((props as { children: unknown }).children));
    const streakAt = texts.indexOf(fr('statsCurrentStreak'));
    log(`  [screen] statistics around the current streak: ${JSON.stringify(texts.slice(streakAt - 1, streakAt + 2))}`);
    expect(streakAt).toBeGreaterThan(0);
    const saved = describeStored(stored());
    log(`  [disk] ${JSON.stringify(saved)}`);

    // What the player won on Friday must be there on Saturday. Reported rather
    // than asserted, so that a broken test cannot pass for a lost win.
    const lost = [
      ...(saved.dailies.includes('11-06') ? [] : ['daily puzzle of 2026-11-06']),
      ...(saved.weeklies.includes('2026-W45') && weekly.includes(fr('completed')) ? [] : ['weekly challenge 2026-W45']),
    ];
    log(`  RESULT ${lost.length === 0 ? 'kept' : `lost: ${lost.join(', ')}`}`);
  }, 60000);
}
