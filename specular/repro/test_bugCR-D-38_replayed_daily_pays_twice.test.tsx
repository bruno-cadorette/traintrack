/**
 * CR-D-38: a daily puzzle that was solved on its day pays again when the same
 * day is replayed from the archive.
 *
 * Level 0: the real <App /> is driven only through its own buttons. Boards are
 * solved with the game's own hint button. No progress is injected: every total
 * comes from the app's own saves, kept across relaunches by the AsyncStorage
 * mock of the project's jest.setup.js. Only the date and `fetch` are faked.
 *
 * The BUG tests assert the rule stated at src/game/wallet.ts:30-32 ("replaying
 * a level never pays twice"), so they FAIL while the bug is present.
 *
 * Run with test_bugCR-D-38_run.sh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

import App from '../App';
import { PROGRESS_STORAGE_KEY } from '../src/storage/progressStorage';

// The library's own jest mock: without it the provider waits for a native size.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.setTimeout(120000);

const REAL_TIMERS = [
  'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
  'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
  'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
] as const;

const log = (line: string) => process.stdout.write(`  ${line}\n`);
const wait = (ms: number) => act(async () => new Promise((done) => setTimeout(done, ms)));
const sent: { day: string; tickets: number; dayTickets: number }[] = [];

type Screen = ReturnType<typeof render>;
let opened: Screen | null = null;
const button = (screen: Screen, name: RegExp) => screen.getByRole('button', { name });

async function saved() {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY)) ?? '{}');
}

/** Opens the app at noon on a day, as after a full restart. */
async function launch(date: string): Promise<Screen> {
  // Not cleanup(): in this library version it unmounts asynchronously.
  opened?.unmount();
  jest.setSystemTime(new Date(`${date}T12:00:00`));
  const screen = render(<App />);
  opened = screen;
  await wait(300);
  const skip = screen.queryByRole('button', { name: /^(Passer le tutoriel|Skip the tutorial)$/ });
  if (skip) {
    fireEvent.press(skip);
  }
  await waitFor(() => button(screen, /^(Boutique|Shop)$/), { timeout: 10000 });
  await wait(50);
  return screen;
}

/** Presses the hint button until the app has recorded the solve; takes over two minutes of game time. */
async function solve(screen: Screen, map: 'completedDaily' | 'archiveBestTimes', date: string) {
  await waitFor(() => button(screen, /^(Indice|Hint)$/), { timeout: 10000 });
  const before = JSON.stringify((await saved())[map]?.[date]);
  await wait(20);
  jest.setSystemTime(Date.now() + 130_000);
  const finished = /^(Ce puzzle d’archive est résolu|This archive puzzle is solved)/;
  for (let press = 0; press < 150; press += 1) {
    fireEvent.press(button(screen, /^(Indice|Hint)$/));
    await wait(5);
    const now = (await saved())[map]?.[date];
    if (now !== undefined && JSON.stringify(now) !== before) {
      return;
    }
    if (screen.queryByText(finished)) {
      return;
    }
  }
  // A replay that is not faster leaves the save unchanged: the result dialog is the proof.
  await waitFor(() => screen.getByText(finished), { timeout: 15000 });
}

async function solveDaily(date: string) {
  const screen = await launch(date);
  fireEvent.press(button(screen, /^(Puzzle du jour|Daily puzzle)$/));
  await solve(screen, 'completedDaily', date);
}

/** Taps a past day in the archive calendar and solves it; the solve is saved before the train runs. */
async function solveInArchive(today: string, date: string, seeResult = true): Promise<string> {
  const screen = await launch(today);
  fireEvent.press(button(screen, /^Archives?$/));
  await waitFor(() => button(screen, new RegExp(`^${date}`)), { timeout: 10000 });
  const day = button(screen, new RegExp(`^${date}`));
  const label = String(day.props.accessibilityLabel);
  fireEvent.press(day);
  await solve(screen, 'archiveBestTimes', date);
  if (seeResult) {
    await waitFor(
      () => screen.getByText(/^(Ce puzzle d’archive est résolu|This archive puzzle is solved)/),
      { timeout: 15000 },
    );
  }
  return label;
}

