// MC-21 — time away from the app counts as play time, on the native code path.
//
// Mounts the real App.tsx (provider, storage, navigation, screens). Only device modules are
// mocked, by the project's own jest.setup.js. Steps of spec/output/MC_hunt_s8_time_long_bfs.out:
// OpenWeekly, InitSession, GoAway, Tick, Resume, Move (solves the board).
//
// The absence is simulated (LEVEL 1: only the clock is controlled): the phone reports `background`,
// JavaScript timers stand still while the wall clock moves on eight hours, the phone reports `active`.
// test_bugMC-21_away_counts_as_play.mjs shows the same with a real clock.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { writeFileSync } from 'node:fs';
import { AppState, AppStateStatus } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { CAMPAIGN_LEVELS } from '../src/content/campaignLevels';
import { getPuzzleById } from '../src/content/puzzles';
import { getWeeklySelection } from '../src/content/weekly';
import { PuzzleBoard } from '../src/game/components/PuzzleBoard';
import { getCampaignTargetMs } from '../src/game/stars';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

const EIGHT_HOURS = 8 * 60 * 60 * 1000;
const routeOf = (id: string) => {
  const puzzle = getPuzzleById(id)!;
  return puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);
};
const LEVEL_1 = CAMPAIGN_LEVELS[0]!.id;

let appStateListeners: Set<(status: AppStateStatus) => void>;

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 10, 3, 8, 0, 0)); // a Tuesday morning
  globalThis.fetch = jest.fn(() => { throw new Error('no network in this test'); }) as never;
  await AsyncStorage.clear();
  appStateListeners = new Set();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((type: string, listener: (status: AppStateStatus) => void) => {
    if (type === 'change') appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) };
  }) as never);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

/** Time passes with the app on screen. */
const stay = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const phoneSays = (status: AppStateStatus) =>
  act(async () => { [...appStateListeners].forEach((listener) => listener(status)); });

async function launch() {
  render(<App />);
  await act(async () => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await stay(100);
}

/** The screen on top of the stack: the others stay mounted underneath. */
function top() {
  const { routes } = navigationRef.getRootState()!;
  const { key } = routes[routes.length - 1]!;
  return within(screen.UNSAFE_root.findAll(({ props }: { props: { screenId?: string } }) => props.screenId === key)[0]!);
}
async function tap(name: string | RegExp) {
  await act(async () => { fireEvent.press([...top().queryAllByLabelText(name), ...top().queryAllByText(name)][0]!); });
  await stay(50);
}
async function openBoard(mode: 'weekly' | 'campaign') {
  if (mode === 'weekly') {
    await tap('Défi de la semaine');
  } else {
    await tap('Jouer la campagne');
    await tap(/^Niveau 1, grille/);
  }
  while (top().queryByText('C’est parti !')) await tap('C’est parti !');
}
/** What the board tells the screen at the end of a finger drag over these cells. */
const drag = (indices: number[]) =>
  act(async () => { top().UNSAFE_getByType(PuzzleBoard).props.onDragPath(indices); });

async function stored(): Promise<ProgressDocument> {
  await stay(10);
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);
}

/** 20 s of play, eight hours of `absence`, 10 s of play. */
async function play(mode: 'weekly' | 'campaign', absence: 'background' | 'killed') {
  await launch();
  await tap('Passer le tutoriel');
  await openBoard(mode);
  const route = routeOf(mode === 'weekly' ? getWeeklySelection(new Date()).puzzleId : LEVEL_1);
  const half = Math.floor(route.length / 2);
  await stay(20000);
  await drag(route.slice(0, half));
  await stored();
  if (absence === 'background') {
    await phoneSays('background');
    jest.setSystemTime(Date.now() + EIGHT_HOURS);
    await phoneSays('active');
  } else {
    screen.unmount();
    jest.setSystemTime(Date.now() + EIGHT_HOURS);
    await launch();
    await openBoard(mode);
  }
  await stay(10000);
  await drag(route.slice(half - 1));
  return stored();
}

it('writes the routes for the browser test', () => {
  const out = process.env.MC21_ROUTES;
  if (!out) return;
  jest.useRealTimers();
  const board = (id: string) => ({ targetMs: getCampaignTargetMs(getPuzzleById(id)!), route: getPuzzleById(id)!.solution });
  writeFileSync(out, JSON.stringify({ campaign: board(LEVEL_1), weekly: board(getWeeklySelection(new Date()).puzzleId) }));
});

it.each(['killed', 'background'] as const)('weekly board, 30 s of play around 8 h with the app %s', async (absence) => {
  const document = await play('weekly', absence);
  const [[week, time]] = Object.entries(document.weeklyBestTimes) as [[string, number]];
  process.stdout.write(`[weekly   / ${absence}] weeklyBestTimes["${week}"] = ${time} ms\n`);
  expect(time).toBeLessThan(35000); // only the time spent on the board
});

it.each(['killed', 'background'] as const)('campaign level 1, 30 s of play around 8 h with the app %s', async (absence) => {
  const document = await play('campaign', absence);
  process.stdout.write(`[campaign / ${absence}] campaignStars["${LEVEL_1}"] = ${document.campaignStars[LEVEL_1]}\n`);
  expect(document.campaignStars[LEVEL_1]).toBe(3); // no hint, under the 47 s target
});
