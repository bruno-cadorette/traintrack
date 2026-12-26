/**
 * CR-D-25: setting the device clock back during a timed game records a best time of 0.
 *
 * Level 0/1. The whole real app (App.tsx: ProgressProvider, storage queue, navigation,
 * HomeScreen, GameScreen, useGame, LeaderboardSync, achievements) is mounted and driven
 * only through its buttons. The only "help" is jest's fake clock: `playFor` lets time
 * pass, `setClockBack` is the user (or automatic time) changing the device clock.
 * No progress document is hand-built beyond "the tutorial was already seen", and every
 * restart loads exactly the bytes that the app itself wrote.
 *
 * The tests assert what the app really does. A line starting with "BUG" is the wrong
 * outcome; a line starting with "CONTROL" is the same game without a clock change.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';

import App from '../App';
import { getUnlockedAchievementIds } from '../src/game/achievements';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.setTimeout(30_000);

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const START = new Date('2026-03-10T10:00:00.000Z'); // a Tuesday, week 2026-W11
const DAY = '2026-03-10';
const WEEK = '2026-W11';

const sent: { tickets: number; dayTickets: number }[] = [];
const log = (line: string) => process.stdout.write(`    ${line}\n`);

async function runTimers(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

/**
 * Time passes with the game open. Only the last second runs frame by frame: the rest
 * goes by at once, as when the phone sleeps, because each idle animation frame is slow
 * to simulate and none of them reads or writes the progress.
 */
async function playFor(ms: number) {
  jest.setSystemTime(Date.now() + ms - SECOND);
  await runTimers(SECOND);
}

/** The device clock jumps; timers and the running app are untouched. */
function setClockBack(ms: number) {
  jest.setSystemTime(Date.now() - ms);
}

async function press(target: Parameters<typeof fireEvent.press>[0]) {
  await act(async () => {
    fireEvent.press(target);
  });
  await runTimers(20);
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);
}

/** What the closed app left in storage, for the test that launches it again. */
let disk: string | null = null;

async function closeApp() {
  await runTimers(100);
  disk = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
}

function newPlayer(): string {
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  document.settings.language = 'en';
  document.settings.playerName = 'Probe';
  return serializeProgress(document);
}

/** Starts from `bytes`, by default a new player who has seen the tutorial. */
async function launchApp(bytes = newPlayer()) {
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, bytes);
  render(<App />);
  await runTimers(300);
}

