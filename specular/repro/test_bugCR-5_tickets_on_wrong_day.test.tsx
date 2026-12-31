/*
 * CR-5 (Scenario 5, changes of the local date), new version ed7b97c.
 *
 * The whole real app: <App/> with its navigation, ProgressProvider, useGame,
 * LeaderboardSync, the real leaderboard client and the LeaderboardScreen. The
 * daily puzzle is won through the screen, with the hint button. Nothing of the
 * app is replaced; only the platform around it is played by the test:
 *   - AsyncStorage.getItem rejects while `storageDown` is true,
 *   - AppState and the clock (a suspended phone runs no JavaScript timer),
 *   - `fetch`, by a PocketBase stand-in that follows docs/leaderboard-api.md.
 *
 * Every test prints what it saw ("SEEN ..."), then checks it.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StackActions } from '@react-navigation/native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { TERRAINS } from '../src/game/types';
import { getDailyProgressSummary } from '../src/game/dailyProgress';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

const D = '2026-11-06';
const D1 = '2026-11-07';
const PLAYER = 'abc123abc123abc123abc123';
const RECORD = PLAYER.slice(0, 15);
const RIVAL = 'zzzzzzzzzzzzzzz';
const BASE = 'http://127.0.0.1:18090/api/collections/scores/records';
const at = (day: number, hour: number, minute = 0, second = 0) =>
  new Date(2026, 10, day, hour, minute, second);

const getItem = jest.mocked(AsyncStorage.getItem);
const readStorage = getItem.getMockImplementation()!;
const originalFetch = globalThis.fetch;
jest.setTimeout(120_000);
const listeners = new Set<(status: AppStateStatus) => void>();
let storageDown = false;
let server: Map<string, Record<string, unknown>>;
let writes: string[];

function answer(status: number, body: unknown = {}) {
  return { ok: status < 400, status, json: async () => body } as Response;
}

/** docs/leaderboard-api.md: one record per player, an update must raise `rev`. */
async function pocketBase(input: unknown, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  if (!String(input).startsWith(BASE)) {
    throw new Error(`unexpected request to ${url.origin}`);
  }
  const id = decodeURIComponent(url.pathname.slice(new URL(BASE).pathname.length + 1));
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
  if (init.method === 'POST') {
    server.set(String(body.id), { rev: 0, ...body });
    writes.push(`${body.name} day=${body.day} dayTickets=${body.dayTickets}`);
    return answer(200, body);
  }
  if (id) {
    const record = server.get(id);
    if (!record) {
      return answer(404);
    }
    if (init.method === 'PATCH') {
      if (!(Number(body.rev) > Number(record.rev))) {
        return answer(404);
      }
      server.set(id, { ...record, ...body });
      writes.push(`${body.name} day=${body.day} dayTickets=${body.dayTickets}`);
    }
    return answer(200, server.get(id));
  }
  const field = url.searchParams.get('sort')?.slice(1) ?? 'stars';
  const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
  const items = [...server.values()]
    .filter((record) => !day || record.day === day)
    .sort((first, second) => Number(second[field]) - Number(first[field]));
  return answer(200, { items, totalItems: items.length });
}

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function go(action: () => void) {
  act(action);
  await pass(1000);
}

async function appState(status: AppStateStatus) {
  await act(async () => {
    [...listeners].forEach((listener) => listener(status));
    await jest.advanceTimersByTimeAsync(0);
  });
}

