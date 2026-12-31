/**
 * MC-23: a message equal to the last settled one is not sent while another one
 * is under way, so the leaderboard keeps the other one.
 *
 * End to end: the whole <App/> (real provider, storage queue, LeaderboardSync,
 * api client, settings dialog and leaderboard screen). The player only types in
 * the name field. Nothing in src/ is mocked; only `fetch` is replaced, by an
 * in-memory server that follows docs/leaderboard-api.md. RTT is its answer time.
 *
 * MC23_EXPECT=stuck      (ed7b97c)                      the bug is asserted
 * MC23_EXPECT=converges  (e2d8cde, or ed7b97c + fix)    the right result is asserted
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';

const STUCK = (process.env.MC23_EXPECT ?? 'stuck') === 'stuck';
const OLD_CLIENT = process.env.MC23_OLD_CLIENT === '1';
const RECORDS = '/api/collections/scores/records';
const ANN = 'annannannannannannannann';
const BOB = 'bobbobbobbobbobbobbobbob';
const ANN_RECORD = ANN.slice(0, 15);
const HOUR = 3600_000;
/** When "Ann" comes back, in ms after "Lou": dense where a 100 ms answer time leaves a window. */
const DELAYS = [1000, 1500, 1900, 2000, 2100, 2200, 2500, 3000, 4000, 5000, 6000, 7000, 7900, 8000, 9000];

jest.setTimeout(120_000);

type Row = Record<string, unknown> & { rev: number };

/** docs/leaderboard-api.md: Update rule `@request.body.rev > rev`, 404 when it refuses. */
class PocketBase {
  records = new Map<string, Row>();
  /** Writes and record reads, not the boards. */
  log: string[] = [];
  rtt = 0;
  /** Carries the next PATCH out, but its answer never gets back. */
  loseNextPatchAnswer = false;
  private start = Date.now();

  fetch = async (url: string, init: RequestInit = {}) => {
    const { host, pathname, searchParams } = new URL(url);
    if (host !== '127.0.0.1:18090') {
      throw new Error(`unexpected host ${host}`);
    }
    await this.travel(init.signal);
    const method = init.method ?? 'GET';
    const [status, body] = this.handle(method, pathname, searchParams, init.body as string);
    if (method === 'PATCH' && this.loseNextPatchAnswer) {
      this.loseNextPatchAnswer = false;
      this.log.push('    (the answer to this PATCH is lost)');
      throw new TypeError('Network request failed');
    }
    await this.travel(init.signal);
    return { ok: status < 400, status, json: async () => body } as Response;
  };

  private travel(signal?: AbortSignal | null) {
    return new Promise<void>((resolve, reject) => {
      if (this.rtt === 0) {
        resolve();
        return;
      }
      setTimeout(resolve, this.rtt / 2);
      signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });
  }

  private handle(method: string, path: string, query: URLSearchParams, text?: string): [number, unknown] {
    const id = path.slice(RECORDS.length + 1);
    const body = text ? (JSON.parse(text) as Row) : null;
    const at = `t=${((Date.now() - this.start) / 1000).toFixed(1)}s`;
    if (method === 'GET' && !id) {
      const field = query.get('sort')!.slice(1);
      const items = [...this.records]
        .map(([key, row]) => ({ id: key, name: row.name, [field]: row[field] }))
        .sort((a, b) => Number(b[field]) - Number(a[field]));
      return [200, { items }];
    }
    let status = 200;
    const stored = this.records.get(method === 'POST' ? String(body!.id) : id);
    if (method === 'POST') {
      status = stored ? 400 : 200;
      if (!stored) {
        this.records.set(String(body!.id), { ...body!, rev: 0 });
      }
    } else if (!stored) {
      status = 404;
    } else if (method === 'PATCH') {
      // The old version sends no revision: its collection had no Update rule.
      if (OLD_CLIENT || body!.rev > stored.rev) {
        this.records.set(id, { ...stored, ...body! });
      } else {
        status = 404;
      }
    }
    this.log.push(
      `    ${at} ${method}${body ? ` name=${JSON.stringify(body.name)} stars=${body.stars}` : ''} -> ${status}`,
    );
    return [status, this.records.get(id) ?? {}];
  }

  record() {
    const { name, stars } = this.records.get(ANN_RECORD) ?? {};
    return `${name}/${stars}`;
  }
}

