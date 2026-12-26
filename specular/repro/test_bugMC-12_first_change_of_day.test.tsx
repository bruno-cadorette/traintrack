/**
 * MC-12: tickets earned by the first change of a new day never count in
 * "tickets earned today", neither in the app nor on the score server.
 *
 * Level 0 (black box). The whole real <App /> runs: real navigation, screens,
 * board gestures, ProgressProvider, storage queue, LeaderboardSync and
 * LeaderboardScreen. Only the edges are simulated: the clock (jest fake timers,
 * so midnight really passes), AsyncStorage (the package's own mock) and the
 * PocketBase server (an in-memory stub behind global.fetch that follows
 * docs/leaderboard-api.md). No source file is changed and no state is injected
 * after launch; the save loaded on the evening before has no ticket day, so the
 * app records that day itself.
 *
 * Run: repro/test_bugMC-12_run.sh
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, AlertButton, AppState, Dimensions } from 'react-native';

import App from '../App';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { CAMPAIGN_LEVELS } from '../src/content/campaignLevels';
import { getDailyPuzzle } from '../src/content/daily';
import { generatePuzzleWithRoute } from '../src/content/generator';
import { getPuzzleById } from '../src/content/puzzles';
import { getBoardMetrics } from '../src/game/components/PuzzleBoard';
import type { PuzzleDefinition } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';
import type { ProgressDocument } from '../src/storage/progressStorage';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

const EVENING = '2026-12-15';
const MORNING = '2026-12-16'; // a day with a 4×4 daily

// ---------------------------------------------------------------- the server
type ScoreRecord = {
  id: string;
  name: string;
  day: string;
  stars: number;
  levels: number;
  tickets: number;
  dayTickets: number;
};
let records: Map<string, ScoreRecord>;
let writes: ScoreRecord[];

function answer(status: number, body: unknown) {
  return { ok: status < 300, status, json: async () => body } as unknown as Response;
}

async function pocketBase(input: unknown, init: RequestInit = {}): Promise<Response> {
  const url = new URL(String(input));
  if (url.origin !== 'http://127.0.0.1:18090') {
    throw new Error(`unexpected host ${url.origin}`);
  }
  const id = /\/records\/([a-z0-9]{15})$/.exec(url.pathname)?.[1];
  if (init.method === 'PATCH' && id) {
    const existing = records.get(id);
    if (!existing) {
      return answer(404, {});
    }
    const next = { ...existing, ...JSON.parse(String(init.body)) } as ScoreRecord;
    records.set(id, next);
    writes.push(next);
    return answer(200, next);
  }
  if (init.method === 'POST') {
    const next = JSON.parse(String(init.body)) as ScoreRecord;
    records.set(next.id, next);
    writes.push(next);
    return answer(200, next);
  }
  const field = url.searchParams.get('sort')!.slice(1) as keyof ScoreRecord;
  const day = /day='([^']+)'/.exec(url.searchParams.get('filter') ?? '')?.[1];
  const items = [...records.values()]
    .filter((record) => !day || record.day === day)
    .sort((a, b) => Number(b[field]) - Number(a[field]));
  return answer(200, { items });
}

const mine = () => [...records.values()].find(({ name }) => name === 'Ann');

// ------------------------------------------------------------ driving the app
const pass = (ms: number) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

/** What an earlier version of the player's save holds: a few levels won. */
function earlierSave(levels: number): ProgressDocument {
  const save = createEmptyProgress();
  save.tutorialSeen = true;
  save.settings.playerName = 'Ann';
  save.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, levels);
  save.completedCampaignIds.forEach((id) => {
    save.campaignStars[id] = 3;
  });
  return save;
}

async function launchAt(localTime: string, save?: ProgressDocument) {
  jest.setSystemTime(new Date(localTime));
  if (save) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
  }
  render(<App />);
  await pass(5000);
}

async function stored(): Promise<ProgressDocument> {
  return parseProgress(JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!)).document;
}

