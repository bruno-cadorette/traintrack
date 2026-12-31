/**
 * CR-D-17, reachability half. Copied into the tests/ folder of EACH app version
 * that writes the '@traintrack/progress-v2' key, and run there. Drives that
 * version's own useGame + ProgressProvider (no hand-made document) and records
 * every document it stores, for test_bugCR-D-17_warning_lost.test.tsx to load.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';

const fs = require('fs');
const { ProgressProvider, useProgress } = require('../src/state/ProgressProvider');
const { useGame } = require('../src/game/useGame');
const { getPuzzleById } = require('../src/content/puzzles');
const { CAMPAIGN_PUZZLE_IDS } = require('../src/content/campaign');
const { getDailyPuzzle } = require('../src/content/daily');
const { findPuzzleSolutions } = require('../src/content/solutionValidator');
const optional = (load: () => any) => {
  try {
    return load();
  } catch {
    return {};
  }
};
const weekly = optional(() => require('../src/content/weekly'));
const free = optional(() => require('../src/content/freePlay'));
const hell = optional(() => require('../src/content/hell'));
const hints = optional(() => require('../src/content/hints'));

const OUT = process.env.CR17_OUT as string;
const SEED = Number(process.env.CR17_SEED ?? 1);
const SESSIONS = Number(process.env.CR17_SESSIONS ?? 40);

let state = SEED >>> 0;
const random = () => {
  state = (state * 1664525 + 1013904223) >>> 0;
  return state / 2 ** 32;
};
const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;

const wrapper = ({ children }: PropsWithChildren) => <ProgressProvider>{children}</ProgressProvider>;

it('records every document this version stores', async () => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  const written = new Set<string>();
  const original = (AsyncStorage.setItem as jest.Mock).getMockImplementation();
  (AsyncStorage.setItem as jest.Mock).mockImplementation(async (key: string, value: string) => {
    if (key === '@traintrack/progress-v2') written.add(value);
    return (original as any)?.(key, value);
  });
  const realNow = Date.now.bind(Date);
  let offset = 0;
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + offset);

  const counts: Record<string, number> = {};
  for (let session = 0; session < SESSIONS; session += 1) {
    const probe = renderHook(() => useProgress(), { wrapper });
    await waitFor(() => expect(probe.result.current.isLoading).toBe(false));
    const api = probe.result.current;
    const modes = ['campaign', 'daily'];
    if (api.completeArchive) modes.push('archive');
    if (api.completeWeekly && weekly.getWeeklyPuzzle) modes.push('weekly');
    if (api.completeFree && free.newFreePuzzleId) modes.push('free');
    if (api.completeHell && hell.getHellPuzzleId) modes.push('hell');
    probe.unmount();

    const mode = modes[session % modes.length] as string;
    const date = `2026-${pick(['09', '10', '11'])}-${pick(['01', '07', '15', '28', '30'])}`;
    let puzzle: any;
    let gameDate: string | undefined;
    if (mode === 'campaign') puzzle = getPuzzleById(CAMPAIGN_PUZZLE_IDS[Math.floor(random() * 40)]);
    if (mode === 'daily' || mode === 'archive') [puzzle, gameDate] = [getDailyPuzzle(date), date];
    if (mode === 'weekly') {
      gameDate = `2026-W${pick(['39', '40', '45'])}`;
      puzzle = weekly.getWeeklyPuzzle(gameDate);
    }
    if (mode === 'free') {
      const size = pick([4, 5, 6]);
      puzzle = free.getGeneratedFreePuzzleById(
        free.newFreePuzzleId({ size, terrains: random() < 0.5 ? ['obstacle'] : [] }, random),
      );
    }
    if (mode === 'hell') puzzle = hell.getGeneratedHellPuzzleById(hell.getHellPuzzleId(1));
    if (!puzzle) continue;

    const hook = renderHook(
      () => ({ game: useGame({ mode: mode as any, puzzle, date: gameDate }), store: useProgress() }),
      { wrapper },
    );
    await waitFor(() => expect(hook.result.current.game.isReady).toBe(true));
    const send = async (action: any) => {
      await act(async () => {
        hook.result.current.game.dispatch(action);
      });
    };
    const cells = puzzle.rows * puzzle.columns;
    for (let step = 0; step < 14; step += 1) {
      // The device clock may be moved either way during a game.
      if (random() < 0.15) offset += (random() - 0.5) * 6 * 86_400_000;
      const roll = random();
      if (roll < 0.35) {
        await send({ type: 'selectTool', tool: 'rail' });
        const path = [Math.floor(random() * cells)];
        for (let length = 0; length < 5; length += 1) {
          const last = path[path.length - 1] as number;
          const row = Math.floor(last / puzzle.columns);
          const column = last % puzzle.columns;
          const next = pick([
            row > 0 ? last - puzzle.columns : -1,
            row < puzzle.rows - 1 ? last + puzzle.columns : -1,
            column > 0 ? last - 1 : -1,
            column < puzzle.columns - 1 ? last + 1 : -1,
          ]);
          if (next >= 0) path.push(next);
        }
        await send({ type: 'drawPath', indices: path, reverseErases: random() < 0.5 });
      } else if (roll < 0.6) {
        await send({ type: 'selectTool', tool: pick(['rail', 'empty', 'uncertain', 'erase']) });
        await send({ type: 'paintCell', index: Math.floor(random() * cells) });
      } else if (roll < 0.7) {
        await send({ type: pick(['undo', 'redo']) });
      } else if (roll < 0.74) {
        await send({ type: 'restart' });
      } else if (roll < 0.86 && hints.getHintAction) {
        const { grid } = hook.result.current.game.state;
        const hint = hints.getMostObviousHint(puzzle, grid, 'fr');
        const action = hint && hints.getHintAction(puzzle, grid, hint);
        if (action) await send({ type: 'setCell', ...action });
      } else {
        const store = hook.result.current.store;
        await act(async () => {
          await store.setLanguage?.(pick(['fr', 'en']));
          await store.setVibrationEnabled?.(random() < 0.5);
          await store.setSoundEnabled?.(random() < 0.5);
          await store.setReminder?.(random() < 0.5, pick([9, 12, 18, 20]));
          await store.setThemeMode?.(pick(['system', 'light', 'dark']));
          await store.setPlayerName?.(pick(['', 'Ana', 'Le chef']));
        });
      }
    }
    if (random() < 0.7 && mode !== 'hell') {
      const solution = puzzle.solution
        ? puzzle.solution
        : optional(() => findPuzzleSolutions(puzzle)[0]?.map((s: any) => s.position ?? s));
      if (Array.isArray(solution) && solution.length > 1) {
        await send({ type: 'restart' });
        await send({ type: 'selectTool', tool: 'rail' });
        await send({
          type: 'drawPath',
          indices: solution.map((p: any) => p.row * puzzle.columns + p.column),
        });
        if (hook.result.current.game.analysis.isSolved) {
          counts[`${mode}:solved`] = (counts[`${mode}:solved`] ?? 0) + 1;
        }
      }
    }
    counts[mode] = (counts[mode] ?? 0) + 1;
    hook.unmount();
  }
  fs.appendFileSync(OUT, Array.from(written).join('\n') + '\n');
  process.stdout.write(`GEN ${JSON.stringify({ documents: written.size, ...counts })}\n`);
  expect(written.size).toBeGreaterThan(0);
}, 280_000);
