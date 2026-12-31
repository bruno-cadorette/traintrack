/**
 * CR-D-18: parseProgress resets invalid values in the newer save fields without
 * setting `recovered`, so no warning is shown.
 *
 * Copied by test_bugCR-D-18_run.sh to <worktree>/tests/repro_CR-D-18/.
 *
 *  L0-a  Real provider + real useGame + real LeaderboardSync on (mocked) AsyncStorage,
 *        random play in every mode with clock jumps, restarts and save-code round trips.
 *        After every step: does the stored text hold ANY value the loader would drop?
 *  L0-b  The same with the app's own earlier builds as the writer (the "player updates
 *        the app" path); the current loader reads what they stored.
 *  L0-c  The other two ways stored text could go wrong: a write cut short, and an
 *        altered save code pasted into the import box.
 *  L2    State injection (hand-edited stored text; NOT produced by any code path):
 *        shows what the loader does if such a value existed, with controls.
 */
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';
import * as React from 'react';

import {
  createEmptyProgress,
  loadProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../../src/storage/progressStorage';
import { exportSaveCode, importSaveCode } from '../../src/storage/saveCode';

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  NotificationFeedbackType: { Success: 'success' },
}));

const HEAD_ROOT = join(__dirname, '../../src');
const OLD_ROOT = join(__dirname, 'old');
const NEWER_FIELDS = [
  'campaignStars', 'archiveDraft', 'archiveBestTimes', 'weeklyDraft', 'weeklyBestTimes',
  'freeDraft', 'freeSolves', 'hellCleared', 'hellDraft', 'ticketDay', 'playerId',
] as const;
const DAY = 24 * 60 * 60 * 1000;
const out: string[] = [];
const say = (line: string) => out.push(line);

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const canon = (value: unknown): string =>
  JSON.stringify(value, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
/** Fields present in the stored text that the CURRENT loader would not keep as they are. */
function droppedBy(raw: string): string[] {
  const stored = JSON.parse(raw);
  const parsed = parseProgress(stored).document as unknown as Record<string, unknown>;
  return Object.keys(stored).filter(
    (key) => key !== 'settings' && canon(stored[key]) !== canon(parsed[key]),
  );
}
const isSet = (value: unknown) =>
  value !== null && value !== undefined && value !== 0 &&
  !(typeof value === 'object' && Object.keys(value as object).length === 0);

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 4; i += 1) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  });
};
const readRaw = () => AsyncStorage.getItem(PROGRESS_STORAGE_KEY);

beforeAll(() => {
  jest.useFakeTimers({
    now: new Date('2026-12-20T10:00:00'),
    doNotFake: [
      'hrtime', 'nextTick', 'performance', 'queueMicrotask', 'requestAnimationFrame',
      'cancelAnimationFrame', 'requestIdleCallback', 'cancelIdleCallback', 'setImmediate',
      'clearImmediate', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout',
    ],
  });
  // Never reach a leaderboard server.
  (globalThis as any).fetch = jest.fn(async () => { throw new Error('network blocked in test'); });
});
afterAll(() => {
  jest.useRealTimers();
  process.stdout.write(`\n${out.join('\n')}\n`);
});

function loadBuild(root: string) {
  const opt = (path: string) =>
    ['.ts', '.tsx'].some((ext) => existsSync(join(root, path + ext))) ? require(join(root, path)) : null;
  return {
    provider: require(join(root, 'state/ProgressProvider')),
    game: require(join(root, 'game/useGame')),
    daily: require(join(root, 'content/daily')),
    dateKeys: require(join(root, 'game/daily')),
    campaign: require(join(root, 'content/campaign')),
    puzzles: require(join(root, 'content/puzzles')),
    hints: require(join(root, 'content/hints')),
    weekly: opt('content/weekly'),
    weekKeys: opt('game/weekly'),
    free: opt('content/freePlay'),
    hell: opt('content/hell'),
    sync: opt('leaderboard/LeaderboardSync'),
  };
}

