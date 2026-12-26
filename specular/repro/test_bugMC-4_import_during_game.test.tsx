/**
 * MC-4: importing a save code does not end the game that is open, and the next
 * moves write that old game into the imported save.
 *
 * Level 0: the real <App /> (App.tsx), driven only by taps, strokes and pasted
 * text. No source change, no state injection, no timing help. Every save used
 * here is a stored document or a code made by the app's own exportSaveCode.
 * The project's own jest.setup.js replaces the native modules (AsyncStorage is
 * the official in-memory mock); Alert.alert is the operating system's dialog.
 *
 * Run with repro/test_bugMC-4_run.sh, which copies this file into <checkout>/tests/.
 *
 * Each scenario states what a correct import gives ("the imported save plus only
 * later actions"), and is paired with a control that does the same thing but
 * leaves the game and opens it again before the next move.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { Alert, AlertButton, Dimensions } from 'react-native';

import App from '../App';
import { t, TranslationKey, TranslationValues } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { buildCampaignMapLayout } from '../src/components/CampaignMap';
import { CAMPAIGN_LEVELS } from '../src/content/campaignLevels';
import { getDailyPuzzleId } from '../src/content/daily';
import { getPuzzleById } from '../src/content/puzzles';
import { drawPathGrid } from '../src/game/reducer';
import { createInitialGrid, isFixedCell } from '../src/game/rules';
import { Grid, PuzzleDefinition, TERRAINS } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { exportSaveCode } from '../src/storage/saveCode';

type Screen = ReturnType<typeof render>;
type Node = Screen['UNSAFE_root'];

const TODAY = '2026-11-02';
const MIN = 60_000;
const realImmediate = setImmediate;
let screen: Screen;
let alertButtons: AlertButton[] = [];

// --- saves, made the way the game makes them ---------------------------------------------

function save(change: (document: ProgressDocument) => void = () => undefined): ProgressDocument {
  const document: ProgressDocument = {
    ...createEmptyProgress(),
    tutorialSeen: true,
    seenTerrains: [...TERRAINS],
    seenAchievements: null,
    playerId: 'playerplayerplayer000001',
  };
  change(document);
  return document;
}

const routeOf = (puzzle: PuzzleDefinition) =>
  puzzle.solution!.map(({ row, column }) => row * puzzle.columns + column);

/** The board after one stroke along the first `cells` cells of the right route. */
const gridAfter = (puzzle: PuzzleDefinition, cells: number): Grid =>
  drawPathGrid(puzzle, createInitialGrid(puzzle), routeOf(puzzle).slice(0, cells));

/** Cells the player filled in, i.e. everything but blanks and imposed cells. */
const filled = (puzzle: PuzzleDefinition, grid: Grid | undefined) =>
  (grid ?? []).filter((cell, index) => cell.kind !== 'unknown' && !isFixedCell(puzzle, index)).length;

// --- the phone and the player --------------------------------------------------------------

