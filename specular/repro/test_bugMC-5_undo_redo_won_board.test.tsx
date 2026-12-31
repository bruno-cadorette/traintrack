/**
 * MC-5: Undo and Redo on a won board bring its draft back.
 *
 * Level 0, black box. The real <App /> runs unmodified: buttons are pressed, the
 * finger draws on the board, the app is closed and opened again. Only the native
 * side is replaced, by the project's own jest.setup.js (AsyncStorage's official
 * in-memory mock, sound, notifications). No game, provider or storage code is
 * mocked, no source file is changed, and no draft is ever put in the save by hand.
 *
 * A passing "BUG" test means that the defect showed. Every BUG flow has a CONTROL:
 * the same presses without Undo and Redo, where the app behaves as designed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';

import App from '../App';
import { t, TranslationKey, TranslationValues } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { getPuzzleById } from '../src/content/puzzles';
import { drawPathGrid } from '../src/game/reducer';
import { analyzeGrid, createInitialGrid, isFixedCell, sameCell } from '../src/game/rules';
import { CellState, Grid, PuzzleDefinition, TERRAINS } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

type Mode = 'campaign' | 'daily' | 'archive' | 'weekly' | 'free' | 'hell';
type Screen = ReturnType<typeof render>;
type Node = Screen['UNSAFE_root'];

/** Monday 2 November 2026, 08:00 local time. */
const START = new Date(2026, 10, 2, 8, 0, 0).getTime();
const ARCHIVE_DAY = '2026-11-01';

let screen: Screen;
const say = (line: string) => process.stdout.write(`    ${line}\n`);
const label = (key: TranslationKey, values?: TranslationValues) => t('en', key, values);

// --- running the app -------------------------------------------------------------------

async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      await new Promise<void>((resolve) => setImmediate(resolve));
      jest.advanceTimersByTime(1);
    });
  }
}

async function pass(ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 500) {
    act(() => {
      jest.advanceTimersByTime(Math.min(500, left));
    });
  }
  await settle();
}

async function launch(): Promise<void> {
  screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await settle();
}

/** The app is closed and opened again: everything it knows now comes from storage. */
async function relaunch(): Promise<void> {
  screen.unmount();
  await settle();
  await launch();
}

/** What is on the disk, not what is in memory. */
async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

function top(): Node {
  const { routes } = navigationRef.getRootState()!;
  const { key } = routes[routes.length - 1]!;
  return screen.UNSAFE_root.findAll(
    ({ props }: Node) => (props as { screenId?: string }).screenId === key,
  )[0]!;
}

const route = () => navigationRef.getCurrentRoute()!;

function openDialogs(): Node[] {
  return top().findAll(
    ({ type, props }: Node) =>
      type === ('Modal' as never) && (props as { visible?: boolean }).visible === true,
  );
}

function shows(text: string | RegExp): boolean {
  const view = within(top());
  return view.queryAllByLabelText(text).length + view.queryAllByText(text).length > 0;
}

async function tap(text: string | RegExp): Promise<void> {
  const view = within(top());
  const target = [...view.queryAllByLabelText(text), ...view.queryAllByText(text)][0];
  if (!target) {
    throw new Error(`nothing on ${route().name} reads ${String(text)}`);
  }
  act(() => {
    fireEvent.press(target);
  });
  await settle();
}

/** Undo or Redo in the toolbox: a dialog over the board would keep a finger from it. */
async function tapToolbox(key: 'undo' | 'redo' | 'eraseToolAccessibility'): Promise<void> {
  expect(openDialogs()).toHaveLength(0);
  await tap(label(key));
}

// --- the board as the player sees it ------------------------------------------------------

type CellProps = { cell: CellState; index: number; size: number; onDragStart: unknown };

