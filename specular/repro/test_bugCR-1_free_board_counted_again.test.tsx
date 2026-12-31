/**
 * CR-1, part 2: a free board that was already solved is counted and paid again.
 *
 * Level 0, black box. The real <App /> runs unmodified: buttons are pressed, the finger
 * draws on the board, the app is closed and opened again. Only the native side is replaced
 * (the project's own jest.setup.js) and the phone's alert, whose button is pressed.
 *
 * CR1_PART=old  run in a checkout of e2d8cde, the version before the update. It plays and
 *               writes what that version left in storage to $CR1_OUT/<name>.json.
 * otherwise     run in a checkout of ed7b97c, on those saves.
 *
 * The tests state the behaviour the game promises ("Trip already completed: it only counts
 * once"): a failing BUG or LIMIT test means the defect is there. CONTROL tests must pass.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { readFileSync, writeFileSync } from 'fs';
import { Alert } from 'react-native';

import App from '../App';
import { t, TranslationKey, TranslationValues } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { getPuzzleById } from '../src/content/puzzles';
import { drawPathGrid } from '../src/game/reducer';
import { analyzeGrid, createInitialGrid, isFixedCell } from '../src/game/rules';
import { CellState, Grid, PuzzleDefinition, TERRAINS } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { exportSaveCode, importSaveCode } from '../src/storage/saveCode';

const OUT = process.env.CR1_OUT!;
const START = new Date(2026, 10, 2, 8, 0, 0).getTime();

type Screen = ReturnType<typeof render>;
type Node = Screen['UNSAFE_root'];
type CellProps = { cell: CellState; index: number; size: number; onDragStart: unknown };

let screen: Screen;
const say = (line: string) => process.stdout.write(`    ${line}\n`);
const label = (key: TranslationKey, values?: TranslationValues) => t('en', key, values);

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

/** Closes the app and opens it again: everything it knows now comes from storage. */
async function relaunch(): Promise<void> {
  screen.unmount();
  await settle();
  await launch();
}

const rawStored = async () => (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
const stored = async () => JSON.parse(await rawStored()) as ProgressDocument;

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
function shows(text: string): boolean {
  const view = within(top());
  return view.queryAllByLabelText(text).length + view.queryAllByText(text).length > 0;
}
async function tap(text: string): Promise<void> {
  const view = within(top());
  const target = [...view.queryAllByLabelText(text), ...view.queryAllByText(text)][0];
  if (!target) {
    throw new Error(`nothing on ${route().name} reads ${text}`);
  }
  act(() => {
    fireEvent.press(target);
  });
  await settle();
}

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

const trainArrives = () => pass(9000);
const trips = (document: ProgressDocument) =>
  Object.values(document.freeSolves).reduce((sum, count) => sum + count, 0);

async function report(step: string) {
  const document = await stored();
  const summary = { trips: trips(document), tickets: getEarnedTickets(document) };
  say(
    `${step}: stored freeSolves=${JSON.stringify(document.freeSolves)} last=${document.freeLastSolvedId}` +
      ` remembered=${document.freeSolvedIds?.length ?? 'no list'} draft=${document.freeDraft?.puzzleId ?? 'none'}` +
      ` tickets=${summary.tickets}`,
  );
  return summary;
}

/** Board A: 6×6, solved in two strokes, as a player who thinks in between. */
async function solveBoardA(): Promise<string> {
  await tap(label('freePlayTitle'));
  await tap(label('freePlayStart'));
  const puzzle = puzzleOnScreen();
  expect(puzzle.rows).toBe(6);
  const cut = lastStrokeStart(puzzle);
  await pass(20_000);
  await stroke(routeOf(puzzle).slice(0, cut + 1));
  await pass(20_000);
  await stroke(routeOf(puzzle).slice(cut));
  expect(solvedOnScreen()).toBe(true);
  return puzzle.id;
}

async function closeResult(): Promise<void> {
  expect(openDialogs()).toHaveLength(1);
  act(() => {
    fireEvent(openDialogs()[0]!, 'requestClose'); // Android's back button
  });
  await settle();
}

async function resetBoard(): Promise<void> {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await tap(label('settings'));
  await tap(label('resetLevel'));
  const buttons = alert.mock.calls[alert.mock.calls.length - 1]![2]!;
  alert.mockRestore();
  await act(async () => {
    buttons.find(({ text }) => text === label('reset'))!.onPress!();
  });
  await settle();
  expect(solvedOnScreen()).toBe(false);
}

/** From the free play screen: 4×4 boards, each drawn in a single stroke. Ends on that screen. */
async function solveSmallBoards(count: number): Promise<void> {
  await tap('4×4');
  await tap(label('freePlayStart'));
  for (let board = 1; board <= count; board += 1) {
    const puzzle = puzzleOnScreen();
    expect(puzzle.rows).toBe(4);
    await pass(5000);
    await stroke(routeOf(puzzle));
    expect(solvedOnScreen()).toBe(true);
    await trainArrives();
    await tap(label(board < count ? 'freePlayAgain' : 'freePlayChangeSettings'));
  }
  expect(route().name).toBe('FreePlay');
}

/** Resumes board A from the free play screen and finishes it. Returns the card shown. */
async function finishBoardA(a: string): Promise<string> {
  expect(shows(label('freePlayResume'))).toBe(true);
  await tap(label('freePlayResume'));
  const puzzle = puzzleOnScreen();
  expect(puzzle.id).toBe(a);
  expect(solvedOnScreen()).toBe(false);
  await pass(5000);
  const untouched = gridOnScreen().every(
    (cell, index) => cell.kind === createInitialGrid(puzzle)[index]!.kind,
  );
  await stroke(untouched ? routeOf(puzzle) : routeOf(puzzle).slice(lastStrokeStart(puzzle)));
  expect(solvedOnScreen()).toBe(true);
  await trainArrives();
  return (
    [label('freePlayResultRepeat'), label('freePlayResultTickets', { tickets: 5 })].find(shows) ??
    'no known message'
  );
}

async function shopBalance(): Promise<number> {
  await relaunch();
  await tap(label('shopTitle'));
  const balance = within(top())
    .queryAllByText(/^\d+$/)
    .map((node) => Number(node.props.children))[0]!;
  return balance;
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
});

