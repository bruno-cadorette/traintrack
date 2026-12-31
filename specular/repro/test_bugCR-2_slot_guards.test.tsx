/**
 * CR-2, part 2: do the draft guards refuse a draft they should keep, or let an
 * untouched board replace another started game?
 *
 * Real ProgressProvider, storage queue and useGame. Random players open, draw,
 * undo, restart, leave and come back to several games of each mode. After every
 * step the slot is compared with the rule the provider documents: the slot holds
 * the last game the player worked on, with its newest board.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

import { useGame, GameMode } from '../src/game/useGame';
import { createInitialGrid, isFixedCell } from '../src/game/rules';
import { getPuzzleById } from '../src/content/puzzles';
import { getDailyPuzzleId } from '../src/content/daily';
import { getWeeklySelection } from '../src/content/weekly';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { createEmptyProgress, PROGRESS_STORAGE_KEY, ProgressDocument, SavedDraft, serializeProgress } from '../src/storage/progressStorage';

type Game = { mode: GameMode; id: string; date?: string };
const archive = (date: string): Game => ({ mode: 'archive', id: getDailyPuzzleId(date), date });
const weekly = (date: string): Game => ({ mode: 'weekly', id: getWeeklySelection(date).puzzleId, date: getWeeklySelection(date).week });
const GAMES: Record<string, Game[]> = {
  archive: ['2026-10-01', '2026-10-02', '2026-10-03'].map(archive),
  weekly: ['2026-10-26', '2026-11-02'].map(weekly),
  hell: ['hell-1', 'hell-2'].map((id) => ({ mode: 'hell' as const, id })),
  free: ['free-5x5-n-aaaaaa', 'free-5x5-n-bbbbbb', 'free-5x5-n-cccccc'].map((id) => ({ mode: 'free' as const, id })),
};
const SLOT: Record<string, (d: ProgressDocument) => SavedDraft | null> = {
  archive: (d) => d.archiveDraft, weekly: (d) => d.weeklyDraft, hell: (d) => d.hellDraft, free: (d) => d.freeDraft,
};

const originalFetch = globalThis.fetch;
beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  globalThis.fetch = jest.fn(async () => { throw new Error('offline'); }) as never;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress({ ...createEmptyProgress(), tutorialSeen: true }));
});
afterEach(() => { globalThis.fetch = originalFetch; jest.useRealTimers(); });

const wrapper = ({ children }: PropsWithChildren) => <ProgressProvider>{children}</ProgressProvider>;
const tick = async (ms: number) => { await act(async () => { await jest.advanceTimersByTimeAsync(ms); }); };

/** The app's provider stays mounted; one game at a time is open over it. */
async function session() {
  type Props = { game: Game | null; n: number };
  let view: { progress: ReturnType<typeof useProgress>; game: ReturnType<typeof useGame> | null } = null as never;
  const Open = ({ game }: { game: Game }) => {
    view.game = useGame({ mode: game.mode, puzzle: getPuzzleById(game.id)!, ...(game.date ? { date: game.date } : {}) });
    return null;
  };
  const { rerender } = renderHook(() => useProgress(), { wrapper });
  void rerender;
  const { render } = require('@testing-library/react-native') as typeof import('@testing-library/react-native');
  const Root = ({ game, n }: Props) => {
    view = { progress: useProgress(), game: null };
    return game ? <Open game={game} key={n} /> : null;
  };
  let n = 0;
  const screen = render(<Root game={null} n={0} />, { wrapper });
  await tick(50);
  return {
    get: () => view,
    show: async (game: Game | null) => {
      act(() => screen.rerender(<Root game={game} n={(n += 1)} />));
      await tick(50);
    },
    end: () => screen.unmount(),
  };
}

function random(seed: number) {
  let s = seed * 2654435761 % 4294967296;
  return (n: number) => { s = (s * 1664525 + 1013904223) % 4294967296; return Math.floor((s / 4294967296) * n); };
}
const stored = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;

type Mismatch = { rule: string; trail: string[] };