/** The balance written on the shop screen. */
async function shopBalance(today: string): Promise<number> {
  const screen = await launch(today);
  fireEvent.press(button(screen, /^(Boutique|Shop)$/));
  const wallet = await waitFor(() => screen.getByLabelText(/^\d+ (billets|tickets)$/), {
    timeout: 10000,
  });
  return Number(/^\d+/.exec(String(wallet.props.accessibilityLabel))![0]);
}

async function chooseLeaderboardName(date: string) {
  const screen = await launch(date);
  fireEvent.press(button(screen, /^(Configuration|Settings)$/));
  const field = await waitFor(() => screen.getByLabelText(/^(Ton nom|Your name)$/));
  fireEvent.changeText(field, 'Tester');
  fireEvent(field, 'submitEditing');
  await wait(50);
}

beforeEach(async () => {
  jest.useFakeTimers({ advanceTimers: true, doNotFake: [...REAL_TIMERS] });
  await AsyncStorage.clear();
  sent.length = 0;
  // The leaderboard server is a local stub: nothing leaves the process.
  global.fetch = jest.fn(async (_url: unknown, init?: { body?: unknown }) => {
    if (typeof init?.body === 'string') {
      sent.push(JSON.parse(init.body));
    }
    return { ok: true, status: 200, json: async () => ({ items: [] }) };
  }) as never;
});

afterEach(() => {
  opened?.unmount();
  opened = null;
  jest.useRealTimers();
});

it('CONTROL: a missed day pays once in the archive, and replaying it there pays nothing', async () => {
  const start = await shopBalance('2026-09-22');
  const label = await solveInArchive('2026-09-22', '2026-09-21');
  const first = await shopBalance('2026-09-22');
  await solveInArchive('2026-09-23', '2026-09-21');
  const second = await shopBalance('2026-09-23');
  log(`control: day shown as "${label}"; balance ${start} -> ${first} -> replay ${second}`);
  expect([start, first, second]).toEqual([0, 10, 10]);
});

it('CONTROL: only opening the next day pays nothing', async () => {
  await solveDaily('2026-09-21');
  const before = await shopBalance('2026-09-21');
  const after = await shopBalance('2026-09-22');
  log(`control: balance on the day ${before}, next day without replay ${after}`);
  expect([before, after]).toEqual([45, 45]);
});

it('BUG: replaying one solved daily from the archive must not pay again', async () => {
  await chooseLeaderboardName('2026-09-21');
  await solveDaily('2026-09-21');
  const before = await shopBalance('2026-09-22');
  await wait(2300);
  const rankedBefore = sent.at(-1)!;

  const label = await solveInArchive('2026-09-22', '2026-09-21');
  await wait(2300);
  const rankedAfter = sent.at(-1)!;
  const after = await shopBalance('2026-09-22');
  const { completedDaily, archiveBestTimes } = await saved();

  log(`day shown as "${label}"`);
  log(`saved: completedDaily=${JSON.stringify(completedDaily)} archive days=${Object.keys(archiveBestTimes)}`);
  log(`observed shop balance: ${before} -> ${after}`);
  log(`observed leaderboard: tickets ${rankedBefore.tickets} -> ${rankedAfter.tickets}, dayTickets ${rankedBefore.dayTickets} -> ${rankedAfter.dayTickets}`);
  expect({ balance: after, tickets: rankedAfter.tickets, dayTickets: rankedAfter.dayTickets }).toEqual(
    { balance: before, tickets: rankedBefore.tickets, dayTickets: 0 },
  );
});

it('BUG: replaying five solved dailies must not pay again', async () => {
  const days = [21, 22, 23, 24, 25].map((day) => `2026-09-${day}`);
  for (const day of days) {
    await solveDaily(day);
  }
  const before = await shopBalance('2026-09-26');
  for (const day of days) {
    await solveInArchive('2026-09-26', day, false);
  }
  const after = await shopBalance('2026-09-26');
  const { seenAchievements } = await saved();
  log(`observed five replays: ${before} -> ${after}, historian unlocked: ${seenAchievements.includes('historian')}`);
  expect(after).toBe(before);
});
