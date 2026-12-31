/*
 * CR-3: a save imported from inside a board that is already won.
 *
 * Level 0: the whole app (`<App />`) with its real navigation, provider,
 * storage queue, game hook, board and settings dialog. The player only presses
 * the app's own buttons and pastes a code made by the app's own export.
 * Stand-ins: the project's own native mocks (jest.setup.js), fake time, a fetch
 * that is always offline, and the system alert, whose button the test presses.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, AlertButton, Modal } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { getDailyPuzzleId } from '../src/content/daily';
import { getHellPuzzleId } from '../src/content/hell';
import { getWeeklySelection } from '../src/content/weekly';
import { createGameState } from '../src/game/reducer';
import { getPuzzleById } from '../src/content/puzzles';
import { TERRAINS } from '../src/game/types';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { exportSaveCode } from '../src/storage/saveCode';

jest.setTimeout(120_000);

const alert = jest.spyOn(Alert, 'alert');
const originalFetch = globalThis.fetch;
const log = (line: string) => process.stdout.write(`[CR-3] ${line}\n`);

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function go(action: () => void) {
  act(action);
  await pass(1000);
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

type Screen = ReturnType<typeof render>;

async function start(): Promise<Screen> {
  const screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
  return screen;
}

function emptySave(): ProgressDocument {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  return progress;
}

/** Wins the open board with the "Indice" button, one real press after the other. */
async function winWithHints(screen: Screen, won: (document: ProgressDocument) => boolean) {
  for (let press = 1; press <= 400; press += 1) {
    fireEvent.press(screen.getByRole('button', { name: 'Indice' }));
    await pass(500);
    if (won(await stored())) {
      return press;
    }
  }
  throw new Error('the board was not won');
}

/** Android's back button, or Escape on the web: the result goes, the won board stays. */
async function closeResult(screen: Screen) {
  await pass(8000);
  const open = screen.UNSAFE_getAllByType(Modal).filter(({ props }) => props.visible);
  expect(open).toHaveLength(1);
  expect(screen.getByText('Chemin terminé')).toBeTruthy();
  await go(() => fireEvent(open[0]!, 'requestClose'));
  expect(screen.queryByText('Chemin terminé')).toBeNull();
}

/** Settings button of the screen in front, then Importer, paste, confirm. */
async function importFromSettings(screen: Screen, code: string) {
  const buttons = screen.getAllByRole('button', { name: 'Configuration' });
  await go(() => fireEvent.press(buttons[buttons.length - 1]!));
  fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
  fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
  fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
  const [, , answers] = alert.mock.lastCall!;
  await act(async () => {
    (answers as AlertButton[]).find(({ text }) => text === 'Remplacer')!.onPress!();
    await jest.advanceTimersByTimeAsync(0);
  });
  await pass(1000);
}

/**
 * The save without what may rightly change after an import: the day's ticket
 * count, the online id, the achievements announced, and the empty draft that
 * holds the start time of an archive game that is open again.
 */
function played(document: ProgressDocument) {
  const { playerId, ticketDay, ticketHistory, seenAchievements, ...rest } = document;
  return { ...rest, archiveDraft: rest.archiveDraft?.untouched ? null : rest.archiveDraft };
}

const level = CAMPAIGN_PUZZLE_IDS[0]!;
const weekly = getWeeklySelection(new Date(2026, 10, 6, 12));
const ARCHIVE_DATE = '2026-10-20';
const archiveId = getDailyPuzzleId(ARCHIVE_DATE);
const hellId = getHellPuzzleId(1);
const FREE_ID = 'free-6x6-t-k3f9a2';

type Case = {
  name: string;
  params: { mode: string; puzzleId: string; date?: string };
  won: (document: ProgressDocument) => boolean;
  show: (document: ProgressDocument) => string;
};

