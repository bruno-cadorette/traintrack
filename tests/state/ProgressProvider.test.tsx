import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';
import { Platform } from 'react-native';

import { getDailySelectionForDate } from '../../src/content/daily';
import { getLocalDateKey } from '../../src/game/daily';
import { createGameState } from '../../src/game/reducer';
import { getEarnedTickets } from '../../src/game/wallet';
import { getLeaderboardStats } from '../../src/leaderboard/stats';
import { ProgressProvider, useProgress } from '../../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_BACKUP_KEY,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../../src/storage/progressStorage';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const TODAY = '2026-11-06';
const YESTERDAY = '2026-11-05';
const NOON = new Date(2026, 10, 6, 12);
const grid = createGameState(FULL_LINE_TEST_PUZZLE).grid;

const wrapper = ({ children }: PropsWithChildren) => (
  <ProgressProvider>{children}</ProgressProvider>
);
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);

/** A save already past the first launch, its ticket day started. */
function save(changes: Partial<ProgressDocument> = {}): ProgressDocument {
  return {
    ...createEmptyProgress(),
    tutorialSeen: true,
    ticketDay: { date: TODAY, startTickets: 0 },
    ...changes,
  };
}

async function store(document: ProgressDocument) {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
}

async function stored(key = PROGRESS_STORAGE_KEY): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(key))!) as ProgressDocument;
}

async function open() {
  const hook = renderHook(() => useProgress(), { wrapper });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(0);
  });
  return hook;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: NOON });
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('one draft per mode', () => {
  const todays = {
    date: TODAY,
    puzzleId: getDailySelectionForDate(TODAY).puzzleId,
    grid,
    startedAtMs: NOON.getTime(),
  };
  const yesterdaysId = getDailySelectionForDate(YESTERDAY).puzzleId;

  it('keeps today’s daily when an older one is played or completed', async () => {
    await store(save({ dailyDraft: todays }));
    const { result } = await open();

    await act(async () => {
      await result.current.saveDailyDraft(YESTERDAY, yesterdaysId, grid, 0);
      await result.current.completeDaily(YESTERDAY, yesterdaysId, 60000);
    });

    expect((await stored()).dailyDraft).toEqual(todays);
    expect((await stored()).completedDaily).toEqual({ [YESTERDAY]: yesterdaysId });
  });

  it('keeps a game under way when another board is only looked at', async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.saveArchiveDraft('2026-10-01', 'a', grid, 1000, { elapsedMs: 5000 });
      await result.current.saveArchiveDraft('2026-10-02', 'b', grid, 2000, { untouched: true });
      await result.current.saveHellDraft('hell-1', grid, 5000);
      await result.current.saveHellDraft('hell-2', grid, 0, true);
    });
    expect((await stored()).archiveDraft?.date).toBe('2026-10-01');
    expect((await stored()).hellDraft?.puzzleId).toBe('hell-1');

    await act(async () => {
      await result.current.saveArchiveDraft('2026-10-02', 'b', grid, 2000, { elapsedMs: 100 });
    });
    expect((await stored()).archiveDraft?.date).toBe('2026-10-02');
  });
});

it('counts each free board once, even when two boards alternate', async () => {
  const { result } = await open();
  const boards = ['free-6x6-ti-aaaaaa', 'free-6x6-ti-bbbbbb'];
  for (const id of [...boards, ...boards, ...boards]) {
    await act(async () => {
      await result.current.completeFree(id);
    });
  }
  expect((await stored()).freeSolves).toEqual({ '6x6': 2 });
});