/** The phone sleeps and is picked up later: timers do not run, then "active". */
async function sleepUntil(localTime: string) {
  const listeners = jest
    .mocked(AppState.addEventListener)
    .mock.calls.filter(([type]) => type === 'change')
    .map(([, listener]) => listener);
  act(() => listeners.forEach((listener) => listener('background')));
  jest.setSystemTime(new Date(localTime));
  act(() => listeners.forEach((listener) => listener('active')));
  await pass(1500);
  return listeners.length;
}

async function press(name: string | RegExp, role: 'button' | 'tab' = 'button') {
  const found = screen.getAllByRole(role, { name });
  fireEvent.press(found[found.length - 1]!);
  await pass(700);
}

async function back() {
  await press('Retour au menu');
}

async function buy(tab: string, label: string) {
  await press('Boutique');
  await press(tab, 'tab');
  const alert = jest.mocked(Alert.alert);
  alert.mockClear();
  await press(label);
  const buttons = alert.mock.calls[0]![2] as AlertButton[];
  act(() => buttons.find(({ text }) => text === 'Acheter')!.onPress!());
  await pass(5000);
  await back();
}

/** One uninterrupted finger stroke over the given cells of the open board. */
async function stroke(puzzle: PuzzleDefinition, cells: { row: number; column: number }[]) {
  const { width, height } = Dimensions.get('window');
  const { cellSize } = getBoardMetrics(width, height, puzzle.rows, puzzle.columns);
  const at = ({ row, column }: { row: number; column: number }) => ({
    pageX: (column + 0.5) * cellSize,
    pageY: (row + 0.5) * cellSize,
  });
  const first = cells[0]!;
  const start = new RegExp(`^Ligne ${first.row + 1}, colonne ${first.column + 1}\\b`);
  const cell = () => {
    const found = screen.getAllByLabelText(start);
    return found[found.length - 1]!;
  };
  fireEvent(cell(), 'pressIn', {
    nativeEvent: { ...at(first), locationX: cellSize / 2, locationY: cellSize / 2 },
  });
  for (const next of cells.slice(1)) {
    fireEvent(cell(), 'touchMove', { nativeEvent: at(next) });
    await pass(60);
  }
  fireEvent(cell(), 'touchEnd', { nativeEvent: at(cells[cells.length - 1]!) });
  await pass(300);
}

/** What the "Today" board shows: the player's own line and the ranking. */
async function readTodayBoard() {
  await press('Ouvrir le classement');
  await press('Aujourd’hui', 'tab');
  await pass(500);
  const own = screen.getByText(/^Toi : \d+$/).props.children as string;
  const rows = screen
    .getAllByLabelText(/^\d+\. .+, \d+$/)
    .map((row) => row.props.accessibilityLabel as string);
  await back();
  return { own: Number(/\d+/.exec(String(own))![0]), rows };
}

type Report = {
  earnedToday: number;
  appToday: number;
  serverToday: number | undefined;
  serverDay: string | undefined;
  serverTotal: number | undefined;
  ticketDay: ProgressDocument['ticketDay'];
  rows: string[];
};

async function report(label: string, totalAtMidnight: number): Promise<Report> {
  await pass(5000); // past the 2 s send delay and any write
  const { own, rows } = await readTodayBoard();
  const save = await stored();
  const result = {
    earnedToday: getEarnedTickets(save) - totalAtMidnight,
    appToday: own,
    serverToday: mine()?.dayTickets,
    serverDay: mine()?.day,
    serverTotal: mine()?.tickets,
    ticketDay: save.ticketDay,
    rows,
  };
  process.stdout.write(
    `[MC-12] ${label}\n` +
      `        total at midnight ${totalAtMidnight}, total now ${getEarnedTickets(save)} => really earned today: ${result.earnedToday}\n` +
      `        app "Today" board: ${result.appToday}   server record: day=${result.serverDay} tickets=${result.serverTotal} dayTickets=${result.serverToday}\n` +
      `        stored ticketDay: ${JSON.stringify(save.ticketDay)}\n` +
      `        board rows: ${JSON.stringify(rows)}\n`,
  );
  return result;
}

