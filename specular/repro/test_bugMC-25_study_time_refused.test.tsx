/**
 * MC-25: the play time of a board that was only studied is refused by keepsDraft
 * when the mode's single draft slot holds another started board.
 *
 * Level 0, black box: the whole <App /> with its real navigation, provider and
 * storage code. Every draft is made by the app itself, through its own buttons
 * (a hint puts a mark on the board, so it is an ordinary move). Only the date,
 * the timers and AsyncStorage are the project's usual test doubles; no source
 * change, no injected draft.
 *
 * Run with test_bugMC-25_run.sh, which copies this file into <checkout>/tests.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';

import App from '../App';
import { t } from '../src/app/locale';
import { navigationRef } from '../src/app/navigation';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

jest.setTimeout(300_000);

const MINUTE = 60_000;
const STUDY = 5 * MINUTE;
const language = createEmptyProgress().settings.language;
const label = (key: Parameters<typeof t>[1]) => t(language, key);
const originalFetch = globalThis.fetch;
let screen: ReturnType<typeof render>;

const report = (line: string) => process.stdout.write(`[MC-25] ${line}\n`);

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/** Presses a button of the app, then lets the screen transition end. */
async function press(name: string | RegExp) {
  const found = screen.getAllByLabelText(name);
  fireEvent.press(found[found.length - 1]!);
  await pass(1000);
}