async function settle() {
  for (let round = 0; round < 5; round += 1) {
    await act(async () => {
      await new Promise<void>((resolve) => realImmediate(resolve));
    });
    act(() => {
      jest.advanceTimersByTime(1);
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
  await settle();
}

async function launchWith(document: ProgressDocument) {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
  await launch();
}

async function relaunch() {
  screen.unmount();
  await launch();
}

async function stored(): Promise<ProgressDocument> {
  await settle();
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

const label = (key: TranslationKey, values?: TranslationValues) => t('fr', key, values);

function top(): Node {
  const { routes } = navigationRef.getRootState()!;
  const { key } = routes[routes.length - 1]!;
  return screen.UNSAFE_root.findAll(
    ({ props }: Node) => (props as { screenId?: string }).screenId === key,
  )[0]!;
}

const matches = (text: string | RegExp) => {
  const view = within(top());
  return [...view.queryAllByLabelText(text), ...view.queryAllByText(text)];
};

async function tap(text: string | RegExp) {
  const target = matches(text)[0];
  if (!target) {
    throw new Error(`nothing on screen reads ${String(text)}`);
  }
  act(() => {
    fireEvent.press(target);
  });
  await settle();
}

/** Settings > Import > paste > Import this code > Replace > close, all inside the open game. */
async function importInsideTheGame(document: ProgressDocument) {
  await tap(label('settings'));
  await tap(label('saveImport'));
  const field = matches(label('saveCodeLabel'))[0]!;
  act(() => {
    fireEvent.changeText(field, exportSaveCode(document));
  });
  await settle();
  await tap(label('saveImportRun'));
  act(() => {
    alertButtons.find(({ text }) => text === label('saveImportConfirm'))!.onPress!();
  });
  await settle();
  expect(matches(label('saveImportDone')).length).toBeGreaterThan(0); // "Partie importée !"
  await tap(label('closeSettings'));
}

const back = () => tap(label('previousScreen'));

function cellNode(index: number): Node {
  return top().findAll(({ props }: Node) => {
    const { index: at, onDragStart } = props as { index?: number; onDragStart?: unknown };
    return at === index && typeof onDragStart === 'function';
  })[0]!;
}

/** What the player sees on the board, read from the cells that are drawn. */
const shownGrid = (puzzle: PuzzleDefinition): Grid =>
  createInitialGrid(puzzle).map((_, index) => (cellNode(index).props as { cell: Grid[number] }).cell);

async function tapCell(index: number) {
  const button = within(cellNode(index)).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  act(() => {
    fireEvent.press(button);
  });
  await settle();
}

/** One stroke of the finger over the given cells. */
async function stroke(puzzle: PuzzleDefinition, cells: number[]) {
  const first = cellNode(cells[0]!);
  const size = (first.props as { size: number }).size;
  const button = within(first).UNSAFE_getAllByProps({ accessibilityRole: 'button' })[0]!;
  const at = (index: number) => ({
    pageX: ((index % puzzle.columns) + 0.5) * size,
    pageY: (Math.floor(index / puzzle.columns) + 0.5) * size,
  });
  act(() => {
    fireEvent(button, 'pressIn', {
      nativeEvent: { ...at(cells[0]!), locationX: size / 2, locationY: size / 2 },
    });
  });
  for (const index of cells.slice(1)) {
    act(() => {
      fireEvent(button, 'touchMove', { nativeEvent: at(index) });
    });
  }
  act(() => {
    fireEvent(button, 'touchEnd', { nativeEvent: at(cells[cells.length - 1]!) });
  });
  await settle();
}

const wait = async (ms: number) => {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
  await settle();
};

const report = (title: string, facts: Record<string, unknown>) =>
  process.stdout.write(
    `\n[MC-4] ${title}\n${Object.entries(facts)
      .map(([name, value]) => `         ${name}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
      .join('\n')}\n`,
  );

// The campaign map draws hundreds of shapes; jest's default of 5 s is short on a busy machine.
jest.setTimeout(60_000);

beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date(`${TODAY}T08:00:00`),
    doNotFake: ['hrtime', 'nextTick', 'performance', 'queueMicrotask', 'setImmediate', 'clearImmediate'],
  });
  globalThis.fetch = jest.fn(() => Promise.reject(new Error('no network in this test'))) as never;
  await AsyncStorage.clear();
  jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
    alertButtons = buttons ?? [];
  });
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

// --- 1. the counterexample: daily game open, import, one move ----------------------------------

describe('daily game open, import, one move (counterexample states 6-12)', () => {
  const puzzle = getPuzzleById(getDailyPuzzleId(TODAY))!;
  const route = routeOf(puzzle);
  // The other copy of the game: today's board half done, started 20 minutes ago.
  const imported = save((document) => {
    document.dailyDraft = {
      date: TODAY,
      puzzleId: puzzle.id,
      grid: gridAfter(puzzle, Math.ceil(route.length / 2)),
      startedAtMs: new Date(`${TODAY}T07:40:00`).getTime(),
    };
  });
  const importedCells = filled(puzzle, imported.dailyDraft!.grid);
  const free = route.find((cell) => !isFixedCell(puzzle, cell) && imported.dailyDraft!.grid[cell]!.kind === 'unknown')!;

  it.each([false, true])('reopened before the move: %s', async (reopen) => {
    await launchWith(save());
    await tap(label('dailyPuzzle'));
    await importInsideTheGame(imported);
    expect((await stored()).dailyDraft).toEqual(imported.dailyDraft); // the import itself is right
    if (reopen) {
      await back();
      await tap(label('dailyPuzzle'));
    }
    const shown = filled(puzzle, shownGrid(puzzle));
    await tapCell(free);
    const after = (await stored()).dailyDraft!;

    // Does anything bring the imported board back? Kill the app and open the daily again.
    await relaunch();
    await tap(label('dailyPuzzle'));
    const seenLater = filled(puzzle, shownGrid(puzzle));

    report(`daily draft, ${reopen ? 'CONTROL: game reopened before the move' : 'game left open'}`, {
      'cells filled in the imported draft': importedCells,
      'cells shown after "Partie importée !"': shown,
      'cells stored after one tap (correct: imported + 1)': filled(puzzle, after.grid),
      'stored start time (imported: 07:40)': new Date(after.startedAtMs).toTimeString().slice(0, 5),
      'cells shown after app restart + reopening the daily': seenLater,
    });
    if (reopen) {
      expect(filled(puzzle, after.grid)).toBe(importedCells + 1);
      expect(after.startedAtMs).toBe(imported.dailyDraft!.startedAtMs);
      expect(seenLater).toBe(importedCells + 1);
    } else {
      // BUG: the imported board and its start time are gone for good.
      expect(filled(puzzle, after.grid)).toBe(1);
      expect(after.startedAtMs).not.toBe(imported.dailyDraft!.startedAtMs);
      expect(seenLater).toBe(1);
    }
  });
});

// --- 2. the board is solved after the import ------------------------------------------------------

describe('campaign level finished after the import', () => {
  const puzzle = getPuzzleById(CAMPAIGN_LEVELS[0]!.id)!;
  const route = routeOf(puzzle);
  // The other copy has played this level for 30 minutes and used a hint: worth 1 star when solved.
  const imported = save((document) => {
    document.campaignDrafts = {
      [puzzle.id]: { puzzleId: puzzle.id, grid: gridAfter(puzzle, 2), elapsedMs: 30 * MIN, hintUsed: true },
    };
  });

  it.each([false, true])('reopened before the stroke: %s', async (reopen) => {
    await launchWith(save());
    await tap(label('playCampaign'));
    await tap(/^Niveau 1, /);
    await importInsideTheGame(imported);
    if (reopen) {
      await back();
      await tap(/^Niveau 1, /);
    }
    await stroke(puzzle, route);
    const after = await stored();
    report(`campaign solve, ${reopen ? 'CONTROL: game reopened before the stroke' : 'game left open'}`, {
      'imported draft': '30 min played, hint used',
      'stars recorded (correct: 1)': after.campaignStars[puzzle.id],
      'tickets earned': getEarnedTickets(after),
    });
    expect(after.completedCampaignIds).toEqual([puzzle.id]);
    expect(after.campaignStars[puzzle.id]).toBe(reopen ? 1 : 3);
  });
});

// --- 3. the hint flag of the old game -----------------------------------------------------------------

describe('hint taken before the import, level reset and solved after it', () => {
  const puzzle = getPuzzleById(CAMPAIGN_LEVELS[0]!.id)!;
  const imported = save(); // never opened this level, never took a hint

  it.each([false, true])('reopened before the reset: %s', async (reopen) => {
    await launchWith(save());
    await tap(label('playCampaign'));
    await tap(/^Niveau 1, /);
    await tap(label('hint'));
    await importInsideTheGame(imported);
    expect((await stored()).campaignDrafts).toEqual({});
    if (reopen) {
      await back();
      await tap(/^Niveau 1, /);
      await tapCell(routeOf(puzzle).find((cell) => !isFixedCell(puzzle, cell))!); // something to reset
    }
    await tap(label('settings'));
    await tap(label('resetLevel'));
    act(() => {
      alertButtons.find(({ text }) => text === label('reset'))!.onPress!();
    });
    await settle();
    const draft = (await stored()).campaignDrafts[puzzle.id];
    await stroke(puzzle, routeOf(puzzle));
    const after = await stored();
    report(`hint flag, ${reopen ? 'CONTROL: game reopened before the reset' : 'game left open'}`, {
      'hintUsed in the draft after the reset': draft?.hintUsed ?? false,
      'stars recorded for a fast solve without hint (correct: 3)': after.campaignStars[puzzle.id],
    });
    expect(after.campaignStars[puzzle.id]).toBe(reopen ? 3 : 2);
  });
});

// --- 4. a level of a zone the imported save has not opened -----------------------------------------------

describe('level of zone 2 open, import of a save where zone 2 is locked', () => {
  const zone2 = 51;
  const puzzle = getPuzzleById(CAMPAIGN_LEVELS[zone2 - 1]!.id)!;
  const device = save((document) => {
    document.completedCampaignIds = CAMPAIGN_LEVELS.slice(0, 50).map(({ id }) => id);
  });
  const imported = save((document) => {
    document.completedCampaignIds = CAMPAIGN_LEVELS.slice(0, 3).map(({ id }) => id);
  });
  const free = routeOf(puzzle).find((cell) => !isFixedCell(puzzle, cell))!;

  it.each([true, false])('one move after the import: %s', async (move) => {
    await launchWith(device);
    await tap(label('playCampaign'));
    await tap(new RegExp(`^Niveau ${zone2}, `));
    await importInsideTheGame(imported);
    if (move) {
      await tapCell(free);
    }
    await relaunch();
    await tap(label('playCampaign'));
    // The player scrolls the map to zone 2 and taps level 60, which was never played.
    const { height, width } = Dimensions.get('window');
    const station = buildCampaignMapLayout(CAMPAIGN_LEVELS.length, width).stations[59]!;
    const map = top().findAll(({ type }: Node) => type === ('RCTScrollView' as never))[0]!;
    act(() => {
      fireEvent.scroll(map, { nativeEvent: { contentOffset: { x: 0, y: station.y - height / 2 } } });
    });
    await settle();
    const shown = (matches(/^Niveau 60, /)[0]!.props as { accessibilityLabel: string }).accessibilityLabel;
    await tap(/^Niveau 60, /);
    const { routes } = navigationRef.getRootState()!;
    const opened = routes[routes.length - 1]!.name === 'Game';
    const document = await stored();
    report(`zone lock, ${move ? 'one tap on the open level 51' : 'CONTROL: no move'}`, {
      'levels finished in zone 1 of the imported save (40 needed)': document.completedCampaignIds.length,
      'campaign map after restart says': shown,
      'tapping level 60 opens the game': opened,
    });
    expect(opened).toBe(move);
  });
});

// --- 5. an Inferno level the imported save has not reached ---------------------------------------------------

it('Inferno level 2 finished after importing a save that has cleared none', async () => {
  const puzzle = getPuzzleById('hell-2')!;
  await launchWith(save((document) => {
    document.hellCleared = 1;
  }));
  await tap(label('hellTitle'));
  await importInsideTheGame(save());
  await stroke(puzzle, routeOf(puzzle));
  for (let step = 0; step < 40 && matches(label('hellResult', { tickets: 50 })).length === 0; step += 1) {
    await wait(1000);
  }
  const promised = matches(label('hellResult', { tickets: 50 })).length > 0;
  const after = await stored();
  report('Inferno, game left open', {
    'result dialog says': promised ? label('hellResult', { tickets: 50 }) : '(not shown)',
    'levels cleared in the save': after.hellCleared,
    'tickets earned in the save': getEarnedTickets(after),
  });
  expect(promised).toBe(true);
  expect(after.hellCleared).toBe(0);
  expect(getEarnedTickets(after)).toBe(0);
});