function cells(): Node[] {
  return top()
    .findAll(({ props }: Node) => {
      const { index, onDragStart, cell } = props as Partial<CellProps>;
      return typeof index === 'number' && typeof onDragStart === 'function' && cell !== undefined;
    })
    .filter(
      (node: Node, position: number, all: Node[]) =>
        all.findIndex((other: Node) => other.props.index === node.props.index) === position,
    )
    .sort((a: Node, b: Node) => a.props.index - b.props.index);
}

const puzzleOnScreen = (): PuzzleDefinition =>
  getPuzzleById((route().params as { puzzleId: string }).puzzleId)!;
const gridOnScreen = (): Grid => cells().map((node) => (node.props as CellProps).cell);
const solvedOnScreen = () => analyzeGrid(puzzleOnScreen(), gridOnScreen()).isSolved;

const routeOf = (puzzle: PuzzleDefinition) =>
  puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);

/** Cells the player had to lay, and how many of them are laid in `grid`. */
function laid(puzzle: PuzzleDefinition, grid: Grid): { done: number; total: number } {
  const finished = drawPathGrid(puzzle, createInitialGrid(puzzle), routeOf(puzzle));
  const own = [...new Set(routeOf(puzzle))].filter((index) => !isFixedCell(puzzle, index));
  return {
    done: own.filter((index) => sameCell(grid[index]!, finished[index]!)).length,
    total: own.length,
  };
}
const board = () => {
  const { done, total } = laid(puzzleOnScreen(), gridOnScreen());
  return `${done}/${total} rails laid`;
};

/** Where the last stroke starts, so that the board is solved by it and not before. */
function lastStrokeStart(puzzle: PuzzleDefinition): number {
  const path = routeOf(puzzle);
  for (let start = path.length - 2; start > 0; start -= 1) {
    if (isFixedCell(puzzle, path[start]!)) {
      continue;
    }
    const before = drawPathGrid(puzzle, createInitialGrid(puzzle), path.slice(0, start + 1));
    const after = drawPathGrid(puzzle, before, path.slice(start));
    if (!analyzeGrid(puzzle, before).isSolved && analyzeGrid(puzzle, after).isSolved) {
      return start;
    }
  }
  throw new Error('no last stroke');
}

/** One stroke of the finger over the given cells. */
async function stroke(path: number[]): Promise<void> {
  expect(openDialogs()).toHaveLength(0);
  const { columns } = puzzleOnScreen();
  const first = cells()[path[0]!]!;
  const { size } = first.props as CellProps;
  const finger = within(first).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  const at = (index: number) => ({
    pageX: ((index % columns) + 0.5) * size,
    pageY: (Math.floor(index / columns) + 0.5) * size,
  });
  act(() => {
    fireEvent(finger, 'pressIn', {
      nativeEvent: { ...at(path[0]!), locationX: size / 2, locationY: size / 2 },
    });
  });
  for (const index of path.slice(1)) {
    act(() => {
      fireEvent(finger, 'touchMove', { nativeEvent: at(index) });
    });
  }
  act(() => {
    fireEvent(finger, 'touchEnd', { nativeEvent: at(path[path.length - 1]!) });
  });
  await settle();
}

/** A short tap on one cell: finger down, finger up, press, as the phone reports it. */
async function tapCell(index: number): Promise<void> {
  expect(openDialogs()).toHaveLength(0);
  const { columns } = puzzleOnScreen();
  const node = cells()[index]!;
  const { size } = node.props as CellProps;
  const finger = within(node).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  const nativeEvent = {
    pageX: ((index % columns) + 0.5) * size,
    pageY: (Math.floor(index / columns) + 0.5) * size,
    locationX: size / 2,
    locationY: size / 2,
  };
  act(() => {
    fireEvent(finger, 'pressIn', { nativeEvent });
  });
  act(() => {
    fireEvent(finger, 'touchEnd', { nativeEvent });
    fireEvent.press(finger);
  });
  await settle();
}

