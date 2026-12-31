/*
 * CR-D-51: a leaderboard name cleared in the previous version (e2d8cde) stays
 * public after the update to ed7b97c.
 *
 * Level 0: the real <App/> of each version, driven through its own buttons and
 * text fields. Nothing is injected: the save and the server record that the new
 * version starts from are the ones the old version wrote.
 *
 *   CRD51_PHASE=old  runs in a checkout of e2d8cde, writes $CRD51_STATE
 *   CRD51_PHASE=new  runs in a checkout of ed7b97c, reads $CRD51_STATE
 *
 * The server is an in-memory PocketBase stub following docs/leaderboard-api.md of
 * the version under test. Any other host is refused. Run with the _run.sh script,
 * which also removes the network.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { readFileSync, writeFileSync } from 'fs';
import { Alert, AlertButton, AppState } from 'react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { PROGRESS_STORAGE_KEY } from '../src/storage/progressStorage';

// The old version's file names the production server: never use it.
jest.mock('../src/leaderboard/config', () => ({ LEADERBOARD_URL: 'http://127.0.0.1:18090' }));

const PHASE = process.env.CRD51_PHASE;
const STATE = process.env.CRD51_STATE!;
const FIXED = process.env.CRD51_EXPECT === 'fixed';
const RECORDS = 'http://127.0.0.1:18090/api/collections/scores/records';
const MINUTE = 60_000;
// Real time, for a busy machine; the app's own time is simulated.
jest.setTimeout(60_000);

type Row = Record<string, string | number>;
type State = {
  saveNeverNamed: string;
  saveNamed: string;
  saveCleared: string;
  codeCleared: string;
  recordId: string;
  server: Row[];
};

const lines: string[] = [];
const say = (text: string) => lines.push(text);

let rows = new Map<string, Row>();
let requests: string[] = [];
let foreign: string[] = [];

function answer(status: number, body: unknown = {}) {
  return { ok: status < 300, status, json: async () => body } as unknown as Response;
}

const server = async (input: unknown, init: RequestInit = {}): Promise<Response> => {
  const url = new URL(String(input));
  if (!url.href.startsWith(RECORDS)) {
    foreign.push(url.href);
    throw new TypeError('blocked host');
  }
  const method = init.method ?? 'GET';
  const id = url.pathname.split('/records')[1]!.replace(/^\//, '');
  const body = init.body ? (JSON.parse(init.body as string) as Row) : {};
  const reply = (status: number, value?: unknown) => {
    if (id || method !== 'GET') {
      requests.push(`${method} ${id ? '/{id}' : ''}${'name' in body ? ` name="${body.name}"` : ''} -> ${status}`);
    }
    return answer(status, value);
  };
  const validName = (name: unknown) => typeof name === 'string' && name.length >= 1 && name.length <= 16;
  if (method === 'GET' && !id) {
    const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
    const field = (url.searchParams.get('sort') ?? '-stars').slice(1);
    const items = [...rows.values()]
      .filter((row) => !day || row.day === day)
      .sort((a, b) => Number(b[field]) - Number(a[field]));
    return reply(200, { items, totalItems: items.length });
  }
  const stored = rows.get(id);
  if (method === 'GET') {
    return stored ? reply(200, stored) : reply(404);
  }
  if (method === 'PATCH') {
    // New documentation, Update rule: @request.body.rev > rev.
    if (!stored || (PHASE === 'new' && !(Number(body.rev) > Number(stored.rev)))) {
      return reply(404);
    }
    if ('name' in body && !validName(body.name)) {
      return reply(400);
    }
    rows.set(id, { ...stored, ...body });
    return reply(200, rows.get(id));
  }
  if (method === 'POST' && !id) {
    if (!/^[a-z0-9]{15}$/.test(String(body.id)) || rows.has(String(body.id)) || !validName(body.name)) {
      return reply(400);
    }
    rows.set(String(body.id), { ...body, ...(PHASE === 'new' ? { rev: 0 } : {}) });
    return reply(200, body);
  }
  return reply(403);
};

const taken = () => {
  const list = requests;
  requests = [];
  return list;
};

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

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

const press = async (screen: Screen, name: string) => {
  fireEvent.press(screen.getByRole('button', { name }));
  await pass(1000);
};

/** Settings button, name field, close button: what a player does. */
async function chooseName(screen: Screen, name: string) {
  await press(screen, t('fr', 'settings'));
  const field = screen.getByLabelText(t('fr', 'playerName'));
  fireEvent.changeText(field, name);
  fireEvent(field, 'blur');
  await pass(0);
  await press(screen, t('fr', 'closeSettings'));
}

