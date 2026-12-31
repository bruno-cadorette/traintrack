/**
 * MC-27, whole app: a leaderboard removal answered after Android recreated the
 * activity makes the OLD provider write its old document over newer progress.
 *
 * The real <App /> is driven through its own buttons and text field. The only
 * outside help is timing: how long the leaderboard server takes to answer
 * (always below the client's own 10 s limit), and the unmount + mount that
 * React Native performs when Android recreates the activity in a living process
 * (ReactDelegate.onHostDestroy -> reactSurface.stop(), then a new surface).
 * No state of the app is injected and no source is changed. fetch is a stub of
 * the PocketBase server of docs/leaderboard-api.md, revision rule included;
 * nothing leaves the process.
 *
 * Run with test_bugMC-27_run.sh. EXPECT=lost (ed7b97c) or EXPECT=kept
 * (previous version, or a candidate fix).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { getHintAction, getMostObviousHint } from '../src/content/hints';
import { getPuzzleById } from '../src/content/puzzles';
import { createGameState } from '../src/game/reducer';
import { analyzeGrid } from '../src/game/rules';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

const EXPECT = process.env.EXPECT ?? 'lost';
const LEVEL = 'campaign-01';
const T0 = new Date(2026, 10, 6, 12).getTime();
const originalFetch = globalThis.fetch;
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);
const realSet = setItem.getMockImplementation()!;

let log: string[] = [];
const say = (text: string) =>
  log.push(`  ${((Date.now() - T0) / 1000).toFixed(1).padStart(6)}s  ${text}`);
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* ---- the leaderboard server ---- */
type Stored = Record<string, unknown> & { rev?: number };
const records = new Map<string, Stored>();
/** How long the answer to a request travels back, by method; one entry per request, then 200 ms. */
let slowAnswers: { method: string; ms: number }[] = [];

async function server(url: string, init: RequestInit = {}) {
  if (!String(url).startsWith('http://127.0.0.1:18090/')) {
    throw new Error(`refused: ${url}`);
  }
  const method = init.method ?? 'GET';
  const slow = slowAnswers.findIndex((item) => item.method === method);
  const back = slow < 0 ? 200 : slowAnswers.splice(slow, 1)[0]!.ms;
  await wait(100);
  const id = String(url).split('/records/')[1] ?? '';
  const body = init.body ? (JSON.parse(String(init.body)) as Stored) : {};
  let status = 200;
  if (method === 'POST') {
    records.set(String(body.id), { rev: 0, ...body });
  } else {
    const record = records.get(id);
    if (!record) {
      status = 404;
    } else if (method === 'PATCH') {
      // Update rule: @request.body.rev > rev; PocketBase answers 404 when it refuses.
      if ((body.rev ?? 0) > (record.rev ?? 0)) {
        records.set(id, { ...record, ...body });
      } else {
        status = 404;
      }
    }
  }
  say(`server: ${method} handled -> ${status}, answer under way for ${back} ms`);
  const answer = { ...(records.get(id) ?? {}) };
  await wait(back);
  say(`server: ${method} answer reaches the phone`);
  return { ok: status < 300, status, json: async () => answer };
}

/* ---- the phone ---- */
async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}
async function disk(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}
const describeDoc = (d: ProgressDocument) =>
  `won=${JSON.stringify(d.completedCampaignIds)} stars=${JSON.stringify(d.campaignStars)} ` +
  `draft=${d.campaignDrafts[LEVEL] ? 'yes' : 'no'} removalPending=${String(
    (d as { leaderboardRemoval?: boolean }).leaderboardRemoval,
  )}`;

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
  await pass(500);
  const last = (name: string | RegExp) => screen.getAllByLabelText(name).slice(-1)[0]!;
  const tap = async (name: string | RegExp) => {
    say(`tap ${String(name)}`);
    act(() => {
      fireEvent.press(last(name));
    });
    await pass(700);
  };
  return {
    tap,
    /** What the home menu says about the campaign: "1 / 50 stations visitées". */
    campaign: () => String(last(t('fr', 'playCampaign')).props.accessibilityHint),
    warning: () => screen.queryAllByText(/sauvegardée/).length > 0,
    setName: async (name: string) => {
      await tap(t('fr', 'settings'));
      const field = last(t('fr', 'playerName'));
      say(`type the name "${name}", close the settings`);
      act(() => {
        fireEvent.changeText(field, name);
      });
      act(() => {
        fireEvent(last(t('fr', 'playerName')), 'blur');
      });
      await pass(50);
      await tap(t('fr', 'closeSettings'));
    },
    openLevel: async () => {
      await tap(t('fr', 'playCampaign'));
      await tap(/^Niveau 1,/);
    },
    unmount: () => screen.unmount(),
  };
}

