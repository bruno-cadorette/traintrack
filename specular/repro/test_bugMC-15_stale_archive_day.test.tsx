/**
 * MC-15: an archive screen drawn yesterday credits a past day to the streak.
 *
 * Level 0 (black box): the real <App/> - provider, storage, navigation, screens,
 * useGame, leaderboard and reminder syncs - with an in-memory AsyncStorage and a
 * controlled clock. No state is injected: the earlier days are really played, one
 * per day, from the home menu. The only thing below the UI is the finger stroke:
 * the board's own onDragPath callback gets the route a player would draw.
 *
 * Run through test_bugMC-15_run.sh (copies this file into the checkout's tests/).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanupAsync, fireEvent, renderAsync, screen } from '@testing-library/react-native';
import { AppState } from 'react-native';

import App from '../App';
import { generatePuzzleWithRoute } from '../src/content/generator';
import { getDailyPuzzle } from '../src/content/daily';
import { getLocalDateKey } from '../src/game/daily';
import { getDailyProgressSummary } from '../src/game/dailyProgress';
import { PuzzleBoard } from '../src/game/components/PuzzleBoard';
import { getEarnedTickets } from '../src/game/wallet';
import { loadProgress } from '../src/storage/progressStorage';

// The library's own jest mock: without a native side the provider never gets its insets.
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

const appStateListeners = new Set<(status: string) => void>();

beforeEach(async () => {
  jest.useFakeTimers();
  global.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  // Known noise of the result screen's animation under jest; everything else is kept.
  const printError = console.error;
  jest.spyOn(console, 'error').mockImplementation((...args) => {
    if (!String(args[0]).startsWith("Interpolation property 'easing'")) {
      printError(...args);
    }
  });
  appStateListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, listener: never) => {
    if (type === 'change') {
      appStateListeners.add(listener);
    }
    return { remove: () => appStateListeners.delete(listener) };
  }) as never);
  await AsyncStorage.clear();
});

afterEach(async () => {
  await cleanupAsync();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** A cold start: the previous process is gone, only AsyncStorage is left. */
async function launch(at: string) {
  await pass(5000); // lets the last write and the result screen's intro end
  await cleanupAsync();
  jest.setSystemTime(new Date(at));
  await renderAsync(<App />);
  await pass(1500);
}

async function press(name: string | RegExp) {
  const buttons = screen.getAllByRole('button', { name });
  await act(async () => {
    fireEvent.press(buttons[buttons.length - 1]!);
  });
  await pass(1000);
}

/** Draws the generator's own route in one stroke on the board that is open. */
async function solve(date: string) {
  const puzzle = getDailyPuzzle(date);
  const { route } = generatePuzzleWithRoute({
    id: puzzle.id,
    rows: puzzle.rows,
    columns: puzzle.columns,
    seed: date,
  });
  const board = screen.UNSAFE_getByType(PuzzleBoard);
  expect(board.props.puzzle.id).toBe(`daily-${date}`);
  await act(async () => {
    board.props.onDragPath(route.map((cell) => cell.row * puzzle.columns + cell.column));
  });
  await pass(500);
}

async function stored() {
  const { document } = await loadProgress();
  const today = getLocalDateKey();
  return {
    now: today,
    completedDaily: Object.keys(document.completedDaily).sort(),
    archiveBestTimes: Object.keys(document.archiveBestTimes).sort(),
    currentStreak: getDailyProgressSummary(document.completedDaily, document.dailyBestTimes, today)
      .currentStreak,
    earnedTickets: getEarnedTickets(document),
  };
}

/** Plays the daily puzzle of each date on that very date, from the home menu. */
async function playDailies(dates: readonly string[]) {
  for (const date of dates) {
    await launch(`${date}T12:00:00`);
    if (date === dates[0]) {
      await press('Retour à l’écran précédent'); // first launch opens the tutorial
    }
    await press('Puzzle du jour');
    await solve(date);
  }
}

/** What the player can read on the statistics page. */
async function statsPage(): Promise<string> {
  await press('Statistiques');
  const label = screen.getByLabelText(/^Série actuelle : /).props.accessibilityLabel as string;
  return label;
}