const CASES: Case[] = [
  {
    name: 'campaign level 1',
    params: { mode: 'campaign', puzzleId: level },
    won: (d) => d.completedCampaignIds.includes(level),
    show: (d) =>
      `completed=${JSON.stringify(d.completedCampaignIds)} stars=${JSON.stringify(d.campaignStars)}`,
  },
  {
    name: 'weekly challenge',
    params: { mode: 'weekly', puzzleId: weekly.puzzleId, date: weekly.week },
    won: (d) => d.weeklyBestTimes[weekly.week] !== undefined,
    show: (d) => `weeklyBestTimes=${JSON.stringify(d.weeklyBestTimes)}`,
  },
  {
    name: 'archive daily',
    params: { mode: 'archive', puzzleId: archiveId, date: ARCHIVE_DATE },
    won: (d) => d.archiveBestTimes[ARCHIVE_DATE] !== undefined,
    show: (d) => `archiveBestTimes=${JSON.stringify(d.archiveBestTimes)}`,
  },
  {
    name: 'Inferno level 1',
    params: { mode: 'hell', puzzleId: hellId },
    won: (d) => d.hellCleared === 1,
    show: (d) => `hellCleared=${d.hellCleared}`,
  },
  {
    name: 'free board',
    params: { mode: 'free', puzzleId: FREE_ID },
    won: (d) => d.freeLastSolvedId === FREE_ID,
    show: (d) => `freeSolves=${JSON.stringify(d.freeSolves)}`,
  },
];

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  alert.mockReset();
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(emptySave()));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

describe('importing an empty save', () => {
  it.each(CASES)('$name: from the won board', async ({ name, params, won, show }) => {
    const imported = emptySave();
    const screen = await start();
    await go(() => navigationRef.navigate('Game', params as never));
    await winWithHints(screen, won);
    await closeResult(screen);
    const before = await stored();
    await importFromSettings(screen, exportSaveCode(imported));
    const after = await stored();
    log(`${name}, import from the won board`);
    log(`    save before the import : ${show(before)}`);
    log(`    imported save          : ${show(imported)} tickets=${getEarnedTickets(imported)}`);
    log(`    stored after the import: ${show(after)} tickets=${getEarnedTickets(after)}`);
    screen.unmount();
    expect(played(after)).toEqual(played(imported));
  });

  it.each(CASES)('$name: CONTROL, after leaving the won board', async ({ name, params, won, show }) => {
    const imported = emptySave();
    const screen = await start();
    await go(() => navigationRef.navigate('Game', params as never));
    await winWithHints(screen, won);
    await closeResult(screen);
    await go(() => navigationRef.goBack());
    await importFromSettings(screen, exportSaveCode(imported));
    const after = await stored();
    log(`${name}, CONTROL: import from Home after leaving the won board`);
    log(`    stored after the import: ${show(after)} tickets=${getEarnedTickets(after)}`);
    screen.unmount();
    expect(played(after)).toEqual(played(imported));
  });
});

describe('importing a save with the same level under way', () => {
  /** Half an hour on level 1, with a hint used and two cells marked. */
  function saveUnderWay(): ProgressDocument {
    const imported = emptySave();
    const grid = [...createGameState(getPuzzleById(level)!).grid];
    let marks = 0;
    imported.campaignDrafts[level] = {
      puzzleId: level,
      grid: grid.map((cell) =>
        cell.kind === 'unknown' && marks++ < 2 ? { kind: 'uncertain' as const } : cell,
      ),
      elapsedMs: 30 * 60_000,
      hintUsed: true,
    };
    return imported;
  }

  it('keeps the draft, and records the next win and moves', async () => {
    const imported = saveUnderWay();
    const screen = await start();
    await go(() =>
      navigationRef.navigate('Game', { mode: 'campaign', puzzleId: level } as never),
    );
    await winWithHints(screen, CASES[0]!.won);
    await closeResult(screen);
    await importFromSettings(screen, exportSaveCode(imported));
    const after = await stored();
    log('campaign level 1, imported save has it under way (30 min, hint used)');
    log(`    draft in the imported save     : ${Boolean(imported.campaignDrafts[level])}`);
    log(`    draft stored after the import  : ${Boolean(after.campaignDrafts[level])}`);
    log(`    stored after the import        : ${CASES[0]!.show(after)}`);
    await go(() => fireEvent.press(screen.getByRole('button', { name: 'Fermer les paramètres' })));
    fireEvent.press(screen.getByRole('button', { name: 'Indice' }));
    await pass(1000);
    const moved = await stored();
    log(`    draft stored after one more move: ${Boolean(moved.campaignDrafts[level])}`);
    screen.unmount();
    await pass(1000);
    const again = await start();
    const relaunched = await stored();
    log(`    after an app restart           : ${CASES[0]!.show(relaunched)} draft=${Boolean(relaunched.campaignDrafts[level])}`);
    again.unmount();
    expect(played(after)).toEqual(played(imported));
  });

  it('CONTROL: import from the same board, not won yet', async () => {
    const imported = saveUnderWay();
    const screen = await start();
    await go(() =>
      navigationRef.navigate('Game', { mode: 'campaign', puzzleId: level } as never),
    );
    fireEvent.press(screen.getByRole('button', { name: 'Indice' }));
    await pass(1000);
    await importFromSettings(screen, exportSaveCode(imported));
    const after = await stored();
    log('campaign level 1, CONTROL: import from the board before it is won');
    log(`    stored after the import: ${CASES[0]!.show(after)} draft=${Boolean(after.campaignDrafts[level])}`);
    screen.unmount();
    expect(played(after)).toEqual(played(imported));
  });
});