async function solveInTwoStrokes(thinkMs = 20000): Promise<void> {
  const puzzle = puzzleOnScreen();
  const path = routeOf(puzzle);
  const cut = lastStrokeStart(puzzle);
  await pass(thinkMs);
  await stroke(path.slice(0, cut + 1));
  expect(solvedOnScreen()).toBe(false);
  await pass(thinkMs);
  await stroke(path.slice(cut));
  expect(solvedOnScreen()).toBe(true);
}

async function lastStroke(): Promise<void> {
  const puzzle = puzzleOnScreen();
  await stroke(routeOf(puzzle).slice(lastStrokeStart(puzzle)));
}

// --- the six saved modes ----------------------------------------------------------------------

const MODES: Mode[] = ['campaign', 'daily', 'archive', 'weekly', 'free', 'hell'];

async function open(mode: Mode): Promise<void> {
  if (mode === 'campaign') {
    await tap(label('playCampaign'));
    await tap(/^Level 1, /);
  } else if (mode === 'daily') {
    await tap(label('dailyPuzzle'));
  } else if (mode === 'archive') {
    await tap(label('archiveTitle'));
    await tap(new RegExp(ARCHIVE_DAY));
  } else if (mode === 'weekly') {
    await tap(label('weeklyChallenge'));
  } else if (mode === 'free') {
    await tap(label('freePlayTitle'));
    await tap(label('freePlayStart'));
  } else {
    await tap(label('hellTitle'));
  }
}

/** From the menu back into the board that was just won, the way the app offers it. */
async function openAgain(mode: Mode): Promise<void> {
  if (mode === 'free') {
    await tap(label('freePlayTitle'));
    await tap(label('freePlayResume'));
    return;
  }
  await open(mode);
  if (mode === 'daily') {
    expect(route().name).toBe('DailySummary');
    await tap(label('replay'));
  }
}

function draftOf(document: ProgressDocument, mode: Mode, puzzleId: string): Grid | null {
  const draft = {
    campaign: document.campaignDrafts[puzzleId],
    daily: document.dailyDraft,
    archive: document.archiveDraft,
    weekly: document.weeklyDraft,
    free: document.freeDraft,
    hell: document.hellDraft,
  }[mode];
  return draft?.puzzleId === puzzleId ? draft.grid : null;
}

function describeDraft(document: ProgressDocument, mode: Mode, puzzleId: string): string {
  const grid = draftOf(document, mode, puzzleId);
  if (!grid) {
    return 'none';
  }
  const { done, total } = laid(getPuzzleById(puzzleId)!, grid);
  return `${done}/${total} rails laid`;
}

/** How the document itself records that this board was won. */
function recordedWin(document: ProgressDocument, mode: Mode, puzzleId: string): boolean {
  return {
    campaign: document.completedCampaignIds.includes(puzzleId),
    daily: Object.values(document.completedDaily).includes(puzzleId),
    archive: document.archiveBestTimes[ARCHIVE_DAY] !== undefined,
    weekly: Object.keys(document.weeklyBestTimes).length === 1,
    free: document.freeLastSolvedId === puzzleId,
    hell: document.hellCleared === 1,
  }[mode];
}

beforeEach(async () => {
  jest.useFakeTimers({
    now: START,
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  globalThis.fetch = jest.fn(() => {
    throw new Error('this test must not use the network');
  }) as unknown as typeof fetch;
  await AsyncStorage.clear();
  // A returning player who has seen the tutorial and the ground cards; nothing played yet.
  const save = createEmptyProgress();
  save.settings.language = 'en';
  save.tutorialSeen = true;
  save.seenTerrains = [...TERRAINS];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
  await launch();
});

afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  cleanup();
  jest.useRealTimers();
});