/** Plays `sessions` random games with one build and checks the stored text after each step. */
async function soak(root: string, sessions: number, seed: number) {
  const build = loadBuild(root);
  const random = seeded(seed);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  const spy = jest.spyOn(Math, 'random').mockImplementation(random);
  await AsyncStorage.clear();

  const box: { progress: any; game: any } = { progress: null, game: null };
  const Probe = () => { box.progress = build.provider.useProgress(); return null; };
  const Game = (props: any) => { box.game = build.game.useGame(props); return null; };
  const App = ({ open }: { open: any }) => (
    <build.provider.ProgressProvider>
      <Probe />
      {build.sync ? <build.sync.LeaderboardSync /> : null}
      {open ? <Game key={open.key} mode={open.mode} puzzle={open.puzzle} date={open.date} /> : null}
    </build.provider.ProgressProvider>
  );

  const covered = new Set<string>();
  const bad: string[] = [];
  let checks = 0, solves = 0, restarts = 0, warnings = 0;
  const check = async (step: string) => {
    await flush();
    const raw = await readRaw();
    if (!raw) return;
    checks += 1;
    const stored = JSON.parse(raw);
    for (const field of NEWER_FIELDS) if (isSet(stored[field])) covered.add(field);
    const dropped = droppedBy(raw);
    if (dropped.length) bad.push(`${step}: ${dropped.join(',')}`);
  };

  let ui = render(<App open={null} />);
  await check('start');
  const modes = ['campaign', 'daily', 'archive', build.weekly && 'weekly', build.free && 'free', build.hell && 'hell']
    .filter(Boolean) as string[];

  for (let session = 0; session < sessions; session += 1) {
    const mode = modes[session % modes.length]!;
    let puzzle: any; let date: string | undefined;
    if (mode === 'campaign') {
      puzzle = build.puzzles.getPuzzleById(pick(build.campaign.CAMPAIGN_PUZZLE_IDS));
    } else if (mode === 'daily') {
      date = build.dateKeys.getLocalDateKey(); puzzle = build.daily.getDailyPuzzle(date);
    } else if (mode === 'archive') {
      date = build.dateKeys.getLocalDateKey(new Date(Date.now() - DAY * (1 + Math.floor(random() * 60))));
      puzzle = build.daily.getDailyPuzzle(date);
    } else if (mode === 'weekly') {
      date = build.weekKeys.getWeekKey(); puzzle = build.weekly.getWeeklyPuzzle(date);
    } else if (mode === 'free') {
      const size = pick(build.free.FREE_PLAY_SIZES as number[]);
      const terrains = ['obstacle', 'station', 'ice', 'bridge'].filter(() => random() < 0.5);
      puzzle = build.free.getGeneratedFreePuzzleById(build.free.newFreePuzzleId({ size, terrains }, random));
    } else {
      puzzle = build.hell.getGeneratedHellPuzzleById(
        build.hell.getHellPuzzleId(box.progress.progress.hellCleared + 1));
    }
    const open = { key: `s${session}`, mode, puzzle, date };
    ui.rerender(<App open={open} />);
    await flush();

    const cells = puzzle.rows * puzzle.columns;
    const send = async (action: any) => { act(() => box.game.dispatch(action)); await check(`${mode} ${action.type}`); };
    for (let move = 0; move < 10; move += 1) {
      const roll = random();
      if (roll < 0.3) {
        await send({ type: 'selectTool', tool: pick(['rail', 'empty', 'erase']) });
        await send({ type: 'paintCell', index: Math.floor(random() * cells) });
      } else if (roll < 0.6) {
        await send({ type: 'selectTool', tool: 'rail' });
        const path = [Math.floor(random() * cells)];
        for (let step = 0; step < 5; step += 1) {
          const at = path[path.length - 1]!; const row = Math.floor(at / puzzle.columns); const col = at % puzzle.columns;
          const next = pick([[row - 1, col], [row + 1, col], [row, col - 1], [row, col + 1]]);
          if (next[0]! >= 0 && next[0]! < puzzle.rows && next[1]! >= 0 && next[1]! < puzzle.columns) {
            path.push(next[0]! * puzzle.columns + next[1]!);
          }
        }
        await send({ type: 'drawPath', indices: path, reverseErases: random() < 0.3 });
      } else if (roll < 0.7) {
        await send({ type: 'fillLine', axis: pick(['row', 'column']), index: Math.floor(random() * puzzle.rows) });
      } else if (roll < 0.85 && build.hints.getHintAction) {
        const hint = build.hints.getMostObviousHint(puzzle, box.game.state.grid, 'fr');
        const action = build.hints.getHintAction(puzzle, box.game.state.grid, hint);
        if (action) await send({ type: 'setCell', ...action });
      } else {
        await send({ type: pick(['undo', 'redo', 'restart']) });
      }
      // Time passes; now and then the clock jumps, also backwards and across New Year (2026-W53).
      const jump = random();
      const shift = jump < 0.1 ? -Math.floor(random() * 3 * DAY) : jump < 0.2 ? Math.floor(random() * 5 * DAY) : 1500;
      jest.setSystemTime(Date.now() + shift);
    }
    if (random() < 0.7) {
      const before = box.game.completionDurationMs;
      if (puzzle.solution) {
        await send({ type: 'restart' });
        await send({ type: 'selectTool', tool: 'rail' });
        await send({ type: 'drawPath', indices: puzzle.solution.map((p: any) => p.row * puzzle.columns + p.column) });
        if (box.game.analysis.isSolved && box.game.completionDurationMs !== before) solves += 1;
      } else {
        // Builds without a stored route: the same provider call recordCompletion makes.
        const ms = Math.floor(random() * 600000); const p = box.progress;
        await act(async () => {
          if (mode === 'campaign') await p.completeCampaign(puzzle.id, pick([1, 2, 3]));
          else if (mode === 'daily') await p.completeDaily(date, puzzle.id, ms);
          else if (mode === 'archive') await p.completeArchive(date, puzzle.id, ms);
          else if (mode === 'weekly') await p.completeWeekly(date, puzzle.id, ms);
          else if (mode === 'free') await p.completeFree(puzzle.id);
          else await p.completeHell(puzzle.id);
        });
        solves += 1;
        await check(`${mode} complete`);
      }
    }
    ui.rerender(<App open={null} />);
    if (random() < 0.3 && root === HEAD_ROOT) {
      const code = importSaveCode(exportSaveCode(box.progress.progress));
      if (code.ok) await act(async () => { await box.progress.replaceProgress(code.document); });
      await check('save code round trip');
    }
    if (random() < 0.4) {
      ui.unmount();
      ui = render(<App open={null} />);
      restarts += 1;
      await check('app restart');
      if (box.progress.storageError) warnings += 1;
    }
  }
  ui.unmount();
  spy.mockRestore();
  return { covered, bad, checks, solves, restarts, warnings };
}