afterEach(() => {
  expect(globalThis.fetch).not.toHaveBeenCalled();
  cleanup();
  jest.useRealTimers();
});

/** A returning player who has seen the tutorial and the ground cards; nothing played yet. */
async function newPlayer(): Promise<void> {
  const save = createEmptyProgress();
  save.settings.language = 'en';
  save.tutorialSeen = true;
  save.seenTerrains = [...TERRAINS];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save));
  await launch();
}

if (process.env.CR1_PART === 'old') {
  describe('the version before the update writes the save', () => {
    it.each(['undo', 'reset'] as const)('board A won, then %s', async (after) => {
      await newPlayer();
      const a = await solveBoardA();
      if (after === 'undo') {
        await tap(label('undo'));
        await tap(label('redo'));
        await trainArrives();
      } else {
        await trainArrives();
        await closeResult();
        await resetBoard();
      }
      const raw = await rawStored();
      const document = JSON.parse(raw) as ProgressDocument;
      expect(document.freeDraft?.puzzleId).toBe(a);
      expect(document.freeLastSolvedId).toBe(a);
      await report(`[old version, ${after}] A=${a}`);
      writeFileSync(`${OUT}/${after}.json`, JSON.stringify({ a, raw, code: exportSaveCode(document) }));
    }, 60_000);
  });
} else {
  const saveOf = (after: string) =>
    JSON.parse(readFileSync(`${OUT}/${after}.json`, 'utf8')) as { a: string; raw: string; code: string };

  describe('OLD SAVE', () => {
    it('CONTROL the old save and the old code are read, but A is only known as the last one', () => {
      for (const after of ['undo', 'reset']) {
        const { a, raw, code } = saveOf(after);
        const imported = importSaveCode(code);
        const fromCode = 'document' in imported ? imported.document : null;
        for (const document of [parseProgress(JSON.parse(raw)).document, fromCode!]) {
          expect(document.freeLastSolvedId).toBe(a);
          expect(document.freeDraft?.puzzleId).toBe(a);
          say(`[read ${after}] last=A freeSolvedIds=${JSON.stringify(document.freeSolvedIds)}`);
        }
      }
    });

    it('CONTROL old save: A finished again at once is not counted', async () => {
      const { a, raw } = saveOf('undo');
      await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, raw);
      await launch();
      await tap(label('freePlayTitle'));
      const before = await report('[old save, control] opened');
      const card = await finishBoardA(a);
      const after = await report(`[old save, control] A finished again, card "${card}"`);
      expect(after).toEqual(before);
      expect(card).toBe(label('freePlayResultRepeat'));
    }, 60_000);

    it.each(['undo', 'reset'])('BUG old save (%s): A is counted once', async (how) => {
      const { a, raw } = saveOf(how);
      await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, raw);
      await launch();
      await tap(label('freePlayTitle'));
      await report(`[old save, ${how}] 1. opened in the new version`);
      await solveSmallBoards(1);
      const before = await report(`[old save, ${how}] 2. one 4×4 board solved in one stroke`);
      const card = await finishBoardA(a);
      const after = await report(`[old save, ${how}] 3. A resumed and finished, card "${card}"`);
      const balance = await shopBalance();
      say(`[old save, ${how}] RESULT: 2 boards solved, ${after.trips} counted; shop balance after a restart: ${balance}`);
      expect(after).toEqual(before);
      expect(card).toBe(label('freePlayResultRepeat'));
    }, 60_000);
  });

  describe('NEW SAVE', () => {
    async function resetThenPlay(small: number) {
      await newPlayer();
      const a = await solveBoardA();
      await trainArrives();
      await closeResult();
      await resetBoard();
      await tap(label('previousScreen'));
      expect(route().name).toBe('FreePlay');
      await report('[new save] 1. A won and reset');
      await solveSmallBoards(small);
      const before = await report(`[new save] 2. ${small} boards of 4×4 solved, one stroke each`);
      const card = await finishBoardA(a);
      const after = await report(`[new save] 3. A resumed and finished, card "${card}"`);
      say(`[new save] RESULT: ${small + 1} boards solved, ${after.trips} counted`);
      expect(after).toEqual(before);
      expect(card).toBe(label('freePlayResultRepeat'));
    }

    it('CONTROL 1 board in between: A is counted once', () => resetThenPlay(1), 60_000);
    it('CONTROL 49 boards in between: A is counted once', () => resetThenPlay(49), 280_000);
    it('LIMIT 50 boards in between: A is counted once', () => resetThenPlay(50), 280_000);
  });
}