describe('CONTROL: win, leave, open the board again', () => {
  it.each(MODES)('%s: the draft is gone', async (mode) => {
    await open(mode);
    const { id } = puzzleOnScreen();
    await solveInTwoStrokes();
    await pass(9000); // the train runs, then the result shows
    const disk = await stored();
    say(`[control ${mode}] won=${recordedWin(disk, mode, id)} stored draft: ${describeDraft(disk, mode, id)}`);
    expect(recordedWin(disk, mode, id)).toBe(true);
    expect(draftOf(disk, mode, id)).toBeNull();

    await relaunch();
    if (mode === 'free') {
      await tap(label('freePlayTitle'));
      expect(shows(label('freePlayResume'))).toBe(false);
      say('[control free] free play offers no trip to resume');
    } else if (mode !== 'hell') {
      await openAgain(mode);
      expect(puzzleOnScreen().id).toBe(id);
      say(`[control ${mode}] opened again: ${board()}`);
      expect(laid(puzzleOnScreen(), gridOnScreen()).done).toBe(0);
    }
  });
});

describe('BUG: win, Undo, Redo, leave, open the board again', () => {
  it.each(MODES)('%s: the finished board is stored as a draft', async (mode) => {
    await open(mode);
    const { id } = puzzleOnScreen();
    await solveInTwoStrokes();
    expect(recordedWin(await stored(), mode, id)).toBe(true);
    expect(draftOf(await stored(), mode, id)).toBeNull(); // removed by the win, as designed

    await tapToolbox('undo'); // while the train is running: the toolbox is active
    await tapToolbox('redo');
    expect(solvedOnScreen()).toBe(true);
    await pass(9000);

    const disk = await stored();
    say(`[bug ${mode}] won=${recordedWin(disk, mode, id)}, board on screen solved, stored draft: ${describeDraft(disk, mode, id)}`);
    expect(recordedWin(disk, mode, id)).toBe(true);
    expect(draftOf(disk, mode, id)).not.toBeNull(); // NoDraftForSolvedBoard is violated

    await relaunch();
    expect(draftOf(await stored(), mode, id)).not.toBeNull(); // still there after a restart
    if (mode === 'hell') {
      await open('hell');
      say(`[bug hell] the menu opens ${puzzleOnScreen().id}: the stale ${id} draft is stored but not offered`);
      expect(puzzleOnScreen().id).toBe('hell-2');
      return;
    }
    await openAgain(mode);
    expect(puzzleOnScreen().id).toBe(id);
    const { done, total } = laid(puzzleOnScreen(), gridOnScreen());
    say(`[bug ${mode}] opened again: ${board()}`);
    expect(done).toBeGreaterThan(0);
    expect(done).toBeGreaterThanOrEqual(total - 2);
    await lastStroke();
    expect(solvedOnScreen()).toBe(true);
    say(`[bug ${mode}] one stroke "solves" it again`);
  });

  it('the result dialog closed first (Android back): same outcome', async () => {
    await open('weekly');
    const { id } = puzzleOnScreen();
    await solveInTwoStrokes();
    await pass(9000);
    expect(openDialogs()).toHaveLength(1);
    act(() => {
      fireEvent(openDialogs()[0]!, 'requestClose');
    });
    await settle();
    await tapToolbox('undo');
    await tapToolbox('redo');
    expect(solvedOnScreen()).toBe(true);
    const disk = await stored();
    say(`[dialog closed] stored draft: ${describeDraft(disk, 'weekly', id)}`);
    expect(draftOf(disk, 'weekly', id)).not.toBeNull();
  });

  it('the counterexample itself: weekly, win in one stroke, change the board, Undo', async () => {
    await open('weekly'); // State 6-7
    const puzzle = puzzleOnScreen();
    await pass(20000);
    await stroke(routeOf(puzzle)); // State 8: Move, solved
    expect(solvedOnScreen()).toBe(true);
    const own = routeOf(puzzle).filter((index) => !isFixedCell(puzzle, index));
    await tapToolbox('eraseToolAccessibility');
    await tapCell(own[0]!); // State 12: Move, no longer solved
    expect(solvedOnScreen()).toBe(false);
    await tapToolbox('undo'); // State 16: Undo, solved again
    const disk = await stored();
    say(`[counterexample] board solved=${solvedOnScreen()}, stored draft: ${describeDraft(disk, 'weekly', puzzle.id)}`);
    expect(solvedOnScreen()).toBe(true);
    expect(draftOf(disk, 'weekly', puzzle.id)).not.toBeNull();
  });
});

