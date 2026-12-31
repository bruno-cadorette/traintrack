/**
 * CR-D-53, Level 0: the whole real app (App.tsx) on several devices, used only
 * through its own screens (settings, save code export/import, leaderboard).
 *
 * - A "device" is an AsyncStorage content. One app runs at a time: the app is
 *   closed, its storage put aside, and another device's storage put in place.
 *   Nothing is ever written by hand into a storage after the first save, which
 *   holds only finished campaign levels (no name, no player id).
 * - The server is a stub of the documented PocketBase collection
 *   (docs/leaderboard-api.md): GET / POST / PATCH with the update rule
 *   `@request.body.rev > rev`, and the sorted list. No network is used.
 *
 * A test that passes means that the behaviour named in its title was observed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, AlertButton } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

/** `old`: revision e2d8cde, whose server had an open update rule and no `rev`. */
const REVISION = process.env.CRD53_REVISION ?? 'new';
const isNew = REVISION === 'new';
const DAY = 24 * 3600_000;
const originalFetch = globalThis.fetch;

/* ---------------------------------------------------------------- server */

type Row = Record<string, unknown> & { id: string };
let rows = new Map<string, Row>();
let requests: string[] = [];

function answer(status: number, body: unknown) {
  return { ok: status < 300, status, json: async () => JSON.parse(JSON.stringify(body)) };
}

async function server(input: unknown, init: RequestInit = {}) {
  const url = new URL(String(input));
  if (url.origin !== 'http://127.0.0.1:18090') {
    throw new Error(`unexpected server ${url.origin}`);
  }
  const method = init.method ?? 'GET';
  const id = url.pathname.split('/records/')[1];
  const body = init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : {};
  if (method !== 'GET') {
    requests.push(`${method} ${id ?? body.id} name=${JSON.stringify(body.name)} stars=${body.stars}`);
  }
  if (method === 'GET' && id) {
    return rows.has(id) ? answer(200, rows.get(id)) : answer(404, {});
  }
  if (method === 'GET') {
    const field = url.searchParams.get('sort')!.slice(1);
    const items = [...rows.values()].sort((a, b) => Number(b[field]) - Number(a[field]));
    return answer(200, { items });
  }
  if (method === 'POST') {
    if (rows.has(String(body.id))) {
      return answer(400, {});
    }
    rows.set(String(body.id), { rev: 0, ...body, id: String(body.id) });
    return answer(200, {});
  }
  const stored = rows.get(id!);
  if (!stored || (isNew && !(Number(body.rev) > Number(stored.rev)))) {
    return answer(404, {});
  }
  rows.set(id!, { ...stored, ...body });
  return answer(200, {});
}

/* --------------------------------------------------------------- devices */

type Device = { label: string; storage: [string, string][] };
type Screen = ReturnType<typeof render>;

function device(label: string, levels: number): Device {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  progress.settings.language = 'en';
  for (let index = 1; index <= levels; index += 1) {
    const id = `campaign-${String(index).padStart(2, '0')}`;
    progress.completedCampaignIds.push(id);
    progress.campaignStars[id] = 3;
  }
  return { label, storage: [[PROGRESS_STORAGE_KEY, serializeProgress(progress)]] };
}

const documentOf = ({ storage }: Device) =>
  JSON.parse(storage.find(([key]) => key === PROGRESS_STORAGE_KEY)![1]) as ProgressDocument;
const recordId = (owner: Device) => documentOf(owner).playerId!.slice(0, 15);

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Opens the app on a device, uses it, leaves it open for a while, then closes it. */
async function use(on: Device, session: (screen: Screen) => Promise<void> = async () => {}) {
  await AsyncStorage.clear();
  for (const [key, value] of on.storage) {
    await AsyncStorage.setItem(key, value);
  }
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
  await session(screen);
  await pass(60_000);
  screen.unmount();
  await pass(1000);
  const keys = await AsyncStorage.getAllKeys();
  on.storage = await Promise.all(
    keys.map(async (key) => [key, (await AsyncStorage.getItem(key))!] as [string, string]),
  );
}

async function openSettings(screen: Screen) {
  fireEvent.press(screen.getByLabelText('Settings'));
  await pass(500);
}

async function closeSettings(screen: Screen) {
  fireEvent.press(screen.getByLabelText('Close settings'));
  await pass(500);
}

const setName = (name: string) => async (screen: Screen) => {
  await openSettings(screen);
  const field = screen.getByLabelText('Your name');
  fireEvent.changeText(field, name);
  fireEvent(field, 'blur');
  await pass(100);
  await closeSettings(screen);
};

async function exportCode(from: Device): Promise<string> {
  let code = '';
  await use(from, async (screen) => {
    await openSettings(screen);
    fireEvent.press(screen.getByText('Export'));
    await pass(100);
    code = screen.getByLabelText('Save code').props.value as string;
    await closeSettings(screen);
  });
  return code;
}

const importCode = (code: string) => async (screen: Screen) => {
  await openSettings(screen);
  fireEvent.press(screen.getByText('Import'));
  await pass(100);
  fireEvent.changeText(screen.getByLabelText('Save code'), code);
  fireEvent.press(screen.getByText('Import this code'));
  await pass(100);
  // The phone's own alert: the player presses "Replace".
  const [title, , buttons] = jest.mocked(Alert.alert).mock.calls.at(-1)!;
  expect(title).toBe('Replace your game?');
  act(() => (buttons as AlertButton[]).find(({ style }) => style === 'destructive')!.onPress!());
  await pass(500);
  expect(screen.getByText(/Game imported!/)).toBeTruthy();
  await closeSettings(screen);
};

