/**
 * MC-2: replaying yesterday's daily from its summary erases today's draft.
 *
 * Level 0 (black box). The real <App /> runs from an empty phone: real React
 * Navigation, ProgressProvider, useGame, screens and storage code. The player
 * only presses buttons and Android's back key, and the clock runs forward.
 * Nothing is injected into the save, the navigation state or the source.
 * Mocks: the project's own jest.setup.js (AsyncStorage's official in-memory
 * mock, sound, GL, notifications) and a fetch that always fails.
 *
 * Run it with test_bugMC-2_run.sh, which places it in <checkout>/tests/.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { DeviceEventEmitter } from 'react-native';

import App from '../App';
import { t, TranslationKey } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { getPuzzleById } from '../src/content/puzzles';
import { createInitialGrid } from '../src/game/rules';
import { Grid } from '../src/game/types';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

const DAY1 = '2026-11-02';
const DAY2 = '2026-11-03';
const MINUTE = 60_000;

type Screen = ReturnType<typeof render>;
let screen: Screen;

const log = (line: string) => process.stdout.write(`${line}\n`);
const clock = () => new Date().toTimeString().slice(0, 8);

async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 1000) {
    await act(async () => {
      jest.advanceTimersByTime(Math.min(left, 1000));
    });
  }
}

async function launch() {
  screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
}

const routes = () => navigationRef.getRootState()!.routes;
const stack = () =>
  routes()
    .map(({ name, params }) => {
      const { mode, date } = (params ?? {}) as { mode?: string; date?: string };
      return date ? `${name}(${mode ? `${mode} ` : ''}${date})` : name;
    })
    .join(' > ');

/** The screen the player sees: the top route of the native stack. */
function top() {
  const { key } = routes()[routes().length - 1]!;
  return within(
    screen.UNSAFE_root.findAll(
      ({ props }) => (props as { screenId?: string }).screenId === key,
    )[0]!,
  );
}

async function tap(key: TranslationKey) {
  const label = t('fr', key);
  const target = [...top().queryAllByLabelText(label), ...top().queryAllByText(label)][0];
  if (!target) {
    throw new Error(`nothing on screen reads "${label}" (${stack()})`);
  }
  await act(async () => {
    fireEvent.press(target);
  });
  await pass(1000);
}

async function systemBack() {
  await act(async () => {
    DeviceEventEmitter.emit('hardwareBackPress');
  });
  await pass(1000);
}

const shows = (key: TranslationKey) => top().queryAllByText(t('fr', key)).length > 0;

/** What the phone's storage holds, read back through AsyncStorage. */
async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

function laid(date: string, grid: Grid | undefined): number {
  const initial = createInitialGrid(getPuzzleById(`daily-${date}`)!);
  return (grid ?? initial).filter((cell, i) => JSON.stringify(cell) !== JSON.stringify(initial[i])).length;
}

const show = (draft: ProgressDocument['dailyDraft']) =>
  draft
    ? `{ date: ${draft.date}, cells played: ${laid(draft.date, draft.grid)}, started: ${new Date(draft.startedAtMs)
        .toTimeString()
        .slice(0, 8)} }`
    : 'null';

/** Cells the player sees changed on the open board, from the accessibility labels. */
function cellsOnScreen(date: string): number {
  const puzzle = getPuzzleById(`daily-${date}`)!;
  const unknown = t('fr', 'cellUnknown');
  const labels = top()
    .queryAllByLabelText(/^Rangée \d+, Colonne \d+|^Ligne \d+, colonne \d+/i)
    .map(({ props }) => String((props as { accessibilityLabel: string }).accessibilityLabel));
  const untouched = labels.filter((label) => label.includes(unknown)).length;
  const open = createInitialGrid(puzzle).filter(({ kind }) => kind === 'unknown').length;
  expect(labels.length).toBeGreaterThanOrEqual(puzzle.rows * puzzle.columns);
  return open - untouched;
}

const timerOnScreen = () =>
  top()
    .getAllByText(/^\d\d:\d\d(:\d\d)?$/)
    .map(({ props }) => String((props as { children: unknown }).children))[0];

async function step(label: string) {
  log(`[${clock()}] ${label}`);
  log(`           stack: ${stack()}`);
  log(`           stored dailyDraft: ${show((await stored()).dailyDraft)}`);
}