async function board(screen: Screen) {
  await press(screen, t('fr', 'leaderboardOpen'));
  const list = screen
    .queryAllByLabelText(/^\d+\+?\. .+, \d+$/)
    .map((row) => String(row.props.accessibilityLabel));
  await press(screen, t('fr', 'backToMenu'));
  return JSON.stringify([...new Set(list)]);
}

const text = async () => (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
const saved = async () => JSON.parse(await text());
const brief = async () => {
  const { settings, playerId, leaderboardRemoval } = await saved();
  return `name="${settings.playerName}" playerId=${playerId ? 'set' : 'none'} leaderboardRemoval=${leaderboardRemoval}`;
};

/** An ordinary player: tutorial seen, `wins` campaign levels won, all through the provider. */
async function play(wins: number) {
  let api!: ReturnType<typeof useProgress>;
  const Probe = () => {
    api = useProgress();
    return null;
  };
  const probe = render(
    <ProgressProvider>
      <Probe />
    </ProgressProvider>,
  );
  await pass(0);
  await act(async () => {
    await api.markTutorialSeen();
    for (let level = 1; level <= wins; level += 1) {
      await api.completeCampaign(`campaign-${String(level).padStart(3, '0')}`, 3);
    }
  });
  probe.unmount();
}

/** What another player, on another phone with this version, reads on the board. */
async function otherPlayerSees() {
  const mine = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  await AsyncStorage.clear();
  await play(0);
  const screen = await start();
  const list = await board(screen);
  screen.unmount();
  await AsyncStorage.clear();
  if (mine !== null) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, mine);
  }
  return list;
}

const foreground = () =>
  act(async () => {
    for (const [event, handler] of jest.mocked(AppState.addEventListener).mock.calls) {
      if (event === 'change') {
        (handler as (status: string) => void)('active');
      }
    }
  });

const originalFetch = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 11, 27, 12) });
  globalThis.fetch = server as never;
  requests = [];
  foreign = [];
  rows = new Map();
  await AsyncStorage.clear();
});
afterEach(() => {
  expect(foreign).toEqual([]);
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});
afterAll(() => {
  process.stdout.write(`${lines.join('\n')}\n`);
});