/** The rows of the "Stars" board, as the leaderboard screen of this device draws them. */
async function boardOn(on: Device): Promise<string[]> {
  let lines: string[] = [];
  await use(on, async (screen) => {
    fireEvent.press(screen.getByLabelText('Open the leaderboard'));
    await pass(1500);
    lines = screen
      .queryAllByLabelText(/^\d+\. /)
      .map((row) => row.props.accessibilityLabel as string);
    if (lines.length === 0) {
      // Really an empty board, not one that is loading or in error.
      expect(screen.getByText('Nobody yet. Be the first!')).toBeTruthy();
    }
    act(() => navigationRef.goBack());
    await pass(1500);
  });
  return lines;
}

function log(step: string, seen: unknown) {
  process.stdout.write(`    ${step}: ${JSON.stringify(seen)}\n`);
}

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 0, 30) });
  rows = new Map();
  requests = [];
  globalThis.fetch = server as never;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  process.stdout.write(`\n[${REVISION}] ${expect.getState().currentTestName}\n`);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/* ------------------------------------------------------------ trigger (a) */

describe('(a) import of a save that has another player id', () => {
  it('leaves the former record listed under its old name, next to the transferred one', async () => {
    const phone = device('phone', 2);
    const website = device('website', 4);
    const other = device('other player', 0);
    await use(phone, setName('Phone name'));
    await use(website, setName('Web name'));
    const formerId = recordId(phone);
    expect(await boardOn(other)).toEqual(['1. Web name, 12', '2. Phone name, 6']);

    const code = await exportCode(website);
    await use(phone, importCode(code));
    expect(recordId(phone)).toBe(recordId(website));
    log('another player sees, after the import', await boardOn(other));

    // Three days in which both copies are opened every day.
    requests = [];
    for (let day = 0; day < 3; day += 1) {
      await pass(DAY);
      await use(phone);
      await use(website);
    }
    const threeDaysLater = await boardOn(other);
    log('another player sees, three days later', threeDaysLater);
    log('writes to the former record in those days', requests.filter((r) => r.includes(formerId)));
    expect(threeDaysLater).toEqual(['1. Web name, 12', '2. Phone name, 6']);

    // The player leaves the boards on every copy they have.
    await use(phone, setName(''));
    await use(website, setName(''));
    const afterLeaving = await boardOn(other);
    log('another player sees, once both copies have cleared the name', afterLeaving);
    expect(afterLeaving).toContain(isNew ? '1. Phone name, 6' : '2. Phone name, 6');

    // No copy knows the former id any more, so none can ever empty that record.
    const known = [phone, website].some(({ storage }) => JSON.stringify(storage).includes(formerId));
    log('a copy still knows the former player id', known);
    expect(known).toBe(false);
  });

  it('keeps the old name listed although the imported game has no name', async () => {
    const phone = device('phone', 2);
    const website = device('website', 4);
    await use(phone, setName('Phone name'));
    await use(website);
    await use(phone, importCode(await exportCode(website)));
    log('name on the phone after the import', documentOf(phone).settings.playerName);
    log('removal still to be sent', documentOf(phone).leaderboardRemoval ?? '(no such field)');
    const seen = await boardOn(phone);
    log('the phone itself shows', seen);
    expect(documentOf(phone).settings.playerName).toBe('');
    expect(seen).toEqual(['1. Phone name, 6']);
  });

  it('control: the same import with the SAME player id takes the name off the boards', async () => {
    const phone = device('phone', 2);
    const other = device('other player', 0);
    await use(phone);
    const code = await exportCode(phone);
    await use(phone, setName('Phone name'));
    expect(await boardOn(other)).toEqual(['1. Phone name, 6']);
    await use(phone, importCode(code));
    const seen = await boardOn(other);
    log('another player sees', seen);
    expect(seen).toEqual(isNew ? [] : ['1. Phone name, 6']);
  });
});

/* ------------------------------------------------------------ trigger (b) */

describe('(b) older copy of a transferred save', () => {
  async function transferred() {
    const phone = device('phone', 2);
    const website = device('website', 0);
    const other = device('other player', 0);
    await use(phone, setName('Old name'));
    await use(website, importCode(await exportCode(phone)));
    expect(recordId(website)).toBe(recordId(phone));
    return { phone, website, other };
  }

  it('brings the older name back when it is opened, until the new copy is opened again', async () => {
    const { phone, website, other } = await transferred();
    await use(website, setName('New name'));
    expect(await boardOn(other)).toEqual(['1. New name, 6']);

    requests = [];
    await use(phone);
    log('writes when the older copy is only opened', requests);
    const seen = await boardOn(other);
    log('another player sees', seen);
    expect(seen).toEqual(['1. Old name, 6']);

    await pass(30 * DAY);
    log('another player sees, a month later', await boardOn(other));

    await use(website);
    log('another player sees, once the new copy is opened again', await boardOn(other));
  });

  it('lists again, for good, a player who had left the boards', async () => {
    const { phone, website, other } = await transferred();
    await use(website, setName(''));
    const left = await boardOn(other);
    log('another player sees, after the player cleared their name', left);
    if (isNew) {
      expect(left).toEqual([]);
    }

    requests = [];
    await use(phone);
    log('writes when the older copy is only opened', requests);
    log('another player sees', await boardOn(other));

    // The player goes on with the new copy only.
    requests = [];
    for (let day = 0; day < 3; day += 1) {
      await pass(DAY);
      await use(website);
    }
    const seen = await boardOn(other);
    log('writes by the new copy, opened daily for three days', requests);
    log('another player sees, three days later', seen);
    log('the new copy itself shows', await boardOn(website));
    expect(requests).toEqual([]);
    expect(seen).toEqual(['1. Old name, 6']);
  });
});