const originalFetch = globalThis.fetch;
const listeners: ((status: AppStateStatus) => void)[] = [];
let server: PocketBase;

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function saveOf(playerId: string, name: string, levels: number) {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  progress.playerId = playerId;
  progress.settings.playerName = name;
  progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, levels);
  progress.campaignStars = Object.fromEntries(
    progress.completedCampaignIds.map((id) => [id, 3 as const]),
  );
  return serializeProgress(progress);
}

async function launch() {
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
type Screen = Awaited<ReturnType<typeof launch>>;

async function openSettings(screen: Screen) {
  fireEvent.press(screen.getByLabelText('Configuration'));
  await pass(0);
}

/** Types a name and presses "done" on the keyboard. */
async function rename(screen: Screen, name: string) {
  fireEvent.changeText(screen.getByLabelText('Ton nom'), name);
  fireEvent(screen.getByLabelText('Ton nom'), 'submitEditing');
  await pass(0);
}

/** The rows a player reads on the leaderboard screen. */
async function readBoard(screen: Screen) {
  act(() => navigationRef.navigate('Leaderboard'));
  await pass(1000 + 4 * server.rtt);
  const rows = screen
    .queryAllByLabelText(/^\d+\. .+, \d+$/)
    .map((row) => row.props.accessibilityLabel as string);
  act(() => navigationRef.goBack());
  await pass(1000);
  return rows;
}

/** Another player opens the leaderboard on their own phone, while Ann's game stays as it is. */
async function readBoardAsBob() {
  const annsPhone = (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, saveOf(BOB, '', 0));
  const screen = await launch();
  const rows = await readBoard(screen);
  screen.unmount();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, annsPhone);
  return rows;
}

const returnToGame = () => act(() => [...listeners].forEach((listener) => listener('active')));

/** Six more hours the same day, back to the game every hour: any retry would show here. */
async function waitLong() {
  const before = server.log.length;
  for (let hour = 0; hour < 6; hour += 1) {
    await pass(HOUR);
    returnToGame();
  }
  await pass(60_000);
  return server.log.length - before;
}

const lines: string[] = [];
const say = (text: string) => lines.push(text);

/** Ann opens the game with her save (one level, 3 stars) and her record settles. */
async function annIsListed(rtt: number) {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, saveOf(ANN, 'Ann', 1));
  server.rtt = rtt;
  const screen = await launch();
  await pass(2000 + 3 * rtt);
  expect(server.record()).toBe('Ann/3');
  await openSettings(screen);
  return screen;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  server = new PocketBase();
  globalThis.fetch = server.fetch as never;
  listeners.length = 0;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    listeners.push(listener as never);
    return { remove: () => listeners.splice(listeners.indexOf(listener as never), 1) } as never;
  });
  await AsyncStorage.clear();
  lines.length = 0;
});