describe('what else the import changes', () => {
  /** The local leaderboard stub: no record yet, then keeps what is sent. */
  function stubServer(): Record<string, unknown>[] {
    const sent: Record<string, unknown>[] = [];
    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (!String(url).startsWith('http://127.0.0.1:18090')) {
        throw new Error(`unexpected server ${url}`);
      }
      if ((init?.method ?? 'GET') === 'GET') {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      sent.push(JSON.parse(String(init!.body)) as Record<string, unknown>);
      return { ok: true, status: 200, json: async () => ({}) };
    }) as never;
    return sent;
  }

  it.each([
    { from: 'the won board', leave: false },
    { from: 'Home (CONTROL)', leave: true },
  ])('named save: totals sent to the leaderboard, import from $from', async ({ from, leave }) => {
    const sent = stubServer();
    const imported = emptySave();
    imported.settings.playerName = 'Zoe';
    imported.playerId = 'importedplayer0000000001';
    const screen = await start();
    await go(() => navigationRef.navigate('Game', CASES[0]!.params as never));
    await winWithHints(screen, CASES[0]!.won);
    await closeResult(screen);
    if (leave) {
      await go(() => navigationRef.goBack());
    }
    await importFromSettings(screen, exportSaveCode(imported));
    await pass(10_000);
    const last = sent[sent.length - 1]!;
    log(`named save with no win, imported from ${from}`);
    log(`    sent: name=${last.name} stars=${last.stars} levels=${last.levels} tickets=${last.tickets}`);
    screen.unmount();
    expect(last).toMatchObject({ name: 'Zoe', stars: 0, levels: 0, tickets: 0 });
  });

  it.each([
    { from: 'an open game', inGame: true },
    { from: 'Home (CONTROL)', inGame: false },
  ])('OBSERVATION, typed name never blurred, import from $from', async ({ from, inGame }) => {
    const imported = emptySave();
    imported.settings.playerName = 'Zoe';
    const screen = await start();
    if (inGame) {
      await go(() => navigationRef.navigate('Game', CASES[0]!.params as never));
    }
    const buttons = screen.getAllByRole('button', { name: 'Configuration' });
    await go(() => fireEvent.press(buttons[buttons.length - 1]!));
    fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
    fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), exportSaveCode(imported));
    // Typed after the code was pasted; no blur event before the import.
    fireEvent.changeText(screen.getByLabelText('Ton nom'), 'Typed');
    fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
    const [, , answers] = alert.mock.lastCall!;
    await act(async () => {
      (answers as AlertButton[]).find(({ text }) => text === 'Remplacer')!.onPress!();
      await jest.advanceTimersByTimeAsync(0);
    });
    await pass(1000);
    const after = await stored();
    log(`typed name without blur, import from ${from}: stored name=${after.settings.playerName}`);
    screen.unmount();
    // Separate observation, logged only: whether a phone can skip the blur is not shown here.
  });
});
