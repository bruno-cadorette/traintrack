/**
 * MC-19: clearing the name leaves the old public record on the leaderboard.
 *
 * Level 0. The real <App /> is driven through its own buttons and text field.
 * Nothing in src/ is changed or mocked. Only the leaderboard server is a stub:
 * `fetch` to LEADERBOARD_URL goes to an in-memory PocketBase "scores"
 * collection with the rules of docs/leaderboard-api.md (list, view, create and
 * update open; delete locked). `name` is required, 1 to 16 characters.
 * Any request to another host throws, so nothing can leave the machine.
 */
import { readFileSync, writeFileSync } from 'fs';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import App from '../App';
import { fetchLeaderboard, LEADERBOARD_BOARDS, scoreRecordId } from '../src/leaderboard/api';
import { LEADERBOARD_URL } from '../src/leaderboard/config';
import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { getLocalDateKey } from '../src/game/daily';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress, PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

// The native side reports the screen insets; under Jest the library's own mock does.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default);

jest.setTimeout(60_000);

/** Carries the phone's storage and the server rows from one process to the next. */
const STATE_FILE = process.env.MC19_STATE!;
/** LeaderboardSync waits 2 s before it sends; five times that is ample. */
const QUIET_MS = 10_000;

type Row = Record<string, unknown> & { id: string; name: string };
const rows = new Map<string, Row>();
const log: string[] = [];
const say = (line: string) => process.stdout.write(`${line}\n`);

function answer(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response;
}

async function pocketBase(input: unknown, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  if (url.origin !== LEADERBOARD_URL) {
    throw new Error(`blocked request to ${url.origin}`);
  }
  const method = init.method ?? 'GET';
  const base = '/api/collections/scores/records';
  const id = url.pathname.slice(base.length + 1);
  const body = init.body ? (JSON.parse(String(init.body)) as Row) : null;
  const done = (status: number, result: unknown) => {
    log.push(`${method} ${id ? '/{id}' : ''} name=${body ? JSON.stringify(body.name) : '-'} -> ${status}`);
    return answer(status, result);
  };
  if (method === 'GET') {
    const field = url.searchParams.get('sort')!.slice(1);
    const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
    const items = [...rows.values()]
      .filter((row) => !day || row.day === day)
      .sort((a, b) => Number(b[field]) - Number(a[field]))
      .map((row) => ({ id: row.id, name: row.name, [field]: row[field] }));
    return done(200, { page: 1, perPage: 50, items });
  }
  if (method === 'DELETE') return done(403, {}); // "Delete: locked (superusers only)"
  if (body && (!body.name || body.name.length > 16)) return done(400, {});
  if (method === 'PATCH') {
    const row = rows.get(id);
    if (!row) return done(404, {});
    rows.set(id, { ...row, ...body });
    return done(200, rows.get(id));
  }
  rows.set(body!.id, body!);
  return done(200, body);
}

const pause = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const writes = () => log.filter((line) => !line.startsWith('GET'));
const stored = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;

/** An ordinary save: tutorial seen, two campaign levels won, no name, no player id. */
function ordinarySave(stars: 1 | 2 | 3): ProgressDocument {
  const save = createEmptyProgress();
  save.tutorialSeen = true;
  save.settings.language = 'en';
  save.completedCampaignIds = ['campaign-01', 'campaign-02'];
  save.campaignStars = { 'campaign-01': stars, 'campaign-02': stars };
  return save;
}

async function openApp() {
  render(<App />);
  await waitFor(() => expect(screen.getByLabelText('Open the leaderboard')).toBeTruthy(), { timeout: 10_000 });
}

async function typeName(name: string) {
  fireEvent.press(screen.getAllByLabelText('Settings')[0]!);
  const field = await screen.findByLabelText('Your name');
  expect(screen.getByText('Shown on the online leaderboard. Leave empty to stay off it.')).toBeTruthy();
  fireEvent.changeText(field, name);
  await act(async () => { fireEvent(field, 'blur'); });
  await act(async () => { fireEvent.press(screen.getByLabelText('Close settings')); });
}

async function readBoardScreen() {
  await act(async () => { fireEvent.press(screen.getByLabelText('Open the leaderboard')); });
  const list = await waitFor(() => {
    const found = screen.UNSAFE_getAllByProps({ accessibilityRole: 'list' })[0]!;
    return found;
  }, { timeout: 5_000 });
  const labels = within(list)
    .UNSAFE_getAllByProps({ accessible: true })
    .map((node) => node.props.accessibilityLabel as string | undefined)
    .filter((label): label is string => Boolean(label && /^\d+\. /.test(label)));
  return {
    rows: [...new Set(labels)],
    invitation: screen.queryByText('Pick a name to appear on the leaderboard.') !== null,
  };
}

beforeEach(async () => {
  rows.clear();
  log.length = 0;
  await AsyncStorage.clear();
  global.fetch = pocketBase as unknown as typeof fetch;
});
afterEach(cleanup);