const PLAYED = ['2026-12-21', '2026-12-22', '2026-12-23'];
const MISSED = '2026-12-24';

async function openArchiveOnTheMissedDay(at: string) {
  await playDailies(PLAYED);
  await launch(at);
  await press('Archives');
  expect(screen.getByRole('button', { name: `${MISSED} : Aujourd’hui` })).toBeTruthy();
}

function log(title: string, value: unknown) {
  process.stdout.write(`[MC-15] ${title}: ${JSON.stringify(value)}\n`);
}

describe('MC-15', () => {
  it('BUG, left open over midnight: the finished day is solved as a daily', async () => {
    await openArchiveOnTheMissedDay(`${MISSED}T23:50:00`);
    await pass(20 * 60_000); // 00:10 on the 25th, screen untouched
    const before = await stored();
    log('open over midnight, before', before);
    expect(before).toMatchObject({ now: '2026-12-25', currentStreak: 0 });

    const label = screen.queryByRole('button', { name: `${MISSED} : Aujourd’hui` });
    log('the 24th is still labelled "Aujourd’hui" on the 25th', label !== null);
    await press(`${MISSED} : Aujourd’hui`);
    log('game opened as', screen.queryByText(/Puzzle du jour/) ? 'daily' : 'archive');
    await solve(MISSED);
    const after = await stored();
    log('open over midnight, after', after);
    log('tickets paid', after.earnedTickets - before.earnedTickets);

    // Killed and started again: the credit is in the save, nothing takes it back.
    await launch('2026-12-25T09:00:00');
    log('statistics page after a restart', await statsPage());
    log('after a restart', await stored());

    expect(after.completedDaily).toContain(MISSED);
    expect(after.archiveBestTimes).toEqual([]);
    expect(after.currentStreak).toBe(4);
    expect((await stored()).currentStreak).toBe(4);
  });

  it('BUG, resumed the next morning: coming to the foreground does not refresh it', async () => {
    await openArchiveOnTheMissedDay(`${MISSED}T21:00:00`);
    await act(async () => appStateListeners.forEach((listener) => listener('background')));
    // Suspended: the clock moves on but no timer runs.
    jest.setSystemTime(new Date('2026-12-25T08:00:00'));
    await act(async () => appStateListeners.forEach((listener) => listener('active')));
    await pass(3000);
    const before = await stored();
    log('resumed, before', before);
    log('AppState listeners while the archive is open', appStateListeners.size);

    await press(`${MISSED} : Aujourd’hui`);
    await solve(MISSED);
    const after = await stored();
    log('resumed, after', after);

    expect(before.currentStreak).toBe(0);
    expect(after.completedDaily).toContain(MISSED);
    expect(after.currentStreak).toBe(4);
  });

  it('CONTROL, archive opened after midnight: same day, same solve, no streak', async () => {
    await openArchiveOnTheMissedDay(`${MISSED}T23:50:00`);
    await pass(20 * 60_000);
    await press('Retour au menu'); // the only difference: leave and open it again
    await press('Archives');
    const before = await stored();
    log('control, before', before);
    expect(screen.queryByRole('button', { name: `${MISSED} : Aujourd’hui` })).toBeNull();
    await press(`${MISSED} : à jouer`);
    await solve(MISSED);
    const after = await stored();
    log('control, after', after);
    log('control, tickets paid', after.earnedTickets - before.earnedTickets);

    await launch('2026-12-25T09:00:00');
    log('control, statistics page', await statsPage());

    expect(after.completedDaily).toEqual(PLAYED);
    expect(after.archiveBestTimes).toEqual([MISSED]);
    expect(after.currentStreak).toBe(0);
  });

  it('CONTROL, home menu left open over midnight: it moves to the new day', async () => {
    await playDailies(PLAYED);
    await launch(`${MISSED}T23:50:00`);
    await pass(20 * 60_000);
    await press('Puzzle du jour');
    const opened = screen.UNSAFE_getByType(PuzzleBoard).props.puzzle.id;
    log('control, the home menu opens', opened);
    expect(opened).toBe('daily-2026-12-25');
  });
});
