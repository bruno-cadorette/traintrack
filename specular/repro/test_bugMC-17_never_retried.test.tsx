/**
 * MC-17: a failed score submission is not sent again until something changes.
 *
 * Level 0 (black box). The real, unmodified <App /> is driven through its buttons
 * and text field and talks over real HTTP to a stand-in for the PocketBase server
 * on 127.0.0.1:18090. Replaced: native modules and the clock. The only fault is
 * the one of the counterexample: ONE request fails, then the server is fine.
 *
 * Each test asserts what the app DOES. Tests named BUG pass when the wrong
 * outcome happens; tests named CONTROL pass when the outcome is right.
 */
import http from 'node:http';
import vm from 'node:vm';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { DeviceEventEmitter } from 'react-native';

import App from '../App';
import { getLocalDateKey } from '../src/game/daily';
import { TERRAINS } from '../src/game/types';
import { fetchLeaderboard, LeaderboardBoard, scoreRecordId } from '../src/leaderboard/api';
import { LEADERBOARD_URL } from '../src/leaderboard/config';
import { createEmptyProgress, loadProgress, ProgressDocument, saveProgress } from '../src/storage/progressStorage';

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

const SECOND = 1000;
const HOUR = 3600 * SECOND;
const PLAYER = 'annsplayerid000000000001';
const RECORD = scoreRecordId(PLAYER);
const COLLECTION = '/api/collections/scores/records';
const LABEL = {
  daily: 'Puzzle du jour', hint: 'Indice', settings: 'Configuration', name: 'Ton nom', sound: 'Effets sonores',
  close: 'Fermer les paramètres', board: 'Ouvrir le classement', back: 'Retour au menu',
};

// --- the server: PocketBase's records API, in memory ------------------------------------------

type Fields = { name: string; day: string; tickets: number; dayTickets: number } & Record<string, unknown>;
type Fault = 'connection dropped' | '503' | 'no answer';
let records: Map<string, Fields>;
let log: { method: string; outcome: string }[];
/** What happens to the next save; afterwards the server is fine. */
let nextSave: Fault | null;
let faultOn: string | null;
let server: http.Server;
const say = (text: string) => process.stdout.write(`    ${text}\n`);
const clock = () => {
  const d = new Date();
  return `${getLocalDateKey(d)} ${d.toTimeString().slice(0, 8)}`;
};

function answer(request: http.IncomingMessage, response: http.ServerResponse, text: string) {
  const url = new URL(request.url!, LEADERBOARD_URL);
  const method = request.method!;
  const done = (status: number, body: unknown) => {
    log.push({ method, outcome: String(status) });
    say(`${clock()}  server: ${method} ${text ? `${text} ` : ''}-> ${status}`);
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  if (method === 'GET') {
    const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
    const items = [...records].map(([id, fields]) => ({ id, ...fields })).filter((item) => !day || item.day === day);
    return done(200, { items });
  }
  if (nextSave && (!faultOn || faultOn === method)) {
    const fault = nextSave;
    nextSave = null;
    if (fault === '503') {
      return done(503, {});
    }
    log.push({ method, outcome: fault });
    say(`${clock()}  server: ${method} ${text} -> ${fault}`);
    response.on('close', () => fault === 'no answer' && say(`${clock()}  server: the app gave up waiting`));
    return fault === 'connection dropped' ? request.socket.destroy() : undefined;
  }
  const { id: newId, ...fields } = JSON.parse(text) as Fields & { id?: string };
  const id = method === 'PATCH' ? url.pathname.slice(COLLECTION.length + 1) : newId!;
  if (method === 'PATCH' && !records.has(id)) {
    return done(404, {});
  }
  records.set(id, { ...records.get(id), ...fields } as Fields);
  return done(200, {});
}

const saves = () => log.filter(({ method }) => method !== 'GET');
/** A board as any other player's app reads it: the client's own function. */
async function othersSee(board: LeaderboardBoard): Promise<string[]> {
  const rows = await fetchLeaderboard(board, getLocalDateKey());
  return rows.map(({ name, value }) => `${name}=${value}`);
}

// --- the app -----------------------------------------------------------------------------------

let screen: ReturnType<typeof render>;
const realImmediate = vm.runInThisContext('setImmediate') as (done: () => void) => void;
const realNow = vm.runInThisContext('() => performance.now()') as () => number;

/** Lets sockets, promises and React finish what is under way; app time stands still. */
async function settle(quietMs = 25) {
  const until = realNow() + quietMs;
  await act(async () => {
    while (realNow() < until) await new Promise<void>((resolve) => realImmediate(resolve));
  });
}
/** App time passes in the foreground: every timer of the app runs. */
async function pass(ms: number, step = SECOND) {
  for (let left = ms; left > 0; left -= step) {
    act(() => {
      jest.advanceTimersByTime(Math.min(step, left));
    });
    await settle(ms > 60 * SECOND ? 1 : 15);
  }
}
async function tap(label: string) {
  const [target] = screen.queryAllByLabelText(label);
  if (!target) throw new Error(`nothing reads "${label}"`);
  fireEvent.press(target);
  await settle();
}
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
  say(`${clock()}  Ann starts the app`);
}
async function closeApp() {
  screen.unmount();
  await settle();
  say(`${clock()}  Ann closes the app`);
}
async function rename(name: string) {
  await tap(LABEL.settings);
  const [field] = screen.getAllByLabelText(LABEL.name);
  fireEvent.changeText(field!, name);
  fireEvent(field!, 'submitEditing');
  await settle();
  await tap(LABEL.close);
  say(`${clock()}  Ann types the name "${name}" in the settings`);
}
const stored = async (): Promise<ProgressDocument> => (await loadProgress()).document;
/** Opens today's puzzle and lets the Hint button lay every rail. */
async function solveDaily() {
  await tap(LABEL.daily);
  const today = getLocalDateKey();
  for (let taps = 0; taps < 300 && !(await stored()).completedDaily[today]; taps += 1) {
    await tap(LABEL.hint);
  }
  expect((await stored()).completedDaily[today]).toBeTruthy();
  say(`${clock()}  Ann solves the daily puzzle`);
}
async function appState(state: 'active' | 'background') {
  act(() => {
    DeviceEventEmitter.emit('appStateDidChange', { app_state: state });
  });
  await settle();
}