describe('CR-D-18', () => {
  it('L0-a current build: play never stores a value the loader drops', async () => {
    const result = await soak(HEAD_ROOT, 72, 18);
    say('[L0-a] writer = current build, 72 random sessions over 6 modes');
    say(`  stored texts checked: ${result.checks}, solved: ${result.solves}, app restarts: ${result.restarts}, load warnings: ${result.warnings}`);
    say(`  newer fields stored with a real value: ${[...result.covered].sort().join(', ')}`);
    say(`  stored texts holding a value the loader drops: ${result.bad.length} ${result.bad.slice(0, 5).join(' | ')}`);
    expect([...result.covered].sort()).toEqual([...NEWER_FIELDS].sort());
    expect(result.bad).toEqual([]);
  });

  it('L0-b earlier builds: the current loader keeps everything they stored', async () => {
    const builds = readdirSync(OLD_ROOT);
    say('[L0-b] writer = earlier builds of the app, reader = current loader');
    const allBad: string[] = [];
    for (const sha of builds) {
      const result = await soak(join(OLD_ROOT, sha, 'src'), 18, 7);
      say(`  ${sha}: checked ${result.checks}, solved ${result.solves}, newer fields written ${result.covered.size}, dropped values: ${result.bad.length} ${result.bad.slice(0, 3).join(' | ')}`);
      allBad.push(...result.bad.map((line) => `${sha} ${line}`));
    }
    expect(builds.length).toBeGreaterThan(5);
    expect(allBad).toEqual([]);
  });

  function richSave() {
    const grid = [{ kind: 'unknown' }, { kind: 'rail', connections: ['west', 'east'] }] as any;
    return {
      ...createEmptyProgress(),
      completedCampaignIds: ['campaign-001'], campaignStars: { 'campaign-001': 3 as const },
      archiveDraft: { date: '2026-12-01', puzzleId: 'daily-2026-12-01', grid, startedAtMs: 1 },
      archiveBestTimes: { '2026-12-02': 5000 },
      weeklyDraft: { week: '2026-W51', puzzleId: 'weekly-2026-W51', grid, elapsedMs: 10 },
      weeklyBestTimes: { '2026-W50': 90000 },
      freeDraft: { puzzleId: 'free-6x6-n-abc', grid, elapsedMs: 10 }, freeSolves: { '6x6': 7 },
      hellCleared: 12, hellDraft: { puzzleId: 'hell-13', grid, elapsedMs: 10 },
      ticketDay: { date: '2026-12-19', startTickets: 40 }, playerId: 'abcdefghijklmnopqrstuvwx',
    };
  }
  const storageOf = (raw: string) => ({ getItem: async () => raw, setItem: async () => undefined });

  it('L0-c a cut-short write or an altered save code cannot leave such a value in storage', async () => {
    const raw = serializeProgress(richSave());
    let silent = 0;
    for (let length = 0; length < raw.length; length += 1) {
      const result = await loadProgress(storageOf(raw.slice(0, length)));
      if (!result.warning) silent += 1;
    }
    say(`[L0-c] cut-short stored text: ${raw.length} prefixes, loaded without a warning: ${silent}`);
    expect(silent).toBe(0);

    const code = exportSaveCode(richSave()); const start = 'TRAINTRACK1.'.length;
    let accepted = 0, lossy = 0, badAfterImport = 0;
    for (let at = start; at < code.length; at += 1) {
      for (const letter of ['A', 'b', '3', '/']) {
        if (code[at] === letter || code[at] === '=') continue;
        const altered = code.slice(0, at) + letter + code.slice(at + 1);
        const result = importSaveCode(altered);
        if (!result.ok) continue;
        accepted += 1;
        if (canon(result.document) !== canon(richSave())) lossy += 1;
        // What replaceProgress would store is read back unchanged.
        if (droppedBy(serializeProgress(result.document)).length) badAfterImport += 1;
      }
    }
    say(`[L0-c] save codes with one altered character: accepted ${accepted} (content differs in ${lossy}); stored text the loader would drop from afterwards: ${badAfterImport}`);
    expect(badAfterImport).toBe(0);
  });

  it('L2 (state injection, no producer): hand-edited values are reset with no warning', async () => {
    const { ProgressProvider, useProgress } = require(join(HEAD_ROOT, 'state/ProgressProvider'));
    const invalid: Record<string, unknown> = {
      campaignStars: { 'campaign-001': 7 }, archiveDraft: { date: '2026-12-01', grid: 'x' },
      archiveBestTimes: { '2026-12-02': '5000' }, weeklyDraft: { week: '2026-W99' },
      weeklyBestTimes: { '2026-W50': '90000' }, freeDraft: { puzzleId: 'free-6x6-n-abc', grid: 'x' },
      freeSolves: { '6x6': '7' }, hellCleared: '12', hellDraft: { puzzleId: 'hell-13', grid: 'x' },
      ticketDay: { date: 'hier', startTickets: 40 }, playerId: 'NOT VALID',
    };
    const controls: Record<string, unknown> = {
      dailyBestTimes: { '2026-12-02': '5000' }, campaignDrafts: { a: { puzzleId: 'a', grid: 'x' } },
      completedCampaignIds: 'x',
    };
    // Positive control for the L0 check: it does report every one of these values.
    const seen = Object.entries(invalid).filter(([field, value]) =>
      droppedBy(JSON.stringify({ ...richSave(), [field]: value })).join() === field).length;
    say(`[control] L0 check applied to ${Object.keys(invalid).length} hand-edited saves: reports ${seen}; to the unedited save: reports ${droppedBy(serializeProgress(richSave())).length}`);
    expect(seen).toBe(NEWER_FIELDS.length);
    say('[L2] stored text edited by hand, then app start and one ordinary change');
    let box: any;
    const Probe = () => { box = useProgress(); return null; };
    const run = async (field: string, value: unknown) => {
      await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify({ ...richSave(), [field]: value }));
      const ui = render(<ProgressProvider><Probe /></ProgressProvider>);
      await flush();
      const warning = box.storageError;
      await act(async () => { await box.setSoundEnabled(!box.progress.settings.soundEnabled); });
      const after = JSON.parse((await readRaw())!)[field];
      ui.unmount();
      say(`  ${field}: ${JSON.stringify(value)} -> stored after next change ${JSON.stringify(after)}; warning: ${warning ?? 'none'}`);
      return warning;
    };
    for (const [field, value] of Object.entries(invalid)) expect(await run(field, value)).toBeNull();
    say('  controls (original fields):');
    for (const [field, value] of Object.entries(controls)) expect(await run(field, value)).not.toBeNull();
  });
});
