/**
 * MC-3: finishing yesterday's daily erases today's draft.
 *
 * Level 0, black box. The real <App /> starts on an empty device and is driven
 * only by presses, finger strokes, Android's back button and the clock. No
 * progress document is injected and no app source is changed. Mocks are the
 * project's own jest.setup.js (in-memory AsyncStorage, sound, notifications);
 * fetch is refused, so no server is contacted.
 *
 * Run through test_bugMC-3_old_daily_erases_today.sh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { DeviceEventEmitter } from 'react-native';

import App from '../../App';
import { t, TranslationKey } from '../../src/app/locale';
import { navigationRef } from '../../src/app/navigation';
import { getDailySelectionForDate } from '../../src/content/daily';
import { getPuzzleById } from '../../src/content/puzzles';
import { isFixedCell, sameCell } from '../../src/game/rules';
import { Grid, PuzzleDefinition } from '../../src/game/types';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../../src/storage/progressStorage';
import { solutionGrid } from '../routeSolution';

const DAY_1 = '2026-11-02';
const DAY_2 = '2026-11-03';
const text = (key: TranslationKey) => t('fr', key);
const log = (line: string) => process.stdout.write(`${line}\n`);

type Node = ReturnType<typeof render>['UNSAFE_root'];
let screen: ReturnType<typeof render>;

async function flush(): Promise<void> {
  for (let round = 0; round < 8; round += 1) {
    await act(async () => {
      jest.advanceTimersByTime(1);
      await Promise.resolve();
      await new Promise<void>((resolve) => setImmediate(resolve));
    });
  }
}

async function event(action: () => void): Promise<void> {
  act(action);
  await flush();
}

async function pass(ms: number): Promise<void> {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
  await flush();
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
  await flush();
}

const routes = () => navigationRef.getRootState()!.routes;
const stack = () =>
  routes()
    .map(({ name, params }) => {
      const { date } = (params ?? {}) as { date?: string };
      return date ? `${name}(${date})` : name;
    })
    .join(' > ');

function top(): Node {
  const { key } = routes()[routes().length - 1]!;
  return screen.UNSAFE_root.findAll(
    ({ props }: Node) => (props as { screenId?: string }).screenId === key,
  )[0]!;
}

function query(label: string): Node | undefined {
  const view = within(top());
  return [...view.queryAllByLabelText(label), ...view.queryAllByText(label)][0];
}

async function tap(key: TranslationKey): Promise<void> {
  const target = query(text(key));
  if (!target) {
    throw new Error(`nothing on ${stack()} reads "${text(key)}"`);
  }
  await event(() => fireEvent.press(target));
}

const back = () => event(() => DeviceEventEmitter.emit('hardwareBackPress'));

async function closeGroundIntros(): Promise<void> {
  while (query(text('terrainIntroStart'))) {
    await tap('terrainIntroStart');
  }
}

async function tutorialToMenu(): Promise<void> {
  await tap('help');
  await tap('tutorialReplay');
  for (const last of [false, false, true]) {
    const done = text(last ? 'tutorialFinished' : 'tutorialNextStep');
    for (let turn = 0; turn < 80 && !query(done); turn += 1) {
      if (within(top()).queryAllByTestId('train-run').length > 0) {
        await pass(9000);
      } else {
        await tap('hint');
      }
    }
    await tap(last ? 'backToMenu' : 'tutorialNextStep');
  }
}

const routeOf = (puzzle: PuzzleDefinition) =>
  puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);

/** One finger stroke over the given cells, through the board's own touch handlers. */
async function stroke(puzzle: PuzzleDefinition, cells: number[]): Promise<void> {
  const cell = (index: number) =>
    top().findAll(({ props }: Node) => {
      const { index: at, onDragStart } = props as { index?: number; onDragStart?: unknown };
      return at === index && typeof onDragStart === 'function';
    })[0]!;
  const size = (cell(cells[0]!).props as { size: number }).size;
  const target = within(cell(cells[0]!)).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  const at = (index: number) => ({
    pageX: ((index % puzzle.columns) + 0.5) * size,
    pageY: (Math.floor(index / puzzle.columns) + 0.5) * size,
  });
  await event(() => {
    fireEvent(target, 'pressIn', {
      nativeEvent: { ...at(cells[0]!), locationX: size / 2, locationY: size / 2 },
    });
  });
  for (const index of cells.slice(1)) {
    act(() => {
      fireEvent(target, 'touchMove', { nativeEvent: at(index) });
    });
  }
  await event(() => {
    fireEvent(target, 'touchEnd', { nativeEvent: at(cells[cells.length - 1]!) });
  });
}