/** Ann has played before: she has a name, an id, and an up-to-date record. */
async function annAt(hour: number, name = 'Ann') {
  jest.setSystemTime(new Date(2026, 10, 2, hour));
  const document: ProgressDocument = {
    ...createEmptyProgress(),
    tutorialSeen: true,
    seenTerrains: [...TERRAINS],
    playerId: PLAYER,
    ticketDay: { date: getLocalDateKey(), startTickets: 0 },
  };
  document.settings.playerName = name;
  await saveProgress(document);
  await launch();
  await pass(5 * SECOND);
  if (name) {
    expect(records.get(RECORD)).toMatchObject({ name, tickets: 0 });
  }
  log = [];
}

beforeAll(async () => {
  if (LEADERBOARD_URL !== 'http://127.0.0.1:18090') throw new Error('refusing: the leaderboard is not local');
  // React Native's test environment has no fetch of its own; this is Node's.
  const nodeFetch = vm.runInThisContext('fetch') as typeof fetch;
  globalThis.fetch = ((url: string, init?: RequestInit) => {
    if (new URL(url).origin !== LEADERBOARD_URL) throw new Error(`blocked: ${url}`);
    return nodeFetch(url, init);
  }) as typeof fetch;
  server = http.createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk));
    request.on('end', () => answer(request, response, text));
  });
  await new Promise<void>((resolve) => server.listen(18090, '127.0.0.1', resolve));
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance'] });
  await AsyncStorage.clear();
  records = new Map([['lousrecordid000', { name: 'Lou', day: '2026-11-02', stars: 0, levels: 0, tickets: 10, dayTickets: 10 }]]);
  log = [];
  nextSave = null;
  faultOn = null;
  say('');
});
afterEach(async () => {
  cleanup();
  await settle();
  jest.useRealTimers();
});

// --- BUG ---------------------------------------------------------------------------------------

it.each<[Fault]>([
  ['connection dropped'],
  ['503'],
  ['no answer'],
])('BUG (counterexample): rename, one save fails (%s), the old name stays for 12 hours of play time', async (fault) => {
  await annAt(8);
  nextSave = fault;
  await rename('Bob');
  await pass(2 * SECOND);
  expect(saves()).toEqual([{ method: 'PATCH', outcome: fault }]);
  await pass(12 * HOUR, 30 * SECOND);
  say(`${clock()}  12 h later, app open all the time: saves sent = ${saves().length}, others see ${await othersSee('tickets')}`);
  expect(saves()).toHaveLength(1);
  expect((await stored()).settings.playerName).toBe('Bob');
  expect(await othersSee('tickets')).toContain('Ann=0');
  // Effect, timer and network are alive: only a new change makes them send.
  await rename('Zoe');
  await pass(3 * SECOND);
  expect(saves()).toHaveLength(2);
  expect(await othersSee('tickets')).toContain('Zoe=0');
}, 120_000);