function rival(dayTickets: number) {
  records.set('rival0000000000', {
    id: 'rival0000000000',
    name: 'Lou',
    day: MORNING,
    stars: 1,
    levels: 1,
    tickets: dayTickets,
    dayTickets,
  });
}

function dailyRoute(date: string) {
  const puzzle = getDailyPuzzle(date);
  const { route } = generatePuzzleWithRoute({
    id: puzzle.id,
    rows: puzzle.rows,
    columns: puzzle.columns,
    seed: date,
  });
  return { puzzle, route };
}

beforeEach(async () => {
  jest.useFakeTimers();
  records = new Map();
  writes = [];
  global.fetch = jest.fn(pocketBase) as unknown as typeof fetch;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AppState, 'addEventListener');
  await AsyncStorage.clear();
});

afterEach(async () => {
  // The testing library has already unmounted the app.
  await pass(5000);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

// ------------------------------------------------------------------- the bug
describe('BUG: the first change of the new day earns tickets', () => {
  it('counterexample: app open over midnight, then a first purchase (+20 "New look")', async () => {
    await launchAt(`${EVENING}T23:58:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    // States 1-5: hydrated, and the evening's own ticket day is recorded.
    expect((await stored()).ticketDay).toEqual({ date: EVENING, startTickets: atMidnight });

    await pass(5 * 60 * 1000); // State 6, Midnight: 00:03 on the next day
    await buy('Rails', 'Cuivre, 120 billets'); // State 7, BuyCosmetic
    rival(10);
    const seen = await report('purchase after midnight', atMidnight); // States 8-10

    expect(seen.earnedToday).toBe(20);
    expect(seen.ticketDay).toEqual({ date: MORNING, startTickets: atMidnight + 20 });
    expect(seen.serverTotal).toBe(atMidnight + 20);
    expect(seen.serverDay).toBe(MORNING);
    expect(seen.appToday).toBe(0); // should be 20
    expect(seen.serverToday).toBe(0); // should be 20
    // A player who earned 10 today is ranked above the one who earned 20.
    expect(seen.rows).toEqual(['1. Lou, 10', '2. Ann (toi), 0']);
  });

  it('app resumed in the morning, daily drawn in one stroke; still wrong after more play and a restart', async () => {
    await launchAt(`${EVENING}T21:00:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    expect(await sleepUntil(`${MORNING}T08:00:00`)).toBeGreaterThan(0);

    const { puzzle, route } = dailyRoute(MORNING);
    await press('Puzzle du jour');
    await stroke(puzzle, route);
    await pass(30_000); // the train runs, then the daily summary opens
    const save = await stored();
    expect(save.completedDaily).toEqual({ [MORNING]: puzzle.id });
    await back();

    const seen = await report(`daily (${puzzle.rows}×${puzzle.columns}) in one stroke`, atMidnight);
    // 25 for the daily, 20 "Right on time", 60 "Express".
    expect(seen.earnedToday).toBe(105);
    expect(seen.appToday).toBe(0);
    expect(seen.serverToday).toBe(0);

    // Nothing heals it: later tickets count, the first ones stay lost.
    await buy('Rails', 'Cuivre, 120 billets');
    const later = await report('same day, later purchase', atMidnight);
    expect(later.earnedToday).toBe(125);
    expect(later.appToday).toBe(20);
    expect(later.serverToday).toBe(20);

    screen.unmount();
    await launchAt(`${MORNING}T18:00:00`);
    const restarted = await report('same day, app restarted', atMidnight);
    expect(restarted.earnedToday).toBe(125);
    expect(restarted.appToday).toBe(20);
    expect(restarted.serverToday).toBe(20);
  });

  it('campaign level left one stroke from the end in the evening, finished after midnight', async () => {
    const level = CAMPAIGN_LEVELS[6]!;
    const puzzle = getPuzzleById(level.id)!;
    const { route } = generatePuzzleWithRoute({
      id: level.id,
      rows: level.rows,
      columns: level.columns,
      seed: level.seed,
      ...(level.terrain ? { terrain: level.terrain } : {}),
    });
    await launchAt(`${EVENING}T23:58:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    await press('Jouer la campagne');
    await openLevel(level.id);
    const cut = route.length - 3;
    await stroke(puzzle, route.slice(0, cut + 1));
    expect((await stored()).campaignDrafts[level.id]).toBeDefined();
    expect((await stored()).completedCampaignIds).not.toContain(level.id);

    await pass(5 * 60 * 1000);
    await stroke(puzzle, route.slice(cut));
    await pass(30_000);
    const save = await stored();
    expect(save.completedCampaignIds).toContain(level.id);
    const earned = getEarnedTickets(save) - atMidnight;
    process.stdout.write(
      `[MC-12] campaign level finished at 00:03\n` +
        `        really earned today: ${earned}   server record: day=${mine()?.day} tickets=${mine()?.tickets} dayTickets=${mine()?.dayTickets}\n` +
        `        stored ticketDay: ${JSON.stringify(save.ticketDay)}\n`,
    );
    expect(earned).toBeGreaterThanOrEqual(10);
    expect(mine()).toMatchObject({ day: MORNING, tickets: atMidnight + earned, dayTickets: 0 });
  });
});

async function openLevel(id: string) {
  await press(new RegExp(`^Niveau ${CAMPAIGN_PUZZLE_IDS.indexOf(id) + 1}, grille`));
}

// -------------------------------------------------------------- the controls
describe('CONTROL: the same tickets count when the day started before them', () => {
  it('a change that earns nothing comes first (sound switched off), then the purchase', async () => {
    await launchAt(`${EVENING}T23:58:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    await pass(5 * 60 * 1000);
    await press('Configuration');
    fireEvent.press(screen.getByRole('switch', { name: 'Effets sonores' }));
    await pass(3000);
    expect((await stored()).settings.soundEnabled).toBe(false);
    expect((await stored()).ticketDay).toEqual({ date: MORNING, startTickets: atMidnight });
    await press('Fermer les paramètres');
    await buy('Rails', 'Cuivre, 120 billets');
    const seen = await report('control: neutral change first', atMidnight);
    expect(seen.earnedToday).toBe(20);
    expect(seen.appToday).toBe(20);
    expect(seen.serverToday).toBe(20);
  });

  it('the app is restarted after midnight, then the purchase', async () => {
    await launchAt(`${EVENING}T23:58:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    screen.unmount();
    await launchAt(`${MORNING}T00:03:00`);
    await buy('Rails', 'Cuivre, 120 billets');
    const seen = await report('control: restarted after midnight', atMidnight);
    expect(seen.earnedToday).toBe(20);
    expect(seen.appToday).toBe(20);
    expect(seen.serverToday).toBe(20);
  });

  it('the same daily drawn in two strokes', async () => {
    await launchAt(`${EVENING}T21:00:00`, earlierSave(6));
    const atMidnight = getEarnedTickets(await stored());
    await sleepUntil(`${MORNING}T08:00:00`);
    const { puzzle, route } = dailyRoute(MORNING);
    await press('Puzzle du jour');
    const cut = route.length - 3;
    await stroke(puzzle, route.slice(0, cut + 1));
    await stroke(puzzle, route.slice(cut));
    await pass(30_000);
    await back();
    const seen = await report('control: daily in two strokes', atMidnight);
    expect(seen.earnedToday).toBe(105);
    expect(seen.appToday).toBe(105);
    expect(seen.serverToday).toBe(105);
  });
});