const drawHalf = (puzzle: PuzzleDefinition) =>
  stroke(puzzle, routeOf(puzzle).slice(0, Math.ceil(routeOf(puzzle).length / 2)));

/** The rest of the route, from the last cell that is already right. */
function drawRest(puzzle: PuzzleDefinition, grid: Grid): Promise<void> {
  const route = routeOf(puzzle);
  const solved = solutionGrid(puzzle, puzzle.solution!);
  const gap = route.findIndex(
    (index) => !isFixedCell(puzzle, index) && !sameCell(grid[index]!, solved[index]!),
  );
  return stroke(puzzle, route.slice(gap - 1));
}

async function saved(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

const railCount = (grid: Grid | undefined) => (grid ?? []).filter(({ kind }) => kind === 'rail').length;

async function report(step: string): Promise<ProgressDocument> {
  const document = await saved();
  const draft = document.dailyDraft;
  log(`[${step}]`);
  log(`   screens: ${stack()}`);
  log(
    `   stored:  dailyDraft=${
      draft
        ? `{date ${draft.date}, rails ${railCount(draft.grid)}, startedAt ${new Date(draft.startedAtMs).toLocaleTimeString('en-GB')}}`
        : 'null'
    } completedDaily=${JSON.stringify(Object.keys(document.completedDaily))}`,
  );
  return document;
}

/** What the menu's daily button says about today. */
const menuStatus = () =>
  (query(text('dailyPuzzle'))!.props as { accessibilityHint?: string }).accessibilityHint;

const timer = () =>
  within(top()).getByLabelText(/^Temps écoulé/).props.accessibilityLabel as string;

function puzzleOf(date: string): PuzzleDefinition {
  return getPuzzleById(getDailySelectionForDate(date).puzzleId)!;
}

/** Up to yesterday's board on screen again, with today's draft stored. */
async function playBothDays(): Promise<{ yesterdayGrid: Grid; today: ProgressDocument }> {
  await launch(); // first launch ever: the tutorial opens by itself
  await tap('tutorialSkipAccessibility');
  await tap('dailyPuzzle');
  await closeGroundIntros();
  await drawHalf(puzzleOf(DAY_1));
  const yesterdayGrid = (await report('23:50 half of day 1 drawn')).dailyDraft!.grid;
  await tutorialToMenu();
  await pass(new Date(2026, 10, 3, 0, 5).getTime() - Date.now());
  await tap('dailyPuzzle');
  await closeGroundIntros();
  await drawHalf(puzzleOf(DAY_2));
  await pass(5 * 60 * 1000);
  const today = await report('after midnight, half of day 2 drawn');
  expect(today.dailyDraft?.date).toBe(DAY_2);
  await back();
  log(`   menu says about day 2: ${menuStatus()}`);
  expect(menuStatus()).toBe(text('inProgress'));
  await back();
  await back();
  expect(routes()[routes().length - 1]!.params).toMatchObject({ mode: 'daily', date: DAY_1 });
  return { yesterdayGrid, today };
}

beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date(2026, 10, 2, 23, 50),
    doNotFake: ['nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('network is off in this test');
  }) as unknown as typeof fetch;
  await AsyncStorage.clear();
});

afterEach(() => {
  cleanup();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  jest.useRealTimers();
});

it('control: going back to the old board without finishing it keeps the draft of today', async () => {
  const { today } = await playBothDays();
  const after = await report('back on day 1, nothing drawn');
  expect(after.dailyDraft).toEqual(today.dailyDraft);
});

it('MC-3: finishing the old board keeps the draft of today', async () => {
  const { yesterdayGrid, today } = await playBothDays();
  await drawRest(puzzleOf(DAY_1), yesterdayGrid);
  const after = await report('day 1 finished in one stroke');
  expect(after.completedDaily).toHaveProperty(DAY_1);

  // The player restarts the app and opens today's puzzle again.
  screen.unmount();
  await launch();
  const status = menuStatus();
  await tap('dailyPuzzle');
  await closeGroundIntros();
  const shownTimer = timer();
  const later = await report('app restarted, day 2 opened again');
  log(`   menu says about day 2: ${status}; board opens at "${shownTimer}"`);
  log(`   expected dailyDraft: ${today.dailyDraft!.date}, rails ${railCount(today.dailyDraft!.grid)}`);
  const brief = ({ dailyDraft: draft }: ProgressDocument) =>
    draft && { date: draft.date, rails: railCount(draft.grid), startedAtMs: draft.startedAtMs };
  expect({ status, draft: brief(later) }).toEqual({
    status: text('inProgress'),
    draft: brief(today),
  });
  expect(later.dailyDraft).toEqual(today.dailyDraft);
});