it('BUG: nothing the app notices makes it try again, not even its own successful requests to the server', async () => {
  await annAt(8);
  nextSave = 'connection dropped';
  await solveDaily();
  await pass(30 * SECOND);
  expect(saves()).toHaveLength(1);
  // The train has run, the summary is on screen: back to the menu.
  await tap(LABEL.back);
  await tap(LABEL.board);
  fireEvent.press(screen.getByText('Aujourd’hui'));
  await pass(5 * SECOND);
  const own = screen.getAllByLabelText(/^\d+\. Ann \(toi\), /)[0]!.props.accessibilityLabel as string;
  say(`${clock()}  Ann opens the Today board (GET ${log.find(({ method }) => method === 'GET')!.outcome}) and reads "${own}"; others see ${await othersSee('day')}`);
  expect(Number(own.split(', ')[1])).toBeGreaterThan(0);
  await tap(LABEL.back);
  // Changes the progress document, not the ranked values.
  await tap(LABEL.settings);
  await tap(LABEL.sound);
  await tap(LABEL.close);
  await appState('background');
  jest.setSystemTime(Date.now() + HOUR);
  await appState('active');
  await pass(60 * SECOND);
  say(`${clock()}  sound setting changed, app away for 1 h and back: saves sent = ${saves().length}, others see ${await othersSee('tickets')}`);
  expect(saves()).toHaveLength(1);
  expect(await othersSee('tickets')).toContain('Ann=0');
}, 120_000);

it('BUG: the tickets of the day never reach the Today board; the next launch sends the next day', async () => {
  await annAt(8);
  nextSave = 'connection dropped';
  await solveDaily();
  await pass(30 * SECOND);
  await closeApp();
  const solvedDays = Object.keys((await stored()).completedDaily);
  expect(solvedDays).toEqual(['2026-11-02']);
  jest.setSystemTime(new Date(2026, 10, 2, 23, 59));
  const today = await othersSee('day');
  say(`${clock()}  others see on the Today board: ${today}`);
  expect(today).toEqual(['Lou=10', 'Ann=0']);
  jest.setSystemTime(new Date(2026, 10, 3, 8));
  await launch();
  await pass(5 * SECOND);
  say(`${clock()}  record after the next day's launch: ${JSON.stringify(records.get(RECORD))}`);
  expect(saves().slice(1)).toEqual([{ method: 'PATCH', outcome: '200' }]);
  expect(records.get(RECORD)).toMatchObject({ day: '2026-11-03', dayTickets: 0 });
}, 120_000);

it('BUG: a new player whose first save fails is on no board at all', async () => {
  await annAt(8, '');
  nextSave = 'connection dropped';
  faultOn = 'POST';
  await rename('Ann');
  await pass(HOUR, 10 * SECOND);
  say(`${clock()}  1 h later: saves ${JSON.stringify(saves())}, others see ${await othersSee('tickets')}`);
  expect(saves()).toEqual([{ method: 'PATCH', outcome: '404' }, { method: 'POST', outcome: 'connection dropped' }]);
  expect(await othersSee('tickets')).toEqual(['Lou=10']);
}, 120_000);

// --- CONTROL -----------------------------------------------------------------------------------

it('CONTROL: with no failure the same steps reach the server in 2 seconds', async () => {
  await annAt(8);
  await rename('Bob');
  await pass(3 * SECOND);
  expect(saves()).toEqual([{ method: 'PATCH', outcome: '200' }]);
  expect(await othersSee('tickets')).toContain('Bob=0');
  await solveDaily();
  await pass(3 * SECOND);
  expect(records.get(RECORD)!.dayTickets).toBeGreaterThan(0);
}, 120_000);

it('CONTROL: after the failure the sender still works, a later ranked change repairs the record', async () => {
  await annAt(8);
  nextSave = 'connection dropped';
  await rename('Bob');
  await pass(HOUR, 10 * SECOND);
  expect(saves()).toHaveLength(1);
  await solveDaily();
  await pass(3 * SECOND);
  expect(saves()).toHaveLength(2);
  expect(records.get(RECORD)).toMatchObject({ name: 'Bob' });
}, 120_000);

it('CONTROL: a new launch on the same day repairs the record', async () => {
  await annAt(8);
  nextSave = 'connection dropped';
  await rename('Bob');
  await pass(HOUR, 10 * SECOND);
  await closeApp();
  await launch();
  await pass(3 * SECOND);
  expect(records.get(RECORD)).toMatchObject({ name: 'Bob' });
}, 120_000);
