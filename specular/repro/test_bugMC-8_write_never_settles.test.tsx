/**
 * MC-8: one AsyncStorage write that never answers blocks every later save, silently.
 *
 * Real code: the whole <App /> (screens, ProgressProvider, progressStorage, LeaderboardSync,
 * navigation) and AsyncStorage 2.2.0's own JavaScript (AsyncStorage.native.ts).
 * Replaced: the native module behind it ("the phone"), and fetch.
 *
 * FAULT INJECTION, level 2: in "never", the phone gives no callback for ONE multiSet and
 * would answer every later one at once. This is step 11 (HangWrite) of the counterexample.
 * test_bugMC-8_shared_pool.sh shows how the real Android executor gets there; nothing in
 * this file shows that TrainTrack itself fills that pool.
 */
type Answer = 'at once' | 'error' | 'after 60 s' | 'never';
type Callback = (errors?: { message: string }[] | null, result?: unknown) => void;

const mockPhone = {
  disk: new Map<string, string>(),
  /** What the phone does with the next writes, first one first; then 'at once'. */
  plan: [] as Answer[],
  writes: [] as { value: string; answer: Answer; answered: boolean }[],
};
const mockNative = {
  multiGet(keys: string[], done: Callback) {
    queueMicrotask(() => done(null, keys.map((key) => [key, mockPhone.disk.get(key) ?? null])));
  },
  multiSet([[key, value]]: [[string, string]], done: Callback) {
    const answer = mockPhone.plan.shift() ?? 'at once';
    const write = { value, answer, answered: false };
    mockPhone.writes.push(write);
    const store = () => {
      mockPhone.disk.set(key, value);
      write.answered = true;
      done(null);
    };
    if (answer === 'at once') queueMicrotask(store);
    if (answer === 'after 60 s') setTimeout(store, 60_000);
    if (answer === 'error') {
      queueMicrotask(() => {
        write.answered = true;
        done([{ message: 'disk I/O error' }]);
      });
    }
  },
};
// The library itself instead of its in-memory jest mock.
jest.mock('@react-native-async-storage/async-storage', () => {
  const modules = require('react-native/Libraries/BatchedBridge/NativeModules').default;
  Object.defineProperty(modules, 'RNCAsyncStorage', { configurable: true, enumerable: true, value: mockNative });
  return jest.requireActual('@react-native-async-storage/async-storage');
});

const KEY = '@traintrack/progress-v2';
const NOT_SAVED = 'La dernière modification n’a pas pu être sauvegardée.';
const NOW = new Date(2026, 10, 2, 8, 0, 0).getTime();
const HOUR = 3_600_000;
const log = (text: string) => process.stdout.write(`    | ${text}\n`);

/** Local time of the phone; it goes on across a restart. */
let clock = NOW;
function setClock() {
  jest.useFakeTimers({ now: clock, doNotFake: ['nextTick', 'queueMicrotask', 'performance', 'hrtime'] });
}

const totals: unknown[] = [];
const fetchStub = async (url: unknown, init?: { body?: string }) => {
  if (!String(url).startsWith('http://127.0.0.1:18090')) throw new Error(`blocked: ${String(url)}`);
  if (init?.body) totals.push((JSON.parse(init.body) as { tickets?: unknown }));
  return { ok: true, status: 200, json: async () => ({ items: [] }) };
};
globalThis.fetch = fetchStub as never;

