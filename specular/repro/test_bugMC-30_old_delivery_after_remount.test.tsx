/**
 * MC-30: a leaderboard delivery that outlives its component overwrites the newer
 * record with an older name. Run it with test_bugMC-30_run.sh.
 *
 * Real: <App /> and everything under it (settings dialog, provider, storage
 * queue, LeaderboardSync, api.ts, leaderboard screen), the clock, HTTP over TCP,
 * and a PocketBase server set up as docs/leaderboard-api.md says.
 * Simulated: the activity recreation (unmount + mount of the root in the same
 * JavaScript runtime, what ReactDelegate.onHostDestroy/loadApp do), and the
 * network, which can hold one request back before the server gets it.
 *
 * The BUG tests pass when the defect shows. With a correct client they fail.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, AppStateStatus } from 'react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { CAMPAIGN_LEVELS } from '../src/content/campaignLevels';
import { TERRAINS } from '../src/game/types';
import { LEADERBOARD_URL } from '../src/leaderboard/config';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

const http = require('http');
const PB = new URL(process.env.MC30_PB_URL!);
const TOKEN = process.env.MC30_PB_TOKEN!;
const RECORDS = '/api/collections/scores/records';
const APP_ORIGIN = 'http://127.0.0.1:18090';

/** How long the slow request needs to reach the server; the app gives up at 10 s. */
const HELD_MS = 7_500;

jest.setTimeout(180_000);

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const wait = (ms: number) => act(async () => await sleep(ms));

let started = Date.now();
const log = (text: string) =>
  process.stdout.write(`  ${((Date.now() - started) / 1000).toFixed(2).padStart(6)}s  ${text}\n`);

// --- the server, seen directly ---------------------------------------------------------

type Answer = { status: number; text: string };
function call(method: string, path: string, body?: string, headers = {}, signal?: AbortSignal) {
  return new Promise<Answer>((resolve, reject) => {
    const request = http.request(
      { host: PB.hostname, port: PB.port, method, path, headers, agent: false },
      (response: any) => {
        let text = '';
        response.on('data', (chunk: unknown) => (text += String(chunk)));
        response.on('end', () => resolve({ status: response.statusCode, text }));
      },
    );
    request.on('error', reject);
    signal?.addEventListener('abort', () => request.destroy(new Error('aborted')));
    request.end(body);
  });
}
async function serverRecords(): Promise<any[]> {
  return JSON.parse((await call('GET', RECORDS)).text).items;
}
async function serverRecord(playerId: string): Promise<any> {
  return (await serverRecords()).find(({ id }) => id === playerId.slice(0, 15)) ?? null;
}
const show = (record: any) =>
  record
    ? `name=${record.name} stars=${record.stars} levels=${record.levels} tickets=${record.tickets} rev=${record.rev}`
    : 'none';

// --- the network between the app and the server ----------------------------------------------

let requests: { id: number; method: string; name?: string }[] = [];
let holdNextGetMs = 0;
let holding = false;

/** The app's `fetch`: one TCP connection per request; the first GET may travel slowly. */
async function network(url: string, init: RequestInit = {}) {
  const target = new URL(url);
  if (target.origin !== APP_ORIGIN) {
    throw new Error(`blocked: ${url}`);
  }
  const method = init.method ?? 'GET';
  const isBoard = target.search !== '';
  const id = requests.length + 1;
  const sent = init.body ? JSON.parse(init.body as string) : undefined;
  requests.push({ id, method, name: sent?.name });
  const held = !isBoard && method === 'GET' ? holdNextGetMs : 0;
  if (held) {
    holdNextGetMs = 0;
    holding = true;
  }
  const what = `#${id} ${method}${isBoard ? ' board' : ''}${sent ? ` name=${sent.name} stars=${sent.stars} rev=${sent.rev}` : ''}`;
  log(`app -> ${what}${held ? '   (slow connection)' : ''}`);
  if (held) {
    await sleep(held);
    holding = false;
    if (init.signal?.aborted) {
      log(`       #${id} given up by the app`);
      throw new Error('aborted');
    }
    log(`       #${id} reaches the server only now`);
  }
  const answer = await call(
    method,
    target.pathname + target.search,
    init.body as string | undefined,
    { ...(init.headers as object), ...(init.body ? { 'Content-Length': Buffer.byteLength(init.body as string) } : {}) },
    init.signal ?? undefined,
  );
  const got = isBoard || !answer.text ? undefined : JSON.parse(answer.text);
  log(`app <- #${id} ${answer.status}${got?.name ? ` (name=${got.name} rev=${got.rev})` : ''}`);
  return {
    ok: answer.status >= 200 && answer.status < 300,
    status: answer.status,
    json: async () => JSON.parse(answer.text),
  };
}

