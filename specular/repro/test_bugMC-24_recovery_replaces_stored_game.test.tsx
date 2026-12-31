/**
 * MC-24: after a failed first read, opening a board replaces the stored game of
 * that board once the save can be read.
 *
 * The whole app (<App />), driven only through its buttons. The stored game is
 * played in the app itself. The one injected fault is at the platform boundary:
 * for a few seconds the phone's storage rejects every call (the model's
 * HydrateReadFail). No state of the app is injected and no source is changed.
 *
 * Run with test_bugMC-24_run.sh, which copies this file into tests/ of a
 * checkout. EXPECT=lost (new version) or EXPECT=kept (previous version).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { getPuzzleById } from '../src/content/puzzles';
import { createInitialGrid } from '../src/game/rules';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  SavedDraft,
  serializeProgress,
} from '../src/storage/progressStorage';

const EXPECT = process.env.EXPECT ?? 'lost';
const T0 = new Date(2026, 10, 6, 12).getTime();
const UNAVAILABLE = /progression locale est indisponible/;
const originalFetch = globalThis.fetch;
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);
const realGet = getItem.getMockImplementation()!;
const realSet = setItem.getMockImplementation()!;

let outage = false;
let log: string[] = [];
const say = (text: string) =>
  log.push(`  ${new Date(Date.now()).toTimeString().slice(0, 8)}  ${text}`);

type Slot = (document: ProgressDocument) => SavedDraft | null | undefined;

function laidCells(draft: SavedDraft | null | undefined): number {
  if (!draft) {
    return -1;
  }
  const start = createInitialGrid(getPuzzleById(draft.puzzleId)!);
  return draft.grid.filter((cell, i) => JSON.stringify(cell) !== JSON.stringify(start[i])).length;
}

function describeDraft(draft: SavedDraft | null | undefined): string {
  if (!draft) {
    return 'no draft';
  }
  const startedAtMs = (draft as { startedAtMs?: number }).startedAtMs;
  return [
    `${draft.puzzleId}: ${laidCells(draft)} cells laid`,
    startedAtMs === undefined ? '' : `started ${new Date(startedAtMs).toTimeString().slice(0, 8)}`,
    draft.elapsedMs === undefined ? '' : `played ${Math.round(draft.elapsedMs / 1000)} s`,
    draft.untouched ? 'UNTOUCHED' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function onDisk(): Promise<ProgressDocument> {
  return JSON.parse((await realGet(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

async function launch() {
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
  const top = () => navigationRef.getCurrentRoute()?.name;
  const button = (name: string | RegExp) => {
    const found = screen.getAllByRole('button', { name });
    return found[found.length - 1]!;
  };
  return {
    top,
    warned: () => screen.queryAllByText(UNAVAILABLE).length > 0,
    /** What the menu announces for a game: "En cours", "À jouer"... */
    status: (name: string) => String(button(name).props.accessibilityHint),
    timer: () =>
      String(screen.getAllByLabelText(/^Temps écoulé/).slice(-1)[0]!.props.accessibilityLabel),
    tap: async (name: string | RegExp) => {
      say(`tap "${String(name)}"`);
      act(() => {
        fireEvent.press(button(name));
      });
      await pass(1000);
    },
    /** The rules of each special ground cover the board the first time it is met. */
    closeRules: async () => {
      const name = t('fr', 'terrainIntroStart');
      while (screen.queryAllByRole('button', { name }).length > 0) {
        say(`tap "${name}" (rules of the ground)`);
        act(() => {
          fireEvent.press(button(name));
        });
        await pass(1000);
      }
    },
    quit: async () => {
      screen.unmount();
      await pass(1000);
      say('app closed');
    },
  };
}
type Phone = Awaited<ReturnType<typeof launch>>;

/** First run, storage healthy: play three moves of a game, then close the app. */
async function playAndStore(open: (phone: Phone) => Promise<void>, slot: Slot) {
  const phone = await launch();
  await open(phone);
  for (let move = 0; move < 3; move += 1) {
    await pass(20_000);
    await phone.tap('Indice');
  }
  await phone.tap('Retour à l’écran précédent');
  await phone.quit();
  const kept = slot(await onDisk());
  expect(laidCells(kept)).toBe(3);
  say(`STORED GAME: ${describeDraft(kept)}`);
  await pass(3600_000);
}

function endOutage() {
  outage = false;
  say('storage works again');
}

/**
 * Second run: the storage rejects every call; the tutorial opens by itself. The
 * outage lasts `outageMs`, or until endOutage() when it is not given.
 */
async function launchDuringOutage(outageMs?: number) {
  outage = true;
  say('app started again, storage out of order');
  const phone = await launch();
  expect(phone.top()).toBe('Tutorial');
  await phone.tap('Passer le tutoriel');
  expect(phone.top()).toBe('Home');
  say(`menu shows the "unavailable" warning: ${phone.warned()}`);
  if (outageMs !== undefined) {
    await pass(outageMs - 2000);
    endOutage();
  }
  return phone;
}