/** Starts the app as a new process does: no module, queue or React state survives. */
async function launch() {
  jest.resetModules();
  const { act, fireEvent, render, within } =
    require('@testing-library/react-native/pure') as typeof import('@testing-library/react-native');
  const App = (require('../App') as typeof import('../App')).default;
  const { navigationRef } = require('../src/app/navigation') as typeof import('../src/app/navigation');
  const { getDailySelectionForDate } = require('../src/content/daily') as typeof import('../src/content/daily');
  const { getPuzzleById } = require('../src/content/puzzles') as typeof import('../src/content/puzzles');
  const { getLocalDateKey } = require('../src/game/daily') as typeof import('../src/game/daily');

  // Loading the testing library starts the fake timers anew, at the real date; Expo puts its own fetch in place.
  setClock();
  globalThis.fetch = fetchStub as never;

  const pass = async (ms: number, step = Math.min(ms, 1000)) => {
    for (let gone = 0; gone < ms; gone += step) {
      await act(async () => {
        await jest.advanceTimersByTimeAsync(step);
      });
    }
  };
  const screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  // Start-up, with the leaderboard's 2 s delay, is over before the player does anything.
  await pass(4000, 100);
  for (const { value, answered } of mockPhone.writes) {
    log(`(the app's own write at launch, answered=${answered}: ticketDay=${JSON.stringify(JSON.parse(value).ticketDay)} achievements=${JSON.stringify(JSON.parse(value).seenAchievements)})`);
  }
  mockPhone.writes = [];
  totals.length = 0;

  const top = () => {
    const { routes } = navigationRef.getRootState()!;
    const { key } = routes[routes.length - 1]!;
    return screen.UNSAFE_root.findAll(({ props }) => (props as { screenId?: string }).screenId === key)[0]!;
  };
  const today = getLocalDateKey(new Date());
  const puzzle = getPuzzleById(getDailySelectionForDate(today).puzzleId)!;
  const route = puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);

  return {
    pass,
    today,
    screenName: () => navigationRef.getCurrentRoute()?.name,
    /** On any mounted screen, not only the one on top. */
    messageShown: () =>
      screen.UNSAFE_root.findAll(
        ({ type, props }) => type === ('Text' as never) && (props as { children?: unknown }).children === NOT_SAVED,
      ).length > 0,
    tap: async (text: string) => {
      const found = [...within(top()).queryAllByLabelText(text), ...within(top()).queryAllByText(text)][0];
      if (!found) throw new Error(`nothing on ${navigationRef.getCurrentRoute()?.name} reads ${text}`);
      act(() => {
        fireEvent.press(found);
      });
      await pass(400, 100);
    },
    /** One stroke of the finger over the route of today's puzzle. */
    draw: async (from: number, to: number) => {
      const cells = route.slice(from, to + 1);
      const cell = (index: number) =>
        top().findAll(({ props }) => {
          const { index: at, onDragStart } = props as { index?: number; onDragStart?: unknown };
          return at === index && typeof onDragStart === 'function';
        })[0]!;
      const { size } = cell(cells[0]!).props as { size: number };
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
      await pass(400, 100);
    },
    half: Math.floor(route.length / 2),
    end: route.length - 1,
    kill: () => {
      clock = Date.now();
      screen.unmount();
      // The calls of a dead process are never answered to anyone.
      mockPhone.writes = [];
    },
  };
}

const stored = () =>
  JSON.parse(mockPhone.disk.get(KEY)!) as import('../src/storage/progressStorage').ProgressDocument;
const describeDisk = (today: string) => {
  const { settings, completedDaily, dailyDraft } = stored();
  return `sound=${settings.soundEnabled} vibration=${settings.vibrationEnabled} today solved=${today in completedDaily} draft=${dailyDraft !== null}`;
};

beforeEach(() => {
  clock = NOW;
  setClock();
  const storage = require('../src/storage/progressStorage') as typeof import('../src/storage/progressStorage');
  const { TERRAINS } = require('../src/game/types') as typeof import('../src/game/types');
  mockPhone.disk = new Map([
    [
      KEY,
      storage.serializeProgress({
        ...storage.createEmptyProgress(),
        settings: { ...storage.createEmptyProgress().settings, playerName: 'Testeur' },
        tutorialSeen: true,
        seenTerrains: [...TERRAINS],
        seenAchievements: [],
        playerId: 'savedplayer0000000000001',
        ticketDay: { date: '2026-11-02', startTickets: 0 },
      }),
    ],
  ]);
  mockPhone.plan = [];
  mockPhone.writes = [];
});
afterEach(() => {
  jest.useRealTimers();
});