// --- the phone ------------------------------------------------------------------------------------

let screen: ReturnType<typeof render>;
let stateListeners: ((status: AppStateStatus) => void)[] = [];
const label = (key: Parameters<typeof t>[1]) => t('fr', key);

function save(playerId: string | null, name: string): ProgressDocument {
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  document.seenTerrains = [...TERRAINS];
  document.settings.language = 'fr';
  document.settings.playerName = name;
  document.playerId = playerId;
  if (name) {
    const level = CAMPAIGN_LEVELS[0]!.id;
    document.completedCampaignIds = [level];
    document.campaignStars = { [level]: 3 };
  }
  return document;
}
async function mount() {
  screen = render(<App />);
  act(() => {
    // First layout pass of the native SafeAreaProvider.
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await wait(300);
}
async function tap(key: Parameters<typeof t>[1]) {
  fireEvent.press(screen.getByLabelText(label(key)));
  await wait(200);
}
async function rename(name: string) {
  await tap('settings');
  await wait(400);
  const field = screen.getByLabelText(label('playerName'));
  fireEvent.changeText(field, name);
  await wait(600);
  fireEvent(field, 'submitEditing');
  await tap('closeSettings');
  log(`player: name set to "${name}" in the settings`);
}
/** Android recreates the activity: a new root in the same JavaScript runtime. */
async function recreateActivity() {
  screen.unmount();
  await mount();
  log('phone: activity recreated (font size changed), same JavaScript runtime');
}
async function otherPlayersBoard(): Promise<string[]> {
  screen.unmount();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save(null, '')));
  await mount();
  await tap('leaderboardOpen');
  await wait(1500);
  const rows = screen
    .UNSAFE_root.findAll(({ type, props }: any) => type === 'View' && /^\d+\. /.test(props.accessibilityLabel ?? ''))
    .map(({ props }: any) => props.accessibilityLabel as string);
  screen.unmount();
  return rows;
}
const stored = async () =>
  JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;

/**
 * With the 4 s already waited, longer than send delay + time limit + first retry
 * (2 + 10 + 15 s); then the player comes back to the game, which also retries.
 */
async function nothingMoreIsSent(): Promise<number> {
  const before = requests.length;
  await wait(25_000);
  act(() => [...stateListeners].forEach((listener) => listener('background')));
  await wait(500);
  act(() => [...stateListeners].forEach((listener) => listener('active')));
  await wait(3_000);
  return requests.length - before;
}

beforeEach(async () => {
  if (LEADERBOARD_URL !== APP_ORIGIN) {
    throw new Error(`refusing to run against ${LEADERBOARD_URL}`);
  }
  for (const { id } of await serverRecords()) {
    await call('DELETE', `${RECORDS}/${id}`, undefined, { Authorization: TOKEN });
  }
  await AsyncStorage.clear();
  requests = [];
  holdNextGetMs = 0;
  holding = false;
  stateListeners = [];
  globalThis.fetch = network as never;
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: any) => {
    stateListeners.push(listener);
    return { remove: () => void (stateListeners = stateListeners.filter((item) => item !== listener)) };
  }) as never);
  process.stdout.write(`\n[${expect.getState().currentTestName}]\n`);
  started = Date.now();
});

type Options = { newName: string; slow: boolean; recreate: boolean; known: boolean };