it('real app: a player who empties the name field stays on the public leaderboard', async () => {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(ordinarySave(3)));
  await openApp();
  await pause(3_000);
  say(`\n[1] no name yet            requests sent: ${writes().length}`);
  expect(writes()).toEqual([]);

  await typeName('Ann');
  await waitFor(() => expect(rows.size).toBe(1), { timeout: 8_000 });
  say(`[2] name set to "Ann"      ${writes().join(' | ')}`);

  // Control: the same field, with another name, does reach the server.
  await typeName('Anna');
  await waitFor(() => expect([...rows.values()][0]!.name).toBe('Anna'), { timeout: 8_000 });
  say(`[3] control, now "Anna"    ${writes().slice(-1)}`);

  const before = JSON.stringify([...rows.values()]);
  const sent = writes().length;
  await typeName('');
  await pause(QUIET_MS);
  const save = await stored();
  say(`[4] name emptied, 10 s     saved name: ${JSON.stringify(save.settings.playerName)}  new requests: ${writes().length - sent}`);
  say(`    server record          ${JSON.stringify([...rows.values()][0])}`);
  expect(save.settings.playerName).toBe('');

  const mine = await readBoardScreen();
  say(`[5] own leaderboard        rows: ${JSON.stringify(mine.rows)}  "Pick a name to appear" shown: ${mine.invitation}`);

  // What the current code does. A fix makes these fail.
  expect(JSON.stringify([...rows.values()])).toBe(before);
  expect(writes().length).toBe(sent);
  expect(mine).toEqual({ rows: ['1. Anna (you), 6'], invitation: true });

  // The phone's storage and the server, as they are now, for the two tests below.
  const disk = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  writeFileSync(STATE_FILE, JSON.stringify({ disk, server: [...rows.values()] }));
});

/** Loads what the first test's app left behind: its real save and the real server rows. */
function leftBehind(): { disk: string; server: Row[] } {
  const state = JSON.parse(readFileSync(STATE_FILE, 'utf8')) as { disk: string; server: Row[] };
  state.server.forEach((row) => rows.set(row.id, row));
  return state;
}

it('after restart: the same phone still sends nothing', async () => {
  const { disk } = leftBehind();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, disk);
  await openApp();
  await pause(QUIET_MS);
  const save = await stored();
  const record = rows.get(scoreRecordId(save.playerId!));
  say(`[6] app restarted, 10 s    saved name: ${JSON.stringify(save.settings.playerName)}  new requests: ${writes().length}  record name: ${JSON.stringify(record?.name)}`);
  expect(save.settings.playerName).toBe('');
  expect(writes()).toEqual([]);
  expect(record?.name).toBe('Anna');
});

it('other phone: another player still sees the name', async () => {
  leftBehind();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(ordinarySave(1)));
  await openApp();
  const other = await readBoardScreen();
  say(`[7] another player's phone rows: ${JSON.stringify(other.rows)}`);
  expect(other.rows).toEqual(['1. Anna, 6']);
  say('==> BUG MC-19 TRIGGERED: the name is empty on the device, the old record is still public');
});

it('providers only: a later win and an imported nameless save do not remove the record either', async () => {
  let api!: ReturnType<typeof useProgress>;
  const Probe = () => { api = useProgress(); return null; };
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(ordinarySave(3)));
  render(<ProgressProvider><LeaderboardSync /><Probe /></ProgressProvider>);
  await waitFor(() => expect(api.isLoading).toBe(false));
  await act(async () => { await api.setPlayerName('Ann'); });
  await waitFor(() => expect(rows.size).toBe(1), { timeout: 8_000 });
  const sent = writes().length;
  const report = (label: string) =>
    say(`${label} new requests: ${writes().length - sent}  record name: ${JSON.stringify([...rows.values()][0]!.name)}`);
  say('');

  await act(async () => { await api.setPlayerName(''); });
  await act(async () => { await api.completeHell('hell-1'); });
  await pause(5_000);
  report('[a] cleared, then an Inferno level won ');

  await act(async () => { await api.setPlayerName('Ann'); });
  await pause(3_000);
  const again = writes().length;
  await act(async () => { await api.replaceProgress(ordinarySave(3)); });
  await pause(5_000);
  say(`[b] nameless save imported             new requests: ${writes().length - again}  record name: ${JSON.stringify([...rows.values()][0]!.name)}  same player id: ${rows.has(scoreRecordId(api.progress.playerId!))}`);

  for (const board of LEADERBOARD_BOARDS) {
    const entries = await fetchLeaderboard(board, getLocalDateKey());
    say(`[c] public board ${board.padEnd(8)} ${JSON.stringify(entries.map(({ name, value }) => ({ name, value })))}`);
    expect(entries.map((entry) => entry.name)).toEqual(['Ann']);
  }
  expect(api.progress.settings.playerName).toBe('');
  expect(writes().length).toBe(again);
});