/** Presses a button that only has its visible text, as in the result dialog. */
async function pressText(text: string) {
  fireEvent.press(screen.getByText(text));
  await pass(1000);
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

/** Launches the app at a local time, as after the phone closed it. */
async function launch(at: Date) {
  jest.setSystemTime(at);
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

async function close() {
  await pass(1000);
  screen.unmount();
}

const hint = () => press(label('hint'));
const back = () => press(label('previousScreen'));
const route = () => navigationRef.getCurrentRoute()!;

/** The time shown to the player above the board. */
function shownTime(): string {
  const prefix = t(language, 'elapsedTimeAccessibility', { time: '' });
  const nodes = screen.getAllByLabelText(new RegExp(`^${prefix}`));
  return (nodes[nodes.length - 1]!.props.accessibilityLabel as string).slice(prefix.length);
}

/** Presses the hint button until `done`; each press takes one second. */
async function hintUntil(done: (document: ProgressDocument) => boolean): Promise<number> {
  for (let presses = 1; presses <= 400; presses += 1) {
    await hint();
    if (done(await stored())) {
      return presses;
    }
  }
  throw new Error('the hints did not solve the board');
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  await AsyncStorage.clear();
  // A player who has seen the tutorial and the ground introductions, nothing else.
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
});

/** Two visits of five minutes to this week's board, then it is solved. */
async function studyThenSolveThisWeek() {
  await launch(new Date(2026, 10, 9, 12)); // Monday of 2026-W46
  const shown: string[] = [];
  for (let visit = 0; visit < 2; visit += 1) {
    await press(label('weeklyChallenge'));
    expect(route().params).toMatchObject({ mode: 'weekly', date: '2026-W46' });
    shown.push(shownTime());
    await pass(STUDY);
    shown.push(shownTime());
    await back();
    expect(route().name).toBe('Home');
  }
  const afterStudy = (await stored()).weeklyDraft;
  await press(label('weeklyChallenge'));
  shown.push(shownTime());
  const presses = await hintUntil((document) => document.weeklyBestTimes['2026-W46'] !== undefined);
  // The app is closed and opened again: what is left is what the player keeps.
  await close();
  await launch(new Date(2026, 10, 9, 18));
  const best = (await stored()).weeklyBestTimes['2026-W46']!;
  const home = JSON.stringify(screen.toJSON());
  const homeTime = new RegExp(
    t(language, 'weeklyTime', { time: '@' }).replace('@', '([0-9:]+)'),
  ).exec(home)?.[1];
  await close();
  return { afterStudy, best, homeTime, presses, shown };
}

describe('weekly challenge (the counterexample)', () => {
  it('control: the time of both visits counts when the slot is free', async () => {
    const run = await studyThenSolveThisWeek();
    report(`weekly, free slot      : timer at open/leave = ${run.shown.join(' ')}`);
    report(`weekly, free slot      : draft after study = ${run.afterStudy?.week} ${run.afterStudy?.elapsedMs} ms untouched=${run.afterStudy?.untouched}`);
    report(`weekly, free slot      : best time stored = ${run.best} ms, Home shows ${run.homeTime} (${run.presses} moves)`);
    expect(run.best).toBeGreaterThanOrEqual(2 * STUDY);
  });

  it('BUG: the time of both visits is lost when last week’s unfinished board is in the slot', async () => {
    await launch(new Date(2026, 10, 6, 12)); // Friday of 2026-W45
    await press(label('weeklyChallenge'));
    expect(route().params).toMatchObject({ mode: 'weekly', date: '2026-W45' });
    await hint();
    await back();
    await close();
    const lastWeek = (await stored()).weeklyDraft!;
    expect(lastWeek.week).toBe('2026-W45');
    expect(lastWeek.untouched).toBeUndefined();

    const run = await studyThenSolveThisWeek();
    report(`weekly, last week's in : timer at open/leave = ${run.shown.join(' ')}`);
    report(`weekly, last week's in : draft after study = ${run.afterStudy?.week} ${run.afterStudy?.elapsedMs} ms untouched=${run.afterStudy?.untouched}`);
    report(`weekly, last week's in : best time stored = ${run.best} ms, Home shows ${run.homeTime} (${run.presses} moves)`);
    // What the player really spent on the board is more than ten minutes.
    expect(run.best).toBeGreaterThanOrEqual(2 * STUDY);
  });
});

/** Opens an archive day from the archive calendar. */
async function openDay(date: string) {
  const pattern = t(language, 'archiveDayAccessibility', { date, status: '@' }).split('@')[0]!;
  await press(new RegExp(`^${pattern}`));
  expect(route().params).toMatchObject({ mode: 'archive', date });
}

async function studyThenSolveDay(date: string) {
  await openDay(date);
  await pass(STUDY);
  await back();
  await openDay(date);
  const shown = shownTime();
  await hintUntil((document) => document.archiveBestTimes[date] !== undefined);
  const best = (await stored()).archiveBestTimes[date]!;
  await close();
  return { best, shown };
}

describe('archive day', () => {
  it('control: the time runs from the first opening when the slot is free', async () => {
    await launch(new Date(2026, 10, 6, 12));
    await press(label('archiveTitle'));
    const run = await studyThenSolveDay('2026-11-04');
    report(`archive, free slot     : timer at 2nd open = ${run.shown}, best time stored = ${run.best} ms`);
    expect(run.best).toBeGreaterThanOrEqual(STUDY);
  });

  it('BUG: it starts again at each opening when another day was started', async () => {
    await launch(new Date(2026, 10, 6, 12));
    await press(label('archiveTitle'));
    await openDay('2026-11-03');
    await hint();
    await back();
    const run = await studyThenSolveDay('2026-11-04');
    report(`archive, other day in  : timer at 2nd open = ${run.shown}, best time stored = ${run.best} ms`);
    expect(run.best).toBeGreaterThanOrEqual(STUDY);
  });
});

/** Clears Inferno level 1, then studies level 2 for five minutes and opens it again. */
async function studyLevelTwo(replayLevelOne: boolean): Promise<string> {
  await launch(new Date(2026, 10, 6, 12));
  await press(label('hellTitle'));
  await hintUntil((document) => document.hellCleared === 1);
  // The result dialog opens once the train has run the track.
  await pass(20_000);
  if (replayLevelOne) {
    // Replay, one move, and out.
    await pressText(label('replay'));
    await hint();
    await back();
  } else {
    await pressText(label('backToMenu'));
  }
  const slot = (await stored()).hellDraft;
  await press(label('hellTitle'));
  const level = (route().params as { puzzleId: string }).puzzleId;
  await pass(STUDY);
  await back();
  await press(label('hellTitle'));
  const shown = shownTime();
  report(`inferno, slot=${slot?.puzzleId ?? 'free'} : ${level} timer at 2nd open = ${shown}`);
  await close();
  return shown;
}

describe('Inferno level', () => {
  it('control: the time is kept when the slot is free', async () => {
    expect(await studyLevelTwo(false)).toMatch(/^0?5:/);
  });

  it('BUG: the time is lost when a replay of the previous level was started', async () => {
    expect(await studyLevelTwo(true)).toMatch(/^0?5:/);
  });
});