async function play(mode: string, seed: number, steps: number, restartBlank: boolean): Promise<Mismatch | null> {
  const pick = random(seed);
  const app = await session();
  const trail: string[] = [];
  let open: Game | null = null;
  /** What the slot must hold: the last game worked on, and its board. */
  let owner: { id: string; grid: string; blank: boolean } | null = null;
  try {
    for (let i = 0; i < steps; i += 1) {
      const game = open === null ? null : app.get().game!;
      const blankNow = game ? JSON.stringify(game.state.grid) === JSON.stringify(createInitialGrid(getPuzzleById(open!.id)!)) : true;
      const choice = open === null ? 'open' : (['draw', 'draw', 'undo', 'restart', 'leave', 'away', 'wait'] as const)[pick(7)]!;
      if (choice === 'open') {
        open = GAMES[mode]![pick(GAMES[mode]!.length)]!;
        await app.show(open);
        trail.push(`open ${open.id}`);
        const blank = JSON.stringify(app.get().game!.state.grid) === JSON.stringify(createInitialGrid(getPuzzleById(open.id)!));
        if (owner?.id === open.id && JSON.stringify(app.get().game!.state.grid) !== owner.grid) {
          return { rule: 'the kept game reopens with another board', trail };
        }
        if (blank && mode === 'archive' && (!owner || owner.blank)) owner = { id: open.id, grid: JSON.stringify(app.get().game!.state.grid), blank };
      } else if (choice === 'leave') {
        await app.show(null);
        trail.push('leave');
        // Time spent looking at a blank board is saved when nothing better is in the slot.
        if (blankNow && mode !== 'free' && (!owner || owner.blank || owner.id === open!.id)) {
          owner = { id: open!.id, grid: JSON.stringify(createInitialGrid(getPuzzleById(open!.id)!)), blank: true };
        }
        open = null;
      } else if (choice === 'away') {
        act(() => game!.setActive(false)); await tick(3000); act(() => app.get().game!.setActive(true)); await tick(50);
        trail.push('away and back');
        if (blankNow && mode !== 'free' && (!owner || owner.blank || owner.id === open!.id)) {
          owner = { id: open!.id, grid: JSON.stringify(createInitialGrid(getPuzzleById(open!.id)!)), blank: true };
        }
      } else if (choice === 'wait') {
        await tick(5000); trail.push('wait');
      } else {
        if (choice === 'restart' && blankNow && !restartBlank) continue;
        const puzzle = getPuzzleById(open!.id)!;
        const before = JSON.stringify(game!.state.grid);
        if (choice === 'draw') {
          let index = pick(before.length) % game!.state.grid.length;
          while (isFixedCell(puzzle, index)) index = (index + 1) % game!.state.grid.length;
          act(() => game!.dispatch({ type: 'setCell', index, cell: { kind: 'empty' } }));
        } else act(() => game!.dispatch({ type: choice }));
        await tick(50);
        const grid = JSON.stringify(app.get().game!.state.grid);
        trail.push(`${choice} ${open!.id}`);
        if (grid !== before || choice === 'restart') {
          const blank = grid === JSON.stringify(createInitialGrid(puzzle));
          // A blank board only takes the slot from another game that is blank too.
          if (!blank || !owner || owner.blank || owner.id === open!.id) owner = { id: open!.id, grid, blank };
        }
      }
      const kept = SLOT[mode]!(await stored());
      if (owner && !owner.blank && (kept?.puzzleId !== owner.id || JSON.stringify(kept.grid) !== owner.grid)) {
        return { rule: `slot holds ${kept?.puzzleId ?? 'nothing'} instead of the started ${owner.id}`, trail };
      }
      if (owner?.blank && kept && kept.puzzleId !== owner.id && mode !== 'free') {
        return { rule: `slot holds ${kept.puzzleId} instead of ${owner.id}`, trail };
      }
    }
    return null;
  } finally { app.end(); }
}

const RUNS = Number(process.env.CR2_RUNS ?? 60);
const STEPS = 25;

for (const mode of Object.keys(GAMES)) {
  it(`${mode}: the slot holds the last game worked on (${RUNS} random players)`, async () => {
    const found: Mismatch[] = [];
    for (let seed = 1; seed <= RUNS; seed += 1) {
      await AsyncStorage.clear();
      await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress({ ...createEmptyProgress(), tutorialSeen: true }));
      const bad = await play(mode, seed, STEPS, false);
      if (bad) found.push(bad);
    }
    const first = [...found].sort((a, b) => a.trail.length - b.trail.length)[0];
    process.stdout.write(`[${mode}] ${RUNS} players x ${STEPS} steps: ${found.length} mismatches${first ? ` | ${first.rule} | ${first.trail.join(' > ')}` : ''}\n`);
    expect(found).toHaveLength(0);
  }, 60_000);

  it(`${mode}: same, with "reset level" also pressed on blank boards`, async () => {
    const found: Mismatch[] = [];
    for (let seed = 1; seed <= RUNS; seed += 1) {
      await AsyncStorage.clear();
      await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress({ ...createEmptyProgress(), tutorialSeen: true }));
      const bad = await play(mode, seed, STEPS, true);
      if (bad) found.push(bad);
    }
    const first = [...found].sort((a, b) => a.trail.length - b.trail.length)[0];
    process.stdout.write(`[${mode} + blank reset] ${RUNS} players: ${found.length} mismatches${first ? ` | ${first.rule} | ${first.trail.join(' > ')}` : ''}\n`);
  }, 60_000);
}