/** The verdict: the disk, then what the player finds in a healthy third run. */
async function outcome(name: string, slot: Slot) {
  const draft = slot(await onDisk());
  say(`ON DISK AT THE END: ${describeDraft(draft)}`);
  const lost = laidCells(draft) < 3;
  const backups = (await AsyncStorage.getAllKeys()).filter((key) => key.includes('backup'));
  say(`backup copies on the phone: ${backups.length}`);
  process.stdout.write(`\n### ${name}: stored game ${lost ? 'LOST' : 'KEPT'}\n${log.join('\n')}\n`);
  return lost ? 'lost' : 'kept';
}

beforeEach(async () => {
  log = [];
  outage = false;
  jest.useFakeTimers({ now: T0 });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  await AsyncStorage.clear();
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  await realSet(PROGRESS_STORAGE_KEY, serializeProgress(progress));
  getItem.mockImplementation(async (key, callback) => {
    if (outage) {
      say('  storage: read REJECTED');
      throw new Error('SQLITE_BUSY: database is locked');
    }
    if (key === PROGRESS_STORAGE_KEY) {
      say('  storage: read ok');
    }
    return await realGet(key, callback);
  });
  setItem.mockImplementation(async (key, value, callback) => {
    if (outage) {
      throw new Error('SQLITE_BUSY: database is locked');
    }
    return await realSet(key, value, callback);
  });
});

afterEach(() => {
  getItem.mockImplementation(realGet);
  setItem.mockImplementation(realSet);
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

const daily: Slot = (document) => document.dailyDraft;
const openDaily = (phone: Phone) => phone.tap('Puzzle du jour');

it('daily: only opened, no move', async () => {
  await playAndStore(openDaily, daily);
  const phone = await launchDuringOutage(6000);
  await openDaily(phone);
  say(`board shows: ${phone.timer()}`);
  await pass(60_000);
  say(`"unavailable" warning after the recovery: ${phone.warned()}`);
  await phone.quit();

  const next = await launch();
  say(`next start, the menu says of the daily: ${next.status('Puzzle du jour')}`);
  await openDaily(next);
  say(`next start, the board shows: ${next.timer()}`);
  await next.quit();
  expect(await outcome('daily, only opened', daily)).toBe(EXPECT);
});

it('archive: only opened, no move', async () => {
  const archive: Slot = (document) => document.archiveDraft;
  const open = async (phone: Phone) => {
    await phone.tap('Archives');
    await phone.tap(/^2026-11-04/);
  };
  await playAndStore(open, archive);
  const phone = await launchDuringOutage(6000);
  await open(phone);
  await pass(60_000);
  await phone.quit();
  expect(await outcome('archive day, only opened', archive)).toBe(EXPECT);
});

it('weekly: opened during the outage, left after the save was read', async () => {
  const weekly: Slot = (document) => document.weeklyDraft;
  const open = (phone: Phone) => phone.tap('Défi de la semaine');
  await playAndStore(open, weekly);
  const phone = await launchDuringOutage();
  await open(phone);
  await phone.closeRules();
  await pass(3000);
  endOutage();
  await pass(60_000);
  say(`on disk while the board is still open: ${describeDraft(weekly(await onDisk()))}`);
  await phone.tap('Retour à l’écran précédent');
  await phone.quit();
  expect(await outcome('weekly, opened then left', weekly)).toBe(EXPECT);
});

it('campaign: one move', async () => {
  const level: Slot = (document) => Object.values(document.campaignDrafts)[0];
  const open = async (phone: Phone) => {
    await phone.tap('Jouer la campagne');
    await phone.tap(/^Niveau 1,/);
  };
  await playAndStore(open, level);
  const phone = await launchDuringOutage(6000);
  await open(phone);
  await phone.tap('Indice');
  await pass(60_000);
  await phone.quit();
  expect(await outcome('campaign level, one move', level)).toBe(EXPECT);
});

it('control: same outage, no board opened', async () => {
  await playAndStore(openDaily, daily);
  const phone = await launchDuringOutage(6000);
  await pass(60_000);
  say(`the menu says of the daily: ${phone.status('Puzzle du jour')}`);
  await phone.quit();
  expect(await outcome('control, outage but no board opened', daily)).toBe('kept');
});

it('control: a single failed read, board opened', async () => {
  await playAndStore(openDaily, daily);
  getItem.mockImplementationOnce(async () => {
    say('  storage: read REJECTED');
    throw new Error('SQLITE_BUSY: database is locked');
  });
  const phone = await launch();
  await phone.tap('Passer le tutoriel');
  await openDaily(phone);
  await pass(60_000);
  await phone.quit();
  expect(await outcome('control, a single failed read, board opened', daily)).toBe('kept');
});

it('control: no outage, board opened', async () => {
  await playAndStore(openDaily, daily);
  const phone = await launch();
  say(`the menu says of the daily: ${phone.status('Puzzle du jour')}`);
  await openDaily(phone);
  say(`board shows: ${phone.timer()}`);
  await pass(60_000);
  await phone.quit();
  expect(await outcome('control, no outage, board opened', daily)).toBe('kept');
});
