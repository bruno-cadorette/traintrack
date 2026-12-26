/**
 * MC-1: a game screen left in the navigation stack overwrites the newer draft of its mode.
 *
 * Level 0 (black box). The real <App /> is mounted (real React Navigation, ProgressProvider,
 * useGame, storage code) on the project's own jest.setup.js mocks, from EMPTY storage.
 * Every step is a button press, a finger stroke on the board, or Android's Back.
 * Nothing in src/ is patched, no state is injected, no timing is altered.
 *
 * Observed: what AsyncStorage holds, and what the player sees after the app is started again.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { Alert, DeviceEventEmitter } from 'react-native';

import App from '../App';
import { DEFAULT_LANGUAGE, t, TranslationKey } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { getPuzzleById } from '../src/content/puzzles';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

type Node = ReturnType<typeof render>['UNSAFE_root'];
const label = (key: TranslationKey) => t(DEFAULT_LANGUAGE, key);
const say = (text: string) => process.stdout.write(`    ${text}\n`);

let screen: ReturnType<typeof render>;

async function settle() {
  for (let round = 0; round < 8; round += 1) {
    await act(async () => {
      await Promise.resolve();
      jest.advanceTimersByTime(5);
    });
  }
}

async function startApp() {
  screen = render(<App />);
  act(() => {
    // First layout pass of the native SafeAreaProvider.
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await settle();
}

/** The player closes the app and starts it again later: only AsyncStorage survives. */
async function restartApp() {
  screen.unmount();
  await settle();
  await startApp();
}

const routes = () => navigationRef.getRootState()!.routes;
const stackNames = () =>
  routes()
    .map(({ name, params }) => (name === 'Game' ? `Game(${(params as { date?: string; puzzleId: string }).date ?? (params as { puzzleId: string }).puzzleId})` : name))
    .join(' > ');

/** The screen the player sees: the top of the stack. */
function top(): Node {
  const { key } = routes()[routes().length - 1]!;
  return screen.UNSAFE_root.findAll(({ props }: Node) => (props as { screenId?: string }).screenId === key)[0]!;
}

function find(text: string | RegExp): Node | undefined {
  const view = within(top());
  return [...view.queryAllByLabelText(text), ...view.queryAllByText(text)][0];
}

async function tap(target: TranslationKey | RegExp) {
  const text = target instanceof RegExp ? target : label(target);
  const node = find(text);
  if (!node) {
    throw new Error(`nothing on screen reads ${String(text)} (stack: ${stackNames()})`);
  }
  act(() => {
    fireEvent.press(node);
  });
  await settle();
}

async function androidBack() {
  act(() => {
    DeviceEventEmitter.emit('hardwareBackPress');
  });
  await settle();
}

async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 500) {
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
  }
  await settle();
}

const puzzleOnTop = () =>
  getPuzzleById((routes()[routes().length - 1]!.params as { puzzleId: string }).puzzleId)!;

function cells(): { node: Node; index: number; size: number }[] {
  const seen = new Map<number, { node: Node; index: number; size: number }>();
  top()
    .findAll(({ props }: Node) => {
      const { index, onDragStart } = props as { index?: number; onDragStart?: unknown };
      return typeof index === 'number' && typeof onDragStart === 'function';
    })
    .forEach((node: Node) => {
      const { index, size } = node.props as { index: number; size: number };
      if (!seen.has(index)) {
        seen.set(index, { node, index, size });
      }
    });
  return [...seen.values()];
}

/** One stroke of the finger along the first `share` of the route. */
async function draw(share: number) {
  const puzzle = puzzleOnTop();
  const route = puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);
  const stroke = route.slice(0, Math.max(2, Math.round(route.length * share)));
  const first = cells().find(({ index }) => index === stroke[0])!;
  const at = (index: number) => ({
    pageX: ((index % puzzle.columns) + 0.5) * first.size,
    pageY: (Math.floor(index / puzzle.columns) + 0.5) * first.size,
  });
  const button = within(first.node).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  act(() => {
    fireEvent(button, 'pressIn', {
      nativeEvent: { ...at(stroke[0]!), locationX: first.size / 2, locationY: first.size / 2 },
    });
  });
  for (const index of stroke.slice(1)) {
    act(() => {
      fireEvent(button, 'touchMove', { nativeEvent: at(index) });
    });
  }
  act(() => {
    fireEvent(button, 'touchEnd', { nativeEvent: at(stroke[stroke.length - 1]!) });
  });
  await settle();
}