if (PHASE === 'old') {
  it('previous version: a player takes a name, then clears it', async () => {
    await play(2);
    const screen = await start();
    await pass(10_000);
    const saveNeverNamed = await text();
    say(`[old 0] no name yet           ${await brief()}  requests: ${taken().length}`);
    await chooseName(screen, 'Ann');
    await pass(10_000);
    say(`[old 1] name set to "Ann"     ${await brief()}  requests: ${taken().join(' | ')}`);
    const saveNamed = await text();

    await chooseName(screen, '');
    await pass(MINUTE);
    const [record] = [...rows.values()];
    say(`[old 2] name cleared, 1 min   ${await brief()}  requests: ${taken().length}`);
    say(`        record on the server  ${JSON.stringify(record)}`);
    say(`        own board             ${await board(screen)}`);

    await press(screen, t('fr', 'settings'));
    await press(screen, t('fr', 'saveExport'));
    const codeCleared = String(screen.getByLabelText(t('fr', 'saveCodeLabel')).props.value);
    say(`[old 3] save code exported    ${codeCleared.slice(0, 24)}...`);
    const state: State = {
      saveNeverNamed,
      saveNamed,
      saveCleared: await text(),
      codeCleared,
      recordId: String(record!.id),
      server: [...rows.values()],
    };
    screen.unmount();
    expect(record).toMatchObject({ name: 'Ann' });
    expect('leaderboardRemoval' in JSON.parse(state.saveCleared)).toBe(false);
    writeFileSync(STATE, JSON.stringify(state));
  });
} else {
  const state = JSON.parse(readFileSync(STATE, 'utf8')) as State;
  const record = () => rows.get(state.recordId)!;
  const short = () => `record: name="${record().name}" stars=${record().stars} rev=${record().rev}`;
  const expectRecord = (removed: boolean) => expect(record().name).toBe(removed ? '-' : 'Ann');

  beforeEach(() => {
    // The documented `rev` field, added to the collection: 0 on existing records.
    rows = new Map(state.server.map((row) => [String(row.id), { ...row, rev: 0 }]));
  });

  it('A. updating the app after clearing the name', async () => {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, state.saveCleared);
    let screen = await start();
    await pass(30 * MINUTE);
    await foreground();
    await pass(MINUTE);
    say(`[A1] updated app, 31 min      ${await brief()}  requests: ${JSON.stringify(taken())}`);
    say(`                              ${short()}`);
    say(`[A2] own board                ${await board(screen)}`);
    screen.unmount();

    jest.setSystemTime(new Date(2026, 11, 28, 12));
    screen = await start();
    await pass(30 * MINUTE);
    say(`[A3] started again next day   ${await brief()}  requests: ${JSON.stringify(taken())}`);
    say(`                              ${short()}`);
    screen.unmount();
    const others = await otherPlayerSees();
    say(`[A4] another player's board   ${others}`);
    say(
      record().name === 'Ann'
        ? '==> CR-D-51 TRIGGERED: the name is empty on the phone, the old record is still public'
        : '==> CR-D-51 not triggered: the record was emptied',
    );
    expectRecord(FIXED);
    expect(others.includes('Ann')).toBe(!FIXED);
  });

  it('B. control: same record, name cleared in the new version', async () => {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, state.saveNamed);
    const screen = await start();
    await pass(10_000);
    taken();
    await chooseName(screen, '');
    await pass(10_000);
    say(`[B]  control, cleared in new  ${await brief()}  requests: ${JSON.stringify(taken())}`);
    screen.unmount();
    say(`                              ${short()}  another player's board: ${await otherPlayerSees()}`);
    expectRecord(true);
  });

  it('C. the way out: type a name again, then clear it', async () => {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, state.saveCleared);
    const screen = await start();
    await pass(10_000);
    taken();
    await chooseName(screen, 'x');
    await chooseName(screen, '');
    await pass(10_000);
    say(`[C]  typed "x", cleared again ${await brief()}  requests: ${JSON.stringify(taken())}`);
    say(`                              ${short()}`);
    screen.unmount();
    expectRecord(true);
  });

  it('D. the old version\'s save code, imported in the new version on another device', async () => {
    await play(0);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const screen = await start();
    await press(screen, t('fr', 'settings'));
    await press(screen, t('fr', 'saveImport'));
    fireEvent.changeText(screen.getByLabelText(t('fr', 'saveCodeLabel')), state.codeCleared);
    await press(screen, t('fr', 'saveImportRun'));
    const buttons = alert.mock.lastCall![2] as AlertButton[];
    await act(async () => {
      buttons.find((button) => button.text === t('fr', 'saveImportConfirm'))!.onPress!();
    });
    await pass(30 * MINUTE);
    const own = (await saved()).playerId.slice(0, 15) === state.recordId;
    say(`[D]  old save code imported   ${await brief()} same player: ${own}  requests: ${JSON.stringify(taken())}`);
    say(`                              ${short()}`);
    screen.unmount();
    alert.mockRestore();
    expect(own).toBe(true);
    expectRecord(FIXED);
  });

  it('E. a player of the old version who never had a name', async () => {
    rows = new Map();
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, state.saveNeverNamed);
    const screen = await start();
    await pass(30 * MINUTE);
    say(`[E]  never had a name         ${await brief()}  requests: ${JSON.stringify(taken())}  records: ${rows.size}`);
    screen.unmount();
    expect(rows.size).toBe(0);
  });
}