describe('CONSEQUENCES', () => {
  /** Wins today's puzzle, comes back two hours later, replays it, and reads the time shown. */
  async function replayTwoHoursLater(withUndoRedo: boolean) {
    await open('daily');
    await solveInTwoStrokes(); // about 40 s
    if (withUndoRedo) {
      await tapToolbox('undo');
      await tapToolbox('redo');
    }
    await pass(9000);
    expect(route().name).toBe('DailySummary');
    const first = (route().params as { durationMs: number }).durationMs;
    jest.setSystemTime(Date.now() + 2 * 60 * 60 * 1000);
    await tap(label('replay'));
    const opened = board();
    if (laid(puzzleOnScreen(), gridOnScreen()).done === 0) {
      await solveInTwoStrokes(5000); // about 10 s
    } else {
      await pass(10000);
      await lastStroke();
    }
    await pass(9000);
    expect(route().name).toBe('DailySummary');
    const second = (route().params as { durationMs: number }).durationMs;
    return { first, opened, second };
  }

  it('CONTROL daily replay: a fresh board and its own time', async () => {
    const { first, opened, second } = await replayTwoHoursLater(false);
    say(`[control replay] first time ${first} ms; replay opens with ${opened}; replay time ${second} ms`);
    expect(second).toBeLessThan(15000);
  });

  it('BUG daily replay: the old board and the old clock', async () => {
    const { first, opened, second } = await replayTwoHoursLater(true);
    say(`[bug replay] first time ${first} ms; replay opens with ${opened}; replay time ${second} ms`);
    expect(second).toBeGreaterThan(2 * 60 * 60 * 1000);
  });

  /** Free play: board A is won, then board B in one stroke, then A if it is still offered. */
  async function twoTrips(withUndoRedo: boolean) {
    await open('free');
    const a = puzzleOnScreen().id;
    await solveInTwoStrokes();
    if (withUndoRedo) {
      await tapToolbox('undo');
      await tapToolbox('redo');
    }
    await pass(9000);
    await tap(label('freePlayAgain'));
    const b = puzzleOnScreen().id;
    expect(b).not.toBe(a);
    await stroke(routeOf(puzzleOnScreen()));
    expect(solvedOnScreen()).toBe(true);
    await pass(9000);
    await tap(label('freePlayChangeSettings'));
    const before = await stored();
    const offered = shows(label('freePlayResume'));
    if (offered) {
      await tap(label('freePlayResume'));
      expect(puzzleOnScreen().id).toBe(a);
      await lastStroke();
      await pass(9000);
    }
    const after = await stored();
    const trips = (document: ProgressDocument) =>
      Object.values(document.freeSolves).reduce((sum, count) => sum + count, 0);
    return {
      offered,
      trips: [trips(before), trips(after)],
      tickets: [getEarnedTickets(before), getEarnedTickets(after)],
    };
  }

  it('CONTROL free play: two boards won, two trips paid', async () => {
    const { offered, trips, tickets } = await twoTrips(false);
    say(`[control free] board A offered again: ${offered}; trips ${trips.join(' -> ')}; tickets ${tickets.join(' -> ')}`);
    expect(offered).toBe(false);
    expect(trips).toEqual([2, 2]);
  });

  it('BUG free play: board A is offered again and paid a second time', async () => {
    const { offered, trips, tickets } = await twoTrips(true);
    say(`[bug free] board A offered again: ${offered}; trips ${trips.join(' -> ')}; tickets ${tickets.join(' -> ')}`);
    expect(offered).toBe(true);
    expect(trips).toEqual([2, 3]);
    expect(tickets[1]!).toBeGreaterThan(tickets[0]!);
  });
});