function hintsToWin(): number {
  const puzzle = getPuzzleById(LEVEL)!;
  let grid = createGameState(puzzle).grid;
  for (let count = 0; count < 200; count += 1) {
    if (analyzeGrid(puzzle, grid).isSolved) {
      return count;
    }
    const action = getHintAction(puzzle, grid, getMostObviousHint(puzzle, grid, 'fr'))!;
    grid = grid.map((cell, index) => (index === action.index ? action.cell : cell));
  }
  throw new Error('never solved');
}

beforeEach(async () => {
  jest.useFakeTimers({ now: T0 });
  log = [];
  records.clear();
  slowAnswers = [];
  globalThis.fetch = jest.fn(server) as never;
  await AsyncStorage.clear();
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress));
  setItem.mockImplementation(async (key: string, value: string) => {
    await realSet(key, value);
    if (key === PROGRESS_STORAGE_KEY) {
      say(`  disk <- ${describeDoc(JSON.parse(value) as ProgressDocument)}`);
    }
  });
});

afterEach(() => {
  process.stdout.write(`\n[${expect.getState().currentTestName}]\n${log.join('\n')}\n`);
  globalThis.fetch = originalFetch;
  setItem.mockImplementation(realSet);
  jest.useRealTimers();
});

/** Ana is on the boards, has one move left on level 1, and clears her name. */
async function story({ recreate }: { recreate: boolean }) {
  let phone = await launch();
  await phone.setName('Ana');
  await phone.openLevel();
  const hints = hintsToWin();
  say(`(level 1 is played up to its last move: ${hints - 1} moves)`);
  const quiet = log.length;
  for (let move = 1; move < hints; move += 1) {
    await phone.tap(t('fr', 'hint'));
  }
  log.length = quiet;
  await phone.tap(t('fr', 'previousScreen'));
  await phone.tap(t('fr', 'backToMenu'));
  await pass(5000);
  expect([...records.values()].map(({ name }) => name)).toEqual(['Ana']);

  // The answer to the update that empties the record is slow to come back.
  slowAnswers = [{ method: 'PATCH', ms: 9500 }];
  await phone.setName('');
  await pass(2200);
  if (recreate) {
    say('--- Android recreates the activity (same JavaScript runtime) ---');
    phone.unmount();
    phone = await launch();
  }
  await phone.openLevel();
  await phone.tap(t('fr', 'hint'));
  const stored = await disk();
  say(`the winning move is stored: ${describeDoc(stored)}`);
  expect(stored.completedCampaignIds).toEqual([LEVEL]);
  // The player looks at the result. Nothing else is changed.
  await pass(12_000);
  const atClose = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  const warned = phone.warning();
  say(`app closed by the player; an error was shown: ${warned}`);
  phone.unmount();
  await pass(0);

  // The next start reads exactly what the storage held when the app was closed.
  await realSet(PROGRESS_STORAGE_KEY, atClose!);
  getItem.mockClear();
  phone = await launch();
  expect(getItem).toHaveBeenCalledWith(PROGRESS_STORAGE_KEY);
  const home = phone.campaign();
  say(`NEXT START: the campaign button says "${home}"; ${describeDoc(await disk())}`);
  await pass(60_000);
  say(`one minute later: "${phone.campaign()}"`);
  const later = phone.campaign();
  phone.unmount();
  return { home, later, warned };
}

it('removal answered after the activity was recreated', async () => {
  const { home, later, warned } = await story({ recreate: true });
  const won = EXPECT === 'lost' ? /^0 / : /^1 /;
  expect(home).toMatch(won);
  expect(later).toMatch(won);
  expect(warned).toBe(false);
}, 60_000);

it('control: same taps and same slow answer, activity not recreated', async () => {
  const { home } = await story({ recreate: false });
  expect(home).toMatch(/^1 /);
}, 60_000);