afterEach(() => {
  process.stdout.write(`\n[${expect.getState().currentTestName}]\n${lines.join('\n')}\n`);
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

function report(title: string) {
  say(`  ${title}`);
  server.log.splice(0).forEach((line) => say(line));
}

it('control: with a pause between the changes, the record follows the name', async () => {
  const screen = await annIsListed(200);
  await rename(screen, 'Lou');
  await pass(10_000);
  expect(server.record()).toBe('Lou/3');
  await rename(screen, 'Ann');
  await pass(10_000);
  report('Ann -> Lou -> Ann, 10 s apart');
  say(`  record=${server.record()}`);
  expect(server.record()).toBe('Ann/3');
  screen.unmount();
});

it('level 0: name A, B, A at several delays, for several answer times', async () => {
  const stuckAt: Record<number, number[]> = {};
  for (const rtt of [0, 100, 1000, 3000]) {
    stuckAt[rtt] = [];
    for (const delay of DELAYS) {
      server = new PocketBase();
      globalThis.fetch = server.fetch as never;
      const screen = await annIsListed(rtt);
      await rename(screen, 'Lou');
      await pass(delay);
      await rename(screen, 'Ann');
      await pass(60_000);
      if (server.record() !== 'Ann/3') {
        stuckAt[rtt].push(delay);
      }
      screen.unmount();
      await pass(0);
    }
    const hits = stuckAt[rtt];
    say(
      `  answer time ${rtt} ms: ` +
        (hits.length
          ? `record keeps "Lou" when "Ann" comes back ${hits.join(', ')} ms after (${hits.length} of ${DELAYS.length} delays)`
          : 'the record always ends as "Ann"'),
    );
  }
  expect(stuckAt[0]).toEqual([]);
  for (const rtt of [100, 1000, 3000]) {
    expect(stuckAt[rtt].length > 0).toBe(STUCK);
  }
});

it('name A, B, A while B is being sent: the other players keep seeing B', async () => {
  const screen = await annIsListed(1000);
  await rename(screen, 'Lou');
  await pass(2500);
  await rename(screen, 'Ann');
  await pass(10_000);
  report('Ann -> Lou, then back to Ann 2.5 s later (answer time 1 s)');
  const sent = await waitLong();
  say(`  requests in the next 6 hours, 6 returns to the game: ${sent}`);
  const own = await readBoard(screen);
  const others = await readBoardAsBob();
  say(`  record=${server.record()}  Ann's screen=${JSON.stringify(own)}  Bob's screen=${JSON.stringify(others)}`);
  if (STUCK) {
    expect(sent).toBe(0);
  }
  expect(own).toEqual(['1. Ann (toi), 3']);
  expect(others).toEqual([STUCK ? '1. Lou, 3' : '1. Ann, 3']);
  screen.unmount();
});

it('counterexample: name cleared, then typed again while the removal is being sent', async () => {
  const screen = await annIsListed(1000);
  await rename(screen, '');
  await pass(3600);
  await rename(screen, 'Ann');
  await pass(10_000);
  report('Ann -> (empty), then Ann again 3.6 s later (answer time 1 s)');
  const sent = await waitLong();
  say(`  requests in the next 6 hours, 6 returns to the game: ${sent}`);
  const own = await readBoard(screen);
  const others = await readBoardAsBob();
  say(`  record=${server.record()}  Ann's screen=${JSON.stringify(own)}  Bob's screen=${JSON.stringify(others)}`);
  expect(own).toEqual(['1. Ann (toi), 3']);
  if (STUCK) {
    expect(sent).toBe(0);
    expect(server.record()).toBe('-/0');
  }
  expect(others).toEqual(STUCK ? [] : ['1. Ann, 3']);
  screen.unmount();

  // What ends it: a new launch forgets settledKeyRef.
  const again = await launch();
  await pass(10_000);
  report('after a new launch');
  say(`  record=${server.record()}`);
  expect(server.record()).toBe('Ann/3');
  again.unmount();
});

(OLD_CLIENT ? it.skip : it)('name cleared, typed and cleared again: the player who left stays listed', async () => {
  const screen = await annIsListed(1000);
  await rename(screen, '');
  await pass(20_000);
  expect(server.record()).toBe('-/0');
  report('Ann -> (empty): taken off');
  await rename(screen, 'Ann');
  await pass(2500);
  await rename(screen, '');
  await pass(10_000);
  report('Ann typed again, cleared 2.5 s later (answer time 1 s)');
  const before = server.log.length;
  for (let hour = 0; hour < 26; hour += 1) {
    await pass(HOUR);
    returnToGame();
  }
  const sent = server.log.length - before;
  say(`  requests in the next 26 hours (one midnight), 26 returns to the game: ${sent}`);
  const others = await readBoardAsBob();
  say(`  record=${server.record()}  Bob's screen=${JSON.stringify(others)}`);
  if (STUCK) {
    expect(sent).toBe(0);
  }
  expect(others).toEqual(STUCK ? ['1. Ann, 3'] : []);
  screen.unmount();
});

(OLD_CLIENT ? it.skip : it)('B reached the server but its answer was lost: going back to A sends nothing', async () => {
  const screen = await annIsListed(300);
  server.loseNextPatchAnswer = true;
  await rename(screen, 'Lou');
  await pass(8000);
  expect(server.record()).toBe('Lou/3');
  // No request is under way any more; the next try is 15 s after the failure.
  await rename(screen, 'Ann');
  await pass(10_000);
  report('Ann -> Lou (answer lost), then back to Ann 8 s later');
  const sent = await waitLong();
  say(`  requests in the next 6 hours, 6 returns to the game: ${sent}`);
  say(`  record=${server.record()}`);
  if (STUCK) {
    expect(sent).toBe(0);
  }
  expect(server.record()).toBe(STUCK ? 'Lou/3' : 'Ann/3');
  screen.unmount();
});