/** Two settings (as in the counterexample), then today's puzzle in two strokes. */
async function play(app: Awaited<ReturnType<typeof launch>>) {
  await app.tap('Configuration');
  await app.tap('Effets sonores');
  await app.tap('Vibration');
  await app.tap('Fermer les paramètres');
  await app.tap('Puzzle du jour');
  await app.draw(0, app.half);
  await app.draw(app.half, app.end);
  await app.pass(9000);
}

it('never: one unanswered write, an hour of play, a restart', async () => {
  const app = await launch();
  const before = mockPhone.disk.get(KEY);
  mockPhone.plan = ['never'];
  await play(app);
  log(
    `after play: screen=${app.screenName()} native writes=${mockPhone.writes.length} answered=${mockPhone.writes.filter((write) => write.answered).length} message=${app.messageShown()}`,
  );
  expect(app.screenName()).toBe('DailySummary');

  let beats = 0;
  const heart = setInterval(() => {
    beats += 1;
  }, 1000);
  await app.pass(HOUR, 60_000);
  clearInterval(heart);
  log(
    `one hour later: heartbeat ticks=${beats} leaderboard bodies sent=${JSON.stringify(totals)} native writes=${mockPhone.writes.length} message=${app.messageShown()}`,
  );
  log(`disk: ${describeDisk(app.today)} unchanged=${mockPhone.disk.get(KEY) === before}`);
  expect(beats).toBe(3600);
  expect(totals.length).toBeGreaterThan(0);
  expect(mockPhone.writes).toHaveLength(1);
  expect(mockPhone.writes[0]!.answered).toBe(false);
  expect(app.messageShown()).toBe(false);
  expect(mockPhone.disk.get(KEY)).toBe(before);

  app.kill();
  const again = await launch();
  await again.tap('Puzzle du jour');
  log(`after restart: "Puzzle du jour" opens ${again.screenName()}, message=${again.messageShown()}`);
  expect(again.screenName()).toBe('Game');
  await again.draw(0, again.half);
  log(`a move in the new process: native writes=${mockPhone.writes.length} disk: ${describeDisk(again.today)}`);
  expect(stored().dailyDraft).not.toBeNull();
  again.kill();
});

it('control healthy: every change is stored', async () => {
  const app = await launch();
  await play(app);
  log(`healthy: native writes=${mockPhone.writes.length} message=${app.messageShown()} disk: ${describeDisk(app.today)}`);
  expect(app.today in stored().completedDaily).toBe(true);
  expect(app.messageShown()).toBe(false);
  app.kill();
});

it('control rejected: the player is told, and the next write stores everything', async () => {
  const app = await launch();
  mockPhone.plan = ['error'];
  await app.tap('Configuration');
  await app.tap('Effets sonores');
  log(`rejected: message=${app.messageShown()} disk: ${describeDisk(app.today)}`);
  expect(app.messageShown()).toBe(true);
  await app.tap('Vibration');
  log(`next write: message=${app.messageShown()} disk: ${describeDisk(app.today)}`);
  expect(app.messageShown()).toBe(false);
  expect(stored().settings).toMatchObject({ soundEnabled: false, vibrationEnabled: false });
  app.kill();
});

it('control slow: a write that answers after 60 s loses nothing, but says nothing meanwhile', async () => {
  const app = await launch();
  mockPhone.plan = ['after 60 s'];
  await play(app);
  log(
    `slow, before the answer: native writes=${mockPhone.writes.length} message=${app.messageShown()} disk: ${describeDisk(app.today)}`,
  );
  expect(app.today in stored().completedDaily).toBe(false);
  await app.pass(60_000);
  log(
    `slow, after the answer: native writes=${mockPhone.writes.length} message=${app.messageShown()} disk: ${describeDisk(app.today)}`,
  );
  expect(app.today in stored().completedDaily).toBe(true);
  app.kill();
});