/** A tap on the first cell the player has not touched. */
async function tapOneFreeCell() {
  const free = cells().find(({ node }) => (node.props as { cell: { kind: string } }).cell.kind === 'unknown')!;
  act(() => {
    fireEvent.press(within(free.node).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!);
  });
  await settle();
}

type Cell = { kind: string } | undefined;
/** Cells filled in by the player (the fixed ones of the puzzle do not count). */
function playerCells(puzzleId: string, grid: readonly Cell[]): number {
  const puzzle = getPuzzleById(puzzleId)!;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { isFixedCell } = require('../src/game/rules') as typeof import('../src/game/rules');
  return grid.filter((cell, index) => cell && cell.kind !== 'unknown' && !isFixedCell(puzzle, index)).length;
}
const shown = () =>
  playerCells(
    puzzleOnTop().id,
    cells().sort((a, b) => a.index - b.index).map(({ node }) => (node.props as { cell: Cell }).cell),
  );

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}
const describeDraft = (draft: { puzzleId: string; grid: readonly Cell[] } | null) =>
  draft ? `${draft.puzzleId}, ${playerCells(draft.puzzleId, draft.grid)} player cells` : 'none';

/** Closes the "new ground" cards the game shows the first time. */
async function closeGroundCards() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { TerrainIntroDialog } = require('../src/game/components/TerrainIntro');
  for (let count = 0; count < 5; count += 1) {
    const dialog = top().findAllByType(TerrainIntroDialog)[0];
    if (!dialog || !(dialog.props as { terrain: unknown }).terrain) {
      return;
    }
    act(() => {
      (dialog.props as { onClose: () => void }).onClose();
    });
    await settle();
  }
}

async function solve() {
  await draw(1);
  await pass(12000); // the train runs over the finished track, then the result shows
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 4, 10, 0, 0) });
  await AsyncStorage.clear();
  // Offline: the leaderboard gets no answer, and no request leaves this machine.
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  jest.spyOn(Alert, 'alert');
  await startApp();
  expect(stackNames()).toBe('Home > Tutorial'); // first launch opens the tutorial
  await androidBack();
  expect(stackNames()).toBe('Home');
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it('counterexample: weekly board left under a menu replaces the newer grid of the same board', async () => {
  await tap('weeklyChallenge');
  await closeGroundCards();
  say(`open the weekly board, leave it untouched          ${stackNames()}`);

  await tap('help');
  await tap('tutorialReplay');
  for (let step = 0; step < 200 && !find(label('tutorialFinished')); step += 1) {
    if (find(label('tutorialNextStep'))) {
      await tap('tutorialNextStep');
    } else if (top().findAll(({ props }: Node) => (props as { testID?: string }).testID === 'train-run').length > 0) {
      await pass(9000);
    } else {
      await tap('hint');
    }
  }
  await tap('backToMenu');
  say(`Help > Replay the tutorial, finish it, Back to menu  ${stackNames()}`);

  await tap('weeklyChallenge');
  await draw(0.7);
  const newer = shown();
  say(`weekly board again, draw 70 % of the route           ${stackNames()}`);
  say(`  stored weekly draft: ${describeDraft((await stored()).weeklyDraft)}`);
  expect(playerCells((await stored()).weeklyDraft!.puzzleId, (await stored()).weeklyDraft!.grid)).toBe(newer);

  await tap('previousScreen');
  await androidBack();
  await androidBack();
  say(`Back, Back, Back                                     ${stackNames()}`);
  say(`  the old screen shows ${shown()} player cells`);
  await tapOneFreeCell();
  say(`one tap on a cell`);
  say(`  stored weekly draft: ${describeDraft((await stored()).weeklyDraft)}`);

  await restartApp();
  await tap('weeklyChallenge');
  say(`app restarted, weekly board opened: ${shown()} player cells on screen (were ${newer})`);
  expect(Alert.alert).not.toHaveBeenCalled();
  expect({ cellsAfterRestart: shown() }).toEqual({ cellsAfterRestart: newer });
});