/** Launch as Ann, change the name while Ann's first request is under way, recreate the activity. */
async function play(playerId: string, { newName, slow, recreate, known }: Options) {
  if (known) {
    const body = JSON.stringify({ id: playerId.slice(0, 15), name: 'Ann', day: '2026-01-01', stars: 3, levels: 1, tickets: 1, dayTickets: 0, rev: 4 });
    const { status } = await call('POST', RECORDS, body, { 'Content-Type': 'application/json', 'Content-Length': body.length });
    expect(status).toBe(200);
  }
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save(playerId, 'Ann')));
  log(`server record: ${show(await serverRecord(playerId))}`);
  holdNextGetMs = slow ? HELD_MS : 0;
  await mount();
  log('player: Ann opens the game');
  while (requests.length === 0) {
    await wait(50);
  }
  await rename(newName);
  if (recreate) {
    await recreateActivity();
  }
  // Until the held request has arrived and every request is answered; 4 s covers the send delay.
  while (holding) {
    await wait(100);
  }
  await wait(4_000);
  const record = await serverRecord(playerId);
  log(`saved name on the phone : "${(await stored()).settings.playerName}"`);
  log(`server record           : ${show(record)}`);
  return record;
}

it('control 1: slow request, no recreation', async () => {
  const record = await play('ctrlone00000001xxxxxxxxx', { newName: 'Bob', slow: true, recreate: false, known: false });
  expect(record.name).toBe('Bob');
  screen.unmount();
});

it('control 2: recreation, normal network', async () => {
  const record = await play('ctrltwo00000002xxxxxxxxx', { newName: 'Bob', slow: false, recreate: true, known: false });
  expect(record.name).toBe('Bob');
  screen.unmount();
});

it.each([
  ['first record (the counterexample)', 'firstrec0000003xxxxxxxxx', false],
  ['returning player', 'returning000004xxxxxxxxx', true],
])('BUG rename, %s: the older name replaces the newer one', async (_title, playerId, known) => {
  const record = await play(playerId, { newName: 'Bob', slow: true, recreate: true, known });
  const names = requests.filter(({ method }) => method !== 'GET').map(({ name }) => name);
  expect(names).toEqual(['Bob', 'Ann']);
  expect((await stored()).settings.playerName).toBe('Bob');
  expect(record.name).toBe('Ann');

  const more = await nothingMoreIsSent();
  log(`requests in the next 28 s, with a return to the game: ${more}`);
  expect(more).toBe(0);
  expect((await serverRecord(playerId)).name).toBe('Ann');

  const mine = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  const rows = await otherPlayersBoard();
  log(`another player's screen : ${JSON.stringify(rows)}`);
  expect(rows).toEqual(['1. Ann, 3']);

  // What ends it: the player's next launch.
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, mine!);
  await mount();
  await wait(4_000);
  const repaired = await serverRecord(playerId);
  log(`after the player's next launch: ${show(repaired)}`);
  expect(repaired.name).toBe('Bob');
  screen.unmount();
});

it('BUG name cleared: the player who left is back on the boards, for good', async () => {
  const playerId = 'leavesboard0005xxxxxxxxx';
  const record = await play(playerId, { newName: '', slow: true, recreate: true, known: true });
  const names = requests.filter(({ method }) => method !== 'GET').map(({ name }) => name);
  expect(names).toEqual(['-', 'Ann']);
  expect((await stored()).settings.playerName).toBe('');
  expect((await stored()).leaderboardRemoval).toBe(false);
  expect(record).toMatchObject({ name: 'Ann', stars: 3 });

  const more = await nothingMoreIsSent();
  log(`requests in the next 28 s, with a return to the game: ${more}`);
  expect(more).toBe(0);

  const mine = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  const rows = await otherPlayersBoard();
  log(`another player's screen : ${JSON.stringify(rows)}`);
  expect(rows).toEqual(['1. Ann, 3']);

  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, mine!);
  const before = requests.length;
  await mount();
  await wait(4_000);
  const after = await serverRecord(playerId);
  log(`after the player's next launch: ${show(after)} (requests sent: ${requests.length - before})`);
  expect(after.name).toBe('Ann');
  screen.unmount();
});