/** Closes the introduction card of a special ground, if the board has one. */
async function closeIntro() {
  for (let i = 0; i < 6; i += 1) {
    const ok = screen.queryByText(/^(Got it|OK|Let’s go|Let's go|Continue|Understood)!?$/i);
    if (!ok) {
      return;
    }
    await press(ok);
  }
}

/** Lets the train run (a few seconds) and the leaderboard send its update (2 s). */
async function trainArrives() {
  for (let i = 0; i < 40; i += 1) {
    await runTimers(250);
    if (screen.queryByText('Play again') || !hintButton()) {
      break;
    }
  }
  await runTimers(2500);
}

const hintButton = () => screen.queryByLabelText('Hint');

/** Presses the Hint button; stops after `limit` moves or when the board is solved. */
async function pressHints(limit: number, isSolved: () => Promise<boolean>): Promise<number> {
  let moves = 0;
  while (moves < limit && !(await isSolved())) {
    await press(hintButton()!);
    moves += 1;
  }
  return moves;
}

const dailySolved = async () => (await stored()).dailyBestTimes[DAY] !== undefined;

beforeEach(async () => {
  jest.useFakeTimers({ now: START });
  sent.length = 0;
  // The leaderboard is never contacted: every request is answered here.
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    if (init?.body) {
      sent.push(JSON.parse(String(init.body)));
    }
    return { ok: true, status: 200, json: async () => ({}) } as Response;
  }) as unknown as typeof fetch;
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

async function openDaily() {
  await press(screen.getByLabelText('Daily puzzle'));
  await closeIntro();
}

async function report(label: string) {
  const doc = await stored();
  const out = {
    dailyBest: doc.dailyBestTimes[DAY],
    completed: doc.completedDaily[DAY] !== undefined,
    express: getUnlockedAchievementIds(doc).includes('express'),
    tickets: getEarnedTickets(doc),
    sentTickets: sent[sent.length - 1]?.tickets,
  };
  log(`${label}: ${JSON.stringify(out)}`);
  return out;
}

describe('daily game', () => {
  it('CONTROL: five minutes of play are recorded as five minutes', async () => {
    await launchApp();
    await openDaily();
    await pressHints(2, dailySolved);
    await playFor(5 * MINUTE);
    await pressHints(60, dailySolved);
    await trainArrives();

    const out = await report('CONTROL no clock change');
    expect(out.dailyBest).toBeGreaterThanOrEqual(5 * MINUTE);
    expect(out).toMatchObject({ completed: true, express: false, tickets: 45, sentTickets: 45 });
  });

  it('BUG: the clock is set back 10 minutes during the game', async () => {
    await launchApp();
    await openDaily();
    await pressHints(2, dailySolved);
    await playFor(5 * MINUTE);
    setClockBack(10 * MINUTE);
    await pressHints(60, dailySolved);
    await trainArrives();

    // What the player sees on the summary screen after the train has arrived.
    log(`summary screen shows 00:00: ${screen.queryAllByText('00:00').length > 0}`);
    expect(screen.queryAllByText('00:00').length).toBeGreaterThan(0);

    const out = await report('BUG clock back 10 min');
    expect(out).toEqual({
      dailyBest: 0,
      completed: true,
      express: true,
      tickets: 105,
      sentTickets: 105,
    });
    await closeApp();
  });

  it('BUG: it is permanent: the next launch still has 0 as the best time', async () => {
    await launchApp(disk!);
    await press(screen.getByLabelText('Statistics'));
    log(`after restart, statistics tile: ${screen.getByLabelText(/^Best time/).props.accessibilityLabel}`);
    expect(screen.getByLabelText('Best time : 00:00')).toBeTruthy();
    expect((await stored()).dailyBestTimes[DAY]).toBe(0);
  });

  it('BUG: a fast clock is corrected while the app is closed', async () => {
    // Opened with a clock 10 minutes fast; the draft keeps that absolute start time.
    jest.setSystemTime(START.getTime() + 10 * MINUTE);
    await launchApp();
    await openDaily();
    await pressHints(2, dailySolved);
    await playFor(3 * MINUTE);
    expect((await stored()).dailyDraft!.startedAtMs).toBeGreaterThan(START.getTime());
    await closeApp();
  });

  it('BUG: … and the game finished after the correction', async () => {
    // Automatic time has put the clock right: it is 10:03 again, not 10:13.
    jest.setSystemTime(START.getTime() + 3 * MINUTE);
    const draft = (JSON.parse(disk!) as ProgressDocument).dailyDraft!;
    log(`draft start is ${(draft.startedAtMs - Date.now()) / 1000} s in the future at reopening`);
    await launchApp(disk!);
    await openDaily();
    await playFor(2 * MINUTE);
    await pressHints(60, dailySolved);
    await trainArrives();

    const out = await report('BUG clock corrected between two sessions');
    expect(out).toMatchObject({ dailyBest: 0, express: true, tickets: 105 });
  });

  it('BUG: a smaller correction does not give 0 but still unlocks Express', async () => {
    await launchApp();
    await openDaily();
    await pressHints(2, dailySolved);
    await playFor(5 * MINUTE);
    setClockBack(4.5 * MINUTE);
    await pressHints(60, dailySolved);
    await trainArrives();

    const out = await report('BUG clock back 4 min 30 s after 5 min');
    expect(out.dailyBest).toBeGreaterThan(0);
    expect(out.dailyBest).toBeLessThan(MINUTE);
    expect(out).toMatchObject({ express: true, tickets: 105 });
  });
});

describe('replays', () => {
  async function solveThenReplay(
    open: () => Promise<void>,
    best: (doc: ProgressDocument) => number | undefined,
    draft: (doc: ProgressDocument) => unknown,
    clockBackMs: number,
  ) {
    await launchApp();
    await open();
    await closeIntro();
    await pressHints(2, async () => best(await stored()) !== undefined);
    await playFor(5 * MINUTE);
    if (clockBackMs) {
      setClockBack(clockBackMs);
    }
    await pressHints(200, async () => best(await stored()) !== undefined);
    const first = best(await stored());
    await trainArrives();

    // "Play again" on the result window, then an honest and much faster game.
    await press(screen.getByText('Play again'));
    // Every unsolved move saves the draft; solving the board removes it.
    let presses = 0;
    do {
      await press(hintButton()!);
      presses += 1;
    } while (draft(await stored()) !== null && presses < 200);
    await trainArrives();
    expect(screen.getByText('Play again')).toBeTruthy(); // solved again
    return { first, replayMoves: presses, afterFasterReplay: best(await stored()) };
  }

  const openWeekly = () => press(screen.getByLabelText('Weekly challenge'));
  const openArchive = async () => {
    await press(screen.getByLabelText('Archive'));
    await press(screen.getByLabelText(/^(2026-03-08|March 8|Sunday, March 8|8 March).*:/));
  };

  it('CONTROL weekly game: a faster replay replaces the time', async () => {
    const best = (doc: ProgressDocument) => doc.weeklyBestTimes[WEEK];
    const control = await solveThenReplay(openWeekly, best, (doc) => doc.weeklyDraft, 0);
    log(`CONTROL weekly: ${JSON.stringify(control)}`);
    expect(control.first).toBeGreaterThanOrEqual(5 * MINUTE);
    expect(control.afterFasterReplay).toBeLessThan(control.first!);
    expect(control.afterFasterReplay).toBeGreaterThan(0);
  });

  it('BUG weekly game: 0 is recorded and an honest faster replay is refused', async () => {
    const best = (doc: ProgressDocument) => doc.weeklyBestTimes[WEEK];
    const bug = await solveThenReplay(openWeekly, best, (doc) => doc.weeklyDraft, 10 * MINUTE);
    log(`BUG weekly, clock back 10 min: ${JSON.stringify(bug)}`);
    expect(bug).toMatchObject({ first: 0, afterFasterReplay: 0 });
  });

  it('BUG archive game: 0 is recorded and an honest faster replay is refused', async () => {
    const best = (doc: ProgressDocument) => doc.archiveBestTimes['2026-03-08'];
    const bug = await solveThenReplay(openArchive, best, (doc) => doc.archiveDraft, 10 * MINUTE);
    log(`BUG archive, clock back 10 min: ${JSON.stringify(bug)}`);
    expect(bug).toMatchObject({ first: 0, afterFasterReplay: 0 });
  });
});