describe('archive: another day', () => {
  /** Only on-screen buttons. Returns the player's cells on the newer board (Nov 2). */
  async function playTwoDays(): Promise<number> {
    await tap('archiveTitle');
    await tap(/^2026-11-03 : /);
    await closeGroundCards();
    await solve();
    await tap('backToArchive');
    say(`Archive, solve Nov 3, "Back to the archive"          ${stackNames()}`);
    await tap(/^2026-11-02 : /);
    await closeGroundCards();
    await draw(0.7);
    const newer = shown();
    say(`open Nov 2, draw 70 % of the route                   ${stackNames()}`);
    say(`  stored archive draft: ${describeDraft((await stored()).archiveDraft)}`);
    await tap('previousScreen');
    await tap('backToMenu'); // the archive's own back arrow, labelled "Back to menu"
    say(`back arrow, then the archive's "Back to menu" arrow  ${stackNames()}`);
    return newer;
  }

  async function reopenNov2(): Promise<number> {
    await restartApp();
    await tap('archiveTitle');
    await tap(/^2026-11-02 : /);
    return shown();
  }

  it('one Undo on the solved Nov 3 screen erases the Nov 2 draft', async () => {
    const newer = await playTwoDays();
    await tap('undo');
    const { archiveDraft, archiveBestTimes } = await stored();
    say(`Undo on the screen that came up`);
    say(`  stored archive draft: ${describeDraft(archiveDraft)}`);
    say(`  (draft day ${archiveDraft?.date}; that day is already completed: ${archiveBestTimes['2026-11-03'] !== undefined})`);
    const after = await reopenNov2();
    say(`app restarted, Nov 2 opened: ${after} player cells on screen (were ${newer})`);
    expect(Alert.alert).not.toHaveBeenCalled();
    expect({ cellsAfterRestart: after }).toEqual({ cellsAfterRestart: newer });
  });

  it('control: the same path without that Undo keeps the Nov 2 draft', async () => {
    const newer = await playTwoDays();
    const after = await reopenNov2();
    say(`no move; app restarted, Nov 2 opened: ${after} player cells on screen (were ${newer})`);
    expect({ cellsAfterRestart: after }).toEqual({ cellsAfterRestart: newer });
  });
});

it('free play: one Undo on the previous solved trip loses the trip under way, board included', async () => {
  await tap('freePlayTitle');
  await tap('freePlayStart');
  await closeGroundCards();
  const solved = puzzleOnTop().id;
  await solve();
  await tap('freePlayChangeSettings');
  say(`free trip ${solved} solved, "Change settings"   ${stackNames()}`);
  await tap('freePlayStart');
  await closeGroundCards();
  await draw(0.7);
  const underWay = puzzleOnTop().id;
  say(`new trip, draw 70 %; stored free draft: ${describeDraft((await stored()).freeDraft)}`);
  await tap('previousScreen');
  await tap('backToMenu');
  say(`back arrow, then "Back to menu" arrow                ${stackNames()}`);
  await tap('undo');
  say(`Undo; stored free draft: ${describeDraft((await stored()).freeDraft)}`);
  const raw = (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
  say(`the save still mentions ${underWay}: ${raw.includes(underWay)}`);
  expect((await stored()).freeDraft?.puzzleId).toBe(underWay);
});

it('Inferno: one Undo on the cleared level 1 erases the level 2 draft', async () => {
  await tap('hellTitle');
  await solve();
  await tap('backToMenu');
  say(`Inferno level 1 cleared, "Back to menu"              ${stackNames()}`);
  await tap('hellTitle');
  await draw(0.7);
  say(`level 2, draw 70 %; stored Inferno draft: ${describeDraft((await stored()).hellDraft)}`);
  await tap('previousScreen');
  await androidBack();
  say(`back arrow, Android Back                             ${stackNames()}`);
  await tap('undo');
  say(`Undo; stored Inferno draft: ${describeDraft((await stored()).hellDraft)}`);
  expect((await stored()).hellDraft?.puzzleId).toBe('hell-2');
});