/** Evening of day 1 to the summary of day 1 shown again on day 2, with a day 2 board under way. */
async function playUntilOldSummary() {
  await launch();
  expect(stack()).toBe('Home > Tutorial'); // first launch ever
  await systemBack();
  await tap('dailyPuzzle');
  expect(stack()).toBe(`Home > Game(daily ${DAY1})`);
  for (let hints = 0; hints < 200 && routes()[1]?.name === 'Game'; hints += 1) {
    const { completedDaily } = await stored();
    if (completedDaily[DAY1]) {
      await pass(10_000); // the train runs over the finished track
    } else {
      await tap('hint');
    }
  }
  await step('day 1 solved, its summary shows');
  expect(stack()).toBe(`Home > DailySummary(${DAY1})`);

  await tap('menu');
  await step('pressed "Menu"');
  expect(stack()).toBe(`Home > DailySummary(${DAY1}) > Home`);

  await pass(new Date(2026, 10, 3, 0, 5).getTime() - Date.now());
  await tap('dailyPuzzle');
  expect(stack()).toBe(`Home > DailySummary(${DAY1}) > Home > Game(daily ${DAY2})`);
  for (let hints = 0; hints < 8; hints += 1) {
    await tap('hint');
    await pass(20_000);
  }
  await step('after midnight: played 8 moves of day 2');
  const before = (await stored()).dailyDraft!;
  expect(before.date).toBe(DAY2);
  expect(laid(DAY2, before.grid)).toBeGreaterThan(0);

  await systemBack();
  expect(shows('inProgress')).toBe(true);
  await step('Back: menu says "En cours" for today');
  await systemBack();
  expect(stack()).toBe(`Home > DailySummary(${DAY1})`);
  expect((await stored()).dailyDraft).toEqual(before);
  await step('Back again: the summary of day 1 shows, today still saved');
  return before;
}

beforeEach(async () => {
  await AsyncStorage.clear();
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  jest.useFakeTimers({ now: new Date(2026, 10, 2, 23, 40) });
});

afterEach(() => {
  cleanup();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  jest.useRealTimers();
});

it('MC-2: Replay on the summary of day 1 erases the board of day 2', async () => {
  const before = await playUntilOldSummary();

  await tap('replay');
  expect(stack()).toBe(`Home > Game(daily ${DAY1})`);
  await step('pressed "Rejouer"; no move made');
  expect((await stored()).dailyDraft).toBeNull();
  expect((await stored()).completedDaily[DAY2]).toBeUndefined();

  // Is it repaired later? Leave the replay untouched and wait.
  await systemBack();
  await pass(10 * MINUTE);
  await step('Back to the menu, 10 minutes later');
  expect(stack()).toBe('Home');
  expect(shows('inProgress')).toBe(false);
  log(`           menu says "En cours": ${shows('inProgress')}`);

  // The next process reads the same save.
  screen.unmount();
  await launch();
  await tap('dailyPuzzle');
  expect(stack()).toBe(`Home > Game(daily ${DAY2})`);
  const cells = cellsOnScreen(DAY2);
  const timer = timerOnScreen();
  await step('app restarted, today\'s puzzle opened');
  log(`           board on screen: ${cells} cells played (had ${laid(DAY2, before.grid)}), timer ${timer}`);
  expect(cells).toBe(0);
  expect(timer).toBe('00:01');
  log('BUG TRIGGERED: today\'s board and start time are gone for good');
});

it('control: the same walk without pressing Replay keeps the board of day 2', async () => {
  const before = await playUntilOldSummary();

  await systemBack();
  await pass(10 * MINUTE);
  expect(stack()).toBe('Home');
  screen.unmount();
  await launch();
  await tap('dailyPuzzle');
  const cells = cellsOnScreen(DAY2);
  await step('app restarted, today\'s puzzle opened');
  log(`           board on screen: ${cells} cells played (had ${laid(DAY2, before.grid)}), timer ${timerOnScreen()}`);
  expect((await stored()).dailyDraft).toEqual(before);
  expect(cells).toBe(laid(DAY2, before.grid));
  log('CONTROL OK: board and start time restored');
});