/** The phone is put away until `time`: its JavaScript timers do not run meanwhile. */
async function putAwayUntil(time: Date) {
  await appState('background');
  jest.setSystemTime(time);
  await appState('active');
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await readStorage(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

const route = () => navigationRef.getCurrentRoute();

async function start() {
  const screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
  return screen;
}
type Screen = Awaited<ReturnType<typeof start>>;

/** Presses the hint button until the board is solved and the train has arrived. */
async function winWithHints(screen: Screen) {
  for (let press = 0; press < 150 && route()?.name === 'Game'; press += 1) {
    const hint = screen.queryAllByLabelText('Indice');
    if (hint.length > 0) {
      act(() => fireEvent.press(hint[hint.length - 1]!));
    }
    await pass(200);
  }
  await pass(1000);
  expect(route()?.name).toBe('DailySummary');
}

async function playTodaysDaily(screen: Screen) {
  if (route()?.name === 'Tutorial') {
    // Without a readable save the app takes the player for a new one.
    await backToMenu();
  }
  await go(() => fireEvent.press(screen.getByLabelText('Puzzle du jour')));
  expect(route()).toMatchObject({ name: 'Game', params: { mode: 'daily', date: D } });
  await winWithHints(screen);
}

async function backToMenu() {
  await go(() => navigationRef.dispatch(StackActions.popToTop()));
}

/** What the player reads on the "today" board. */
async function readTodaysBoard(screen: Screen): Promise<string[]> {
  await go(() => navigationRef.navigate('Leaderboard'));
  await go(() => fireEvent.press(screen.getByText('Aujourd’hui')));
  const rows = screen
    .getAllByLabelText(/^\d+\. /)
    .map((row) => String(row.props.accessibilityLabel));
  const mine = String(screen.getByText(/^Toi : /).props.children);
  return [mine, ...rows];
}

function see(what: string, value: unknown) {
  process.stdout.write(`SEEN ${what}: ${JSON.stringify(value)}\n`);
}

beforeEach(async () => {
  jest.useFakeTimers({ now: at(6, 23, 40) });
  listeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.add(listener as never);
    return { remove: () => listeners.delete(listener as never) } as never;
  });
  storageDown = false;
  getItem.mockImplementation(async (key: string) => {
    if (storageDown) {
      throw new Error('disk busy');
    }
    return await readStorage(key);
  });
  writes = [];
  server = new Map([
    // Another player, who won one 10-ticket star on the next day.
    [RIVAL, { id: RIVAL, name: 'Zoe', day: D1, stars: 1, levels: 1, tickets: 30, dayTickets: 10, rev: 1 }],
  ]);
  globalThis.fetch = pocketBase as never;
  await AsyncStorage.clear();
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  progress.playerId = PLAYER;
  progress.settings.playerName = 'Lou';
  progress.ticketDay = { date: D, startTickets: 0 };
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function report(title: string) {
  const document = await stored();
  see(`${title}: completedDaily`, document.completedDaily);
  see(`${title}: ticketDay, ticketHistory`, [document.ticketDay, document.ticketHistory]);
  see(`${title}: leaderboard record`, server.get(RECORD));
  see(`${title}: leaderboard writes`, writes);
  return document;
}

describe('a daily puzzle won on 6 November', () => {
  it('BUG, resume: the save becomes readable the next morning', async () => {
    storageDown = true;
    const screen = await start();
    await playTodaysDaily(screen);
    see('resume: won at', new Date().toString());
    await backToMenu();
    storageDown = false;
    await putAwayUntil(at(7, 8));
    see('resume: save read at', new Date().toString());
    await pass(5000);
    // Nothing at all was won on 7 November.
    const document = await report('resume');
    const board = await readTodaysBoard(screen);
    see('resume: board of 7 November on screen', board);
    screen.unmount();

    // The solve itself is kept, on the right day.
    expect(Object.keys(document.completedDaily)).toEqual([D]);
    // Its tickets are not: 6 November has none, 7 November has them all.
    expect(document.ticketHistory[D]).toBe(0);
    expect(Number(server.get(RECORD)!.dayTickets)).toBeGreaterThan(0);
    expect(server.get(RECORD)!.day).toBe(D1);
    expect(board[1]).toMatch(/^1\. Lou/);
  });

  it('BUG, app left open: a retry succeeds just after midnight', async () => {
    jest.setSystemTime(at(6, 23, 57));
    storageDown = true;
    const screen = await start();
    await playTodaysDaily(screen);
    await backToMenu();
    const untilMidnight = at(7, 0).getTime() - Date.now();
    await pass(untilMidnight - 1000);
    see('open: still 6 November', new Date().toString());
    storageDown = false;
    // The next of the provider's own retries, at most a minute apart.
    await pass(61_000);
    see('open: save read before', new Date().toString());
    // The new document is on screen now; the leaderboard is told two seconds later.
    await pass(5000);
    const document = await report('open');
    screen.unmount();
    expect(document.ticketHistory[D]).toBe(0);
    expect(server.get(RECORD)).toMatchObject({ day: D1 });
    expect(Number(server.get(RECORD)!.dayTickets)).toBeGreaterThan(0);
  });

  it('CONTROL: the save becomes readable the same evening', async () => {
    storageDown = true;
    const screen = await start();
    await playTodaysDaily(screen);
    await backToMenu();
    storageDown = false;
    await putAwayUntil(at(6, 23, 55));
    await pass(5000);
    await report('same evening');
    const sameEvening = { ...server.get(RECORD) };
    await putAwayUntil(at(7, 8));
    await pass(5000);
    const document = await report('same evening, next morning');
    const board = await readTodaysBoard(screen);
    see('same evening: board of 7 November on screen', board);
    screen.unmount();
    expect(sameEvening).toMatchObject({ day: D });
    expect(Number(sameEvening.dayTickets)).toBeGreaterThan(0);
    expect(document.ticketHistory[D]).toBe(sameEvening.dayTickets);
    expect(server.get(RECORD)).toMatchObject({ day: D1, dayTickets: 0 });
  });

  it('CONTROL: the storage works all along', async () => {
    const screen = await start();
    await playTodaysDaily(screen);
    await backToMenu();
    await pass(5000);
    const evening = { ...server.get(RECORD) };
    await putAwayUntil(at(7, 8));
    await pass(5000);
    const document = await report('healthy');
    screen.unmount();
    expect(evening).toMatchObject({ day: D });
    expect(document.ticketHistory[D]).toBe(evening.dayTickets);
    expect(server.get(RECORD)).toMatchObject({ day: D1, dayTickets: 0 });
  });
});

describe('the rest of the Scenario, storage working', () => {
  it('a daily opened before midnight and won after it keeps its day; its tickets are today’s', async () => {
    jest.setSystemTime(at(6, 23, 59, 30));
    const screen = await start();
    await go(() => fireEvent.press(screen.getByLabelText('Puzzle du jour')));
    expect(route()).toMatchObject({ params: { mode: 'daily', date: D } });
    await pass(60_000);
    see('straddle: date when won', new Date().toString());
    await winWithHints(screen);
    await pass(3000);
    const document = await report('straddle');
    const summary = getDailyProgressSummary(document.completedDaily, document.dailyBestTimes, D1);
    see('straddle: streak on 7 November', summary.currentStreak);
    // Replaying it now is an archive game, and pays nothing more.
    await go(() => fireEvent.press(screen.getByText('Rejouer')));
    see('straddle: replay opens', route()?.params);
    expect(route()).toMatchObject({ name: 'Game', params: { mode: 'archive', date: D } });
    await go(() => navigationRef.dispatch(StackActions.popToTop()));
    // The menu now offers the new day's puzzle.
    await go(() => fireEvent.press(screen.getAllByLabelText('Puzzle du jour').at(-1)!));
    see('straddle: menu opens', route()?.params);
    expect(route()).toMatchObject({ name: 'Game', params: { mode: 'daily', date: D1 } });
    screen.unmount();
    expect(Object.keys(document.completedDaily)).toEqual([D]);
    expect(summary.currentStreak).toBe(1);
    expect(document.ticketHistory[D]).toBe(0);
    expect(server.get(RECORD)).toMatchObject({ day: D1 });
    expect(Number(server.get(RECORD)!.dayTickets)).toBeGreaterThan(0);
  });

  it('a clock moved by one hour, across midnight and back, loses no ticket', async () => {
    const screen = await start();
    await playTodaysDaily(screen);
    await backToMenu();
    await pass(5000);
    const evening = { ...server.get(RECORD) };
    await putAwayUntil(at(7, 0, 50));
    await pass(5000);
    see('one hour: after the step forward', server.get(RECORD));
    expect(server.get(RECORD)).toMatchObject({ day: D1, dayTickets: 0 });
    await putAwayUntil(at(6, 23, 50));
    await pass(5000);
    see('one hour: after the step back', server.get(RECORD));
    screen.unmount();
    expect(server.get(RECORD)).toMatchObject({ day: D, dayTickets: evening.dayTickets });
  });

  it('the limit of seven remembered days needs eight other dates before the day comes back', async () => {
    const seen: Record<number, unknown> = {};
    for (const jumps of [7, 8]) {
      const screen = await start();
      if (jumps === 7) {
        await playTodaysDaily(screen);
        await backToMenu();
        await pass(5000);
      }
      for (let jump = 1; jump <= jumps; jump += 1) {
        await putAwayUntil(at(6 + jump, 12));
        await pass(3000);
      }
      await putAwayUntil(at(6, 23, 50));
      await pass(3000);
      seen[jumps] = server.get(RECORD)!.dayTickets;
      screen.unmount();
      await pass(0);
    }
    see('seven-day limit: tickets of 6 November after 7 and 8 other dates', seen);
    expect(Number(seen[7])).toBeGreaterThan(0);
  });
});