describe('saves the phone is slow or unable to handle', () => {
  it('keeps a change made while the save is still being read', async () => {
    await store(save({ completedCampaignIds: ['a'], campaignStars: { a: 3 } }));
    const raw = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
    let answer: (value: string | null) => void = () => undefined;
    getItem.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    const { result } = await open();
    expect(result.current.isLoading).toBe(true);

    await act(async () => {
      const saving = result.current.setSoundEnabled(false);
      answer(raw);
      expect(await saving).toBe(true);
    });

    expect(result.current.progress.settings.soundEnabled).toBe(false);
    expect((await stored()).settings.soundEnabled).toBe(false);
    expect((await stored()).completedCampaignIds).toEqual(['a']);
  });

  it('reads the save again after a failed read, then saves what was played meanwhile', async () => {
    await store(save({ completedCampaignIds: ['a'], campaignStars: { a: 3 } }));
    getItem.mockRejectedValueOnce(new Error('disk busy')).mockRejectedValueOnce(new Error('busy'));
    const { result } = await open();
    expect(result.current.canPersist).toBe(false);
    expect(result.current.storageError).not.toBeNull();

    await act(async () => {
      expect(await result.current.completeCampaign('b', 2)).toBe(false);
    });
    // The save that could not be read is still there, untouched.
    expect((await stored()).completedCampaignIds).toEqual(['a']);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.canPersist).toBe(true);
    expect(result.current.storageError).toBeNull();
    expect(result.current.progress.completedCampaignIds).toEqual(['a', 'b']);
    expect((await stored()).campaignStars).toEqual({ a: 3, b: 2 });
  });

  it('finds a change again when the app is reopened before it is written', async () => {
    await store(save());
    const first = await open();
    const write = setItem.getMockImplementation()!;
    let release: () => void = () => undefined;
    setItem.mockImplementationOnce(async (key, value) => {
      await new Promise<void>((resolve) => (release = resolve));
      await write(key, value);
    });
    act(() => {
      void first.result.current.completeWeekly('2026-W45', 'weekly-2026-W45', 90000);
    });
    first.unmount();

    const second = await open();
    expect(second.result.current.progress.weeklyBestTimes).toEqual({ '2026-W45': 90000 });
    await act(async () => {
      release();
      await second.result.current.setSoundEnabled(false);
    });
    expect((await stored()).weeklyBestTimes).toEqual({ '2026-W45': 90000 });
  });

  it('tells the player when a write gets no answer, and stops once it lands', async () => {
    const { result } = await open();
    let release: () => void = () => undefined;
    setItem.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)));
    act(() => {
      void result.current.setSoundEnabled(false);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(9000);
    });
    expect(result.current.storageError).toBeNull();
    await act(async () => {
      await jest.advanceTimersByTimeAsync(2000);
    });
    expect(result.current.storageError).not.toBeNull();
    await act(async () => {
      release();
    });
    expect(result.current.storageError).toBeNull();
  });

  it('stores an import over a save it cannot read, and keeps a copy of that save', async () => {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, '{"version":2,');
    const { result } = await open();
    expect(result.current.canPersist).toBe(false);

    await act(async () => {
      expect(await result.current.replaceProgress(save({ hellCleared: 7 }))).toBe(true);
      expect(await result.current.setSoundEnabled(false)).toBe(true);
    });

    expect(result.current.importCount).toBe(1);
    expect((await stored()).hellCleared).toBe(7);
    expect((await stored()).settings.soundEnabled).toBe(false);
    expect(await AsyncStorage.getItem(PROGRESS_BACKUP_KEY)).toBe('{"version":2,');
  });
});

describe('today’s tickets', () => {
  const dayTickets = (progress: ProgressDocument, day: string) =>
    getLeaderboardStats(progress, day).dayTickets;

  it('counts the first win of a new day', async () => {
    await store(save({ ticketDay: { date: YESTERDAY, startTickets: 0 }, hellCleared: 2 }));
    const { result } = await open();
    const before = getEarnedTickets(result.current.progress);

    await act(async () => {
      await result.current.completeWeekly('2026-W45', 'weekly-2026-W45', 90000);
    });

    const won = getEarnedTickets(result.current.progress) - before;
    expect(won).toBeGreaterThanOrEqual(100);
    expect(dayTickets(result.current.progress, TODAY)).toBe(won);
  });

  it('are found again after the date was moved and set back', async () => {
    const { result } = await open();
    await act(async () => {
      await result.current.completeWeekly('2026-W45', 'weekly-2026-W45', 90000);
    });
    const won = dayTickets(result.current.progress, TODAY);
    expect(won).toBeGreaterThan(0);

    jest.setSystemTime(new Date(2026, 10, 7, 12));
    await act(async () => {
      await result.current.beginTicketDay();
    });
    expect(dayTickets(result.current.progress, '2026-11-07')).toBe(0);

    jest.setSystemTime(NOON);
    await act(async () => {
      await result.current.beginTicketDay();
    });
    expect(getLocalDateKey()).toBe(TODAY);
    expect(dayTickets(result.current.progress, TODAY)).toBe(won);
  });
});

describe('leaving the leaderboard', () => {
  it('remembers that the online record is still to be emptied', async () => {
    await store(save({ playerId: 'abc123abc123abc123abc123' }));
    const { result } = await open();
    await act(async () => {
      await result.current.setPlayerName('Lou');
    });
    expect((await stored()).leaderboardRemoval).toBe(false);
    await act(async () => {
      await result.current.setPlayerName('  ');
    });
    expect((await stored()).leaderboardRemoval).toBe(true);
    await act(async () => {
      await result.current.markLeaderboardRemoved();
    });
    expect((await stored()).leaderboardRemoval).toBe(false);
  });
});

describe('two tabs of the web version', () => {
  const originalOs = Platform.OS;
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const files = new Map<string, string>();

  beforeEach(() => {
    files.clear();
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'web' });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: (key: string) => files.get(key) ?? null },
    });
    getItem.mockImplementation(async (key) => files.get(key) ?? null);
    setItem.mockImplementation(async (key, value) => {
      files.set(key, value);
    });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    if (originalStorage) {
      Object.defineProperty(globalThis, 'localStorage', originalStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  });

  it('adds its change to what the other tab saved', async () => {
    files.set(PROGRESS_STORAGE_KEY, serializeProgress(save()));
    const { result } = await open();
    // The other tab wins a level.
    files.set(
      PROGRESS_STORAGE_KEY,
      serializeProgress(save({ completedCampaignIds: ['a'], campaignStars: { a: 3 } })),
    );

    await act(async () => {
      await result.current.completeCampaign('b', 1);
    });

    expect(result.current.progress.campaignStars).toEqual({ a: 3, b: 1 });
    const kept = JSON.parse(files.get(PROGRESS_STORAGE_KEY)!) as ProgressDocument;
    expect(kept.campaignStars).toEqual({ a: 3, b: 1 });
  });
});
