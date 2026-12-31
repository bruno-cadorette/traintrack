/**
 * CR-1, part 1: random orders of strokes, undo, redo, reset, leaving, returning, closing
 * and reopening, over two boards of each mode.
 *
 * The real `useGame` runs on the real ProgressProvider and the real write queue; only the
 * clock, the sounds and the haptics are replaced. After every step the stored document is
 * compared with a small independent record of what the player did:
 *   - a won board has no draft, unless a reset or a move of a new session made one;
 *   - each free board is counted once, and every win stays recorded;
 *   - best times never get worse, and stars never go down;
 *   - a game under way that was left comes back with its last grid.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, renderHook } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import { gridsEqual, isUntouchedGrid } from '../src/game/reducer';
import { CellState, Grid, PuzzleDefinition, railCell } from '../src/game/types';
import { GameMode, useGame } from '../src/game/useGame';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { FULL_LINE_TEST_PUZZLE } from './puzzleFixtures';

const mockClock = { ms: 0 };
jest.mock('../src/game/clock', () => ({ monotonicNow: () => mockClock.ms }));
jest.mock('../src/game/sounds', () => ({ playSound: jest.fn() }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
}));

const RUNS = Number(process.env.CR1_RUNS ?? 60);
const STEPS = Number(process.env.CR1_STEPS ?? 45);
const NOON = new Date(2026, 10, 6, 12).getTime();
const H = railCell(['west', 'east']);
const UNKNOWN: CellState = { kind: 'unknown' };

type Board = { mode: GameMode; id: string; date?: string };
const BOARDS: Record<string, [Board, Board]> = {
  campaign: [{ mode: 'campaign', id: 'campaign-01' }, { mode: 'campaign', id: 'campaign-02' }],
  daily: [
    { mode: 'daily', id: 'daily-a', date: '2026-11-06' },
    { mode: 'daily', id: 'daily-b', date: '2026-11-06' },
  ],
  archive: [
    { mode: 'archive', id: 'daily-c', date: '2026-11-03' },
    { mode: 'archive', id: 'daily-d', date: '2026-11-04' },
  ],
  weekly: [
    { mode: 'weekly', id: 'weekly-a', date: '2026-W45' },
    { mode: 'weekly', id: 'weekly-b', date: '2026-W44' },
  ],
  free: [
    { mode: 'free', id: 'free-6x6-t-aaa111' },
    { mode: 'free', id: 'free-6x6-t-bbb222' },
  ],
  hell: [{ mode: 'hell', id: 'hell-1' }, { mode: 'hell', id: 'hell-2' }],
};
// The daily puzzle of a date is one board: the second one stands for the same board again.
BOARDS.daily![1] = BOARDS.daily![0];

function random(seed: number) {
  let state = seed * 2654435761;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

const wrapper = ({ children }: PropsWithChildren) => (
  <ProgressProvider>{children}</ProgressProvider>
);

async function pass(ms: number) {
  mockClock.ms += ms;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}
async function settled(action: () => void) {
  await act(async () => {
    action();
    await jest.advanceTimersByTimeAsync(0);
  });
}
const stored = async () =>
  JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;

function draftOf(document: ProgressDocument, { mode, id, date }: Board): Grid | null {
  const draft = {
    campaign: document.campaignDrafts[id],
    daily: document.dailyDraft?.date === date ? document.dailyDraft : null,
    archive: document.archiveDraft?.date === date ? document.archiveDraft : null,
    weekly: document.weeklyDraft?.week === date ? document.weeklyDraft : null,
    free: document.freeDraft,
    hell: document.hellDraft,
    tutorial: null,
  }[mode];
  return draft?.puzzleId === id ? draft.grid : null;
}

function isRecorded(document: ProgressDocument, { mode, id, date = '' }: Board): boolean {
  return {
    campaign: document.completedCampaignIds.includes(id),
    daily: document.completedDaily[date] === id,
    archive: document.archiveBestTimes[date] !== undefined,
    weekly: document.weeklyBestTimes[date] !== undefined,
    free: document.freeSolvedIds.includes(id),
    hell: document.hellCleared >= Number(id.split('-')[1]),
    tutorial: false,
  }[mode];
}
const bestTimes = (document: ProgressDocument): Record<string, number> => ({
  ...document.dailyBestTimes,
  ...Object.fromEntries(Object.entries(document.archiveBestTimes).map(([k, v]) => [`a${k}`, v])),
  ...document.weeklyBestTimes,
});

type Tally = { wins: number; rewins: number; undoAfterWin: number; reopened: number; checks: number };

async function play(boards: [Board, Board], seed: number, tally: Tally): Promise<void> {
  const next = random(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!;
  const trace: string[] = [];
  const puzzles = new Map<string, PuzzleDefinition>();
  const puzzleOf = (board: Board) => {
    if (!puzzles.has(board.id)) puzzles.set(board.id, { ...FULL_LINE_TEST_PUZZLE, id: board.id });
    return puzzles.get(board.id)!;
  };
  const won = new Set<string>();
  /** Boards whose draft, if there is one, comes from a game begun after the last win. */
  const begunAgain = new Set<string>();
  let before = await stored();

  let board = boards[0];
  let sessionWon = false;
  let active = true;
  const open = () => {
    const current = board;
    return renderHook(
      () => ({
        game: useGame({
          mode: current.mode,
          puzzle: puzzleOf(current),
          ...(current.date ? { date: current.date } : {}),
        }),
        progress: useProgress(),
      }),
      { wrapper },
    );
  };
  let hook = open();
  await pass(0);
  const game = () => hook.result.current.game;

  const check = async () => {
    await pass(0);
    const document = await stored();
    const fail = (reason: string): never => {
      throw new Error(`seed ${seed}, ${board.mode}: ${reason}\n  ${trace.join(' ')}`);
    };
    tally.checks += 1;
    for (const item of boards) {
      if (won.has(item.id) && !isRecorded(document, item)) fail(`win of ${item.id} not recorded`);
      if (won.has(item.id) && !begunAgain.has(item.id) && draftOf(document, item)) {
        fail(`draft of won board ${item.id} is back`);
      }
    }
    if (board.mode === 'free') {
      const counted = Object.values(document.freeSolves).reduce((sum, count) => sum + count, 0);
      if (counted !== won.size) fail(`${won.size} boards solved, ${counted} counted`);
    }
    const [old, now] = [bestTimes(before), bestTimes(document)];
    for (const key of Object.keys(old)) if (!(now[key]! <= old[key]!)) fail(`best time ${key} got worse: ${old[key]} -> ${now[key]}`);
    for (const [id, stars] of Object.entries(before.campaignStars)) {
      if (!((document.campaignStars[id] ?? 0) >= stars)) fail(`stars of ${id} went down`);
    }
    before = document;
  };

  const act_ = async (name: string, action: Parameters<ReturnType<typeof game>['dispatch']>[0]) => {
    const wasSolved = game().analysis.isSolved;
    const oldGrid = game().state.grid;
    await settled(() => game().dispatch(action));
    trace.push(name);
    const changed = action.type === 'restart' || !gridsEqual(oldGrid, game().state.grid);
    if (action.type === 'restart') {
      sessionWon = false;
      begunAgain.add(board.id);
    } else if (changed && !sessionWon) {
      begunAgain.add(board.id);
    }
    if (sessionWon && action.type === 'undo') tally.undoAfterWin += 1;
    if (!wasSolved && game().analysis.isSolved && !sessionWon) {
      if (won.has(board.id)) tally.rewins += 1;
      tally.wins += 1;
      won.add(board.id);
      begunAgain.delete(board.id);
      sessionWon = true;
    }
  };

  for (let step = 0; step < STEPS; step += 1) {
    // Never zero: a win in no time is not a real time, and the game replaces it on purpose.
    await pass(pick([1500, 4000, 9000]));
    const move = next();
    if (!active && move < 0.7) {
      await settled(() => game().setActive(true));
      active = true;
      trace.push('back');
    } else if (move < 0.34) {
      const index = pick([1, 2]);
      await act_(`rail${index}`, { type: 'setCell', index, cell: H });
    } else if (move < 0.4) {
      await act_('stroke', { type: 'drawPath', indices: [0, 1, 2] });
    } else if (move < 0.46) {
      const index = pick([1, 2]);
      await act_(`erase${index}`, { type: 'setCell', index, cell: UNKNOWN });
    } else if (move < 0.62) {
      await act_('undo', { type: 'undo' });
    } else if (move < 0.74) {
      await act_('redo', { type: 'redo' });
    } else if (move < 0.82) {
      await act_('RESET', { type: 'restart' });
    } else if (move < 0.87 && active) {
      await settled(() => game().setActive(false));
      active = false;
      trace.push('away');
    } else {
      const left = { board, grid: game().state.grid, sessionWon };
      hook.unmount();
      await pass(0);
      const disk = await stored();
      const touched = !isUntouchedGrid(puzzleOf(left.board), left.grid);
      if (!left.sessionWon && touched) {
        const kept = draftOf(disk, left.board);
        if (!kept || !gridsEqual(kept, left.grid)) {
          throw new Error(`seed ${seed}: the game left is not the one stored\n  ${trace.join(' ')}`);
        }
      }
      // The menu only opens the next hardcore level: level 2 comes after level 1 is won.
      board = board.mode === 'hell' && !won.has(boards[0].id) ? boards[0] : pick(boards);
      trace.push(`close|open:${board.id}`);
      hook = open();
      await pass(0);
      active = true;
      sessionWon = false;
      tally.reopened += 1;
      const expected = draftOf(disk, board);
      const shown = game().state.grid;
      if (expected ? !gridsEqual(expected, shown) : !isUntouchedGrid(puzzleOf(board), shown)) {
        throw new Error(`seed ${seed}: reopened with another grid\n  ${trace.join(' ')}`);
      }
    }
    await check();
  }
  hook.unmount();
  await pass(0);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOON });
  mockClock.ms = 1000;
});
afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it.each(Object.keys(BOARDS))('%s: no order brings a won board back or counts it twice', async (mode) => {
  const tally: Tally = { wins: 0, rewins: 0, undoAfterWin: 0, reopened: 0, checks: 0 };
  for (let seed = 1; seed <= RUNS; seed += 1) {
    await AsyncStorage.clear();
    await AsyncStorage.setItem(
      PROGRESS_STORAGE_KEY,
      serializeProgress({ ...createEmptyProgress(), tutorialSeen: true }),
    );
    await play(BOARDS[mode]!, seed, tally);
  }
  process.stdout.write(`    [orders ${mode}] ${RUNS} games, ${JSON.stringify(tally)}\n`);
  expect(tally.undoAfterWin).toBeGreaterThan(0);
  expect(tally.rewins).toBeGreaterThan(0);
}, 280_000);
