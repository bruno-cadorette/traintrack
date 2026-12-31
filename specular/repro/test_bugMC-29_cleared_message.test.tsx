/*
 * MC-29: an older slow write that lands clears the message that a newer change is not saved.
 *
 * The real App (navigation, screens, ProgressProvider, write queue), driven by button presses.
 * The only thing controlled is how long AsyncStorage.setItem takes ("Level 1", timing help).
 * No source is patched, no state is injected, no write is made to fail in the main scenarios.
 *
 * The tests assert the BUG: they pass when it is present. Run with test_bugMC-29_run.sh.
 */
import type * as Rtl from '@testing-library/react-native';

const KEY = '@traintrack/progress-v2'; // checked against PROGRESS_STORAGE_KEY below
const RETURN = 'Retour à la campagne';
const SAVE_FAILED = /dernière modification n’a pas pu être sauvegardée/;

type Outcome = { afterMs: number } | 'never' | 'reject';
type Settings = Record<string, unknown>;
type Doc = { settings: Settings; completedCampaignIds: string[]; campaignDrafts: Settings };

/** What the phone's flash memory holds: it outlives the app's process. */
const disk = new Map<string, string>();
/** How long each coming write takes, in order; then `usual`. */
let plan: Outcome[] = [];
let usual: Outcome = { afterMs: 0 };
let running = 0; // the process now running: a killed one cannot write any more
let writes: string[] = [];
let clock0 = 0;

const at = () => `t=${String(Math.round((Date.now() - clock0) / 1000)).padStart(3)}s`;
const log: string[] = [];
const say = (line: string) => log.push(line);

/** `clearAllTimers` also puts the fake clock back to its start: keep the time. */
function dropTimers() {
  const now = Date.now();
  jest.clearAllTimers();
  jest.setSystemTime(now);
}

/** Starts the app as a new process: every module is loaded again, only `disk` is kept. */
async function launch() {
  jest.resetModules();
  const process = ++running;
  const AsyncStorage = require('@react-native-async-storage/async-storage');
  const storage = AsyncStorage.default ?? AsyncStorage;
  storage.getItem.mockImplementation(async (key: string) => disk.get(key) ?? null);
  storage.setItem.mockImplementation(async (key: string, value: string) => {
    const outcome = plan.shift() ?? usual;
    const n = writes.push(value);
    say(`${at()}  storage: write ${n} starts`);
    if (outcome === 'reject') {
      throw new Error('disk full');
    }
    if (outcome === 'never') {
      await new Promise(() => undefined);
    } else if (outcome.afterMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, outcome.afterMs));
    }
    if (process !== running) {
      return;
    }
    disk.set(key, value);
    say(`${at()}  storage: write ${n} landed`);
  });
  const rtl = require('@testing-library/react-native/pure') as typeof Rtl;
  const { default: App } = require('../App');
  const { createElement } = require('react');
  const { navigationRef } = require('../src/app/navigation');
  const screen = rtl.render(createElement(App));
  const pass = (ms: number) =>
    rtl.act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });
  rtl.act(() => {
    rtl.fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
  const told = () => screen.queryAllByText(SAVE_FAILED).length > 0;
  let last = told();
  return {
    screen,
    told,
    /** Lets time pass by steps of 0.5 s, noting each change of what the player reads. */
    async wait(ms: number) {
      for (let left = ms; left > 0; left -= 500) {
        await pass(Math.min(500, left));
        if (told() !== last) {
          last = told();
          say(`${at()}  SCREEN: "not saved" message ${last ? 'SHOWN' : 'GONE'}`);
        }
      }
    },
    press: (role: 'button' | 'switch', name: string) =>
      rtl.act(() => {
        rtl.fireEvent.press(screen.getAllByRole(role, { name })[0]);
      }),
    go: (name: string, params: object) => rtl.act(() => navigationRef.navigate(name, params)),
  };
}

/** The system (or the player, from the recent apps) ends the process: no cleanup runs. */
function kill() {
  running++;
  dropTimers();
  say(`${at()}  the app's process is killed`);
}

const stored = () => JSON.parse(disk.get(KEY)!) as Doc;
const holds = (document: Doc) =>
  `sound=${document.settings.soundEnabled} vibration=${document.settings.vibrationEnabled}`;

jest.setTimeout(60_000);
const originalFetch = globalThis.fetch;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline'); // nothing may reach a real server
  }) as never;
  disk.clear();
  plan = [];
  usual = { afterMs: 0 };
  writes = [];
  log.length = 0;
  const storage = require('../src/storage/progressStorage');
  const { TERRAINS } = require('../src/game/types');
  expect(storage.PROGRESS_STORAGE_KEY).toBe(KEY);
  const document = storage.createEmptyProgress();
  document.tutorialSeen = true;
  document.seenTerrains = [...TERRAINS];
  disk.set(KEY, storage.serializeProgress(document));
});

afterEach(() => {
  process.stdout.write(`\n--- ${expect.getState().currentTestName}\n${log.join('\n')}\n`);
  running++;
  jest.clearAllTimers();
  jest.useRealTimers();
  globalThis.fetch = originalFetch;
});

/** Opens the app and its settings, everything written so far being stored. */
async function openSettings() {
  const app = await launch();
  await app.press('button', 'Configuration');
  await app.wait(2000);
  writes = [];
  log.length = 0;
  clock0 = Date.now();
  return app;
}

/** Counterexample steps 6 and 9: two settings, 2 s apart, then back to the menu. */
async function changeTwoSettings(app: Awaited<ReturnType<typeof launch>>) {
  say(`${at()}  player: turns the sound off`);
  await app.press('switch', 'Effets sonores');
  await app.wait(2000);
  say(`${at()}  player: turns the vibration off`);
  await app.press('switch', 'Vibration');
  await app.press('button', 'Fermer les paramètres');
}

describe('Level 0: storage that answers at once', () => {
  it('does not trigger: no write is ever slow', async () => {
    const app = await openSettings();
    await changeTwoSettings(app);
    await app.wait(60_000);
    expect(app.told()).toBe(false);
    expect(holds(stored())).toBe('sound=false vibration=false');
  });
});

describe('Level 1: storage that takes its time', () => {
  it('A. each write takes 15 s: message withdrawn, app closed, the change is lost', async () => {
    const app = await openSettings();
    usual = { afterMs: 15_000 };
    await changeTwoSettings(app); // t=2
    await app.wait(12_500); // t=14.5: both changes are older than 10 s
    expect(app.told()).toBe(true);

    await app.wait(5_500); // t=20: write 1 landed at t=15, write 2 is under way
    say(`${at()}  stored: ${holds(stored())}`);
    expect(holds(stored())).toBe('sound=false vibration=true');
    expect(app.told()).toBe(false); // BUG: 18 s old, not stored, and nothing says so
    kill();

    usual = { afterMs: 0 };
    const again = await launch();
    await again.press('button', 'Configuration');
    await again.wait(1000);
    const shown = (name: string) =>
      again.screen.getByRole('switch', { name }).props.accessibilityState.checked;
    say(`after reopening: settings show: sound=${shown('Effets sonores')} vibration=${shown('Vibration')}`);
    expect(shown('Effets sonores')).toBe(false);
    expect(shown('Vibration')).toBe(true); // the second change is lost for good
    expect(again.told()).toBe(false); // and it is never mentioned
  });

  it('B. a campaign level is won while the storage is slow: the win is lost unannounced', async () => {
    const { CAMPAIGN_LEVELS } = require('../src/content/campaignLevels');
    const puzzleId = CAMPAIGN_LEVELS[0].id as string;
    const hints = async (count: number) => {
      const app = await launch();
      await app.go('Game', { mode: 'campaign', puzzleId });
      await app.wait(1000);
      /** Whether the last save asked for, stored or not, holds the win. */
      const won = () =>
        writes.length > 0 &&
        (JSON.parse(writes[writes.length - 1]) as Doc).completedCampaignIds.includes(puzzleId);
      let used = 0;
      while (used < count && !won()) {
        await app.press('button', 'Indice');
        await app.wait(500);
        used++;
      }
      return { app, used, won: won() };
    };
    // How many presses of the hint button win the level, on a fast phone.
    const first = disk.get(KEY)!;
    const rehearsal = await hints(200);
    expect(rehearsal.won).toBe(true);
    kill();

    disk.set(KEY, first);
    writes = [];
    const { app } = await hints(rehearsal.used - 2);
    await app.wait(1000);
    log.length = 0;
    writes = [];
    clock0 = Date.now();
    usual = { afterMs: 15_000 };
    say(`${at()}  player: last move but one`);
    await app.press('button', 'Indice');
    await app.wait(1000);
    say(`${at()}  player: winning move`);
    await app.press('button', 'Indice');
    await app.wait(7_000); // the train runs, then the result shows
    say(`${at()}  player: goes back to the campaign map`);
    await app.press('button', RETURN);
    await app.wait(6_500); // t=14.5: the win is older than 10 s
    const toldBefore = app.told();
    await app.wait(5_500); // t=20
    say(`${at()}  stored wins: [${stored().completedCampaignIds}]`);
    const toldAfter = app.told();
    kill();
    usual = { afterMs: 0 };
    const again = await launch();
    say(`after reopening: stored wins: [${stored().completedCampaignIds}] message: ${again.told()}`);
    expect(toldBefore).toBe(true);
    expect(toldAfter).toBe(false); // BUG
    expect(stored().completedCampaignIds).toEqual([]);
    expect(again.told()).toBe(false);
  });

  it('C. the second write never answers: the message never comes back', async () => {
    const app = await openSettings();
    plan = [{ afterMs: 15_000 }, 'never'];
    await changeTwoSettings(app);
    await app.wait(12_500);
    expect(app.told()).toBe(true);
    await app.wait(3_600_000);
    say(`${at()}  stored: ${holds(stored())}, message: ${app.told()}`);
    expect(app.told()).toBe(false); // BUG: an hour later, still nothing
    expect(holds(stored())).toBe('sound=false vibration=true');
  });
});

describe('Controls: what the code does right, and what could hide the bug', () => {
  it('D. a single write that never answers stays announced', async () => {
    const app = await openSettings();
    plan = ['never'];
    say(`${at()}  player: turns the sound off`);
    await app.press('switch', 'Effets sonores');
    await app.press('button', 'Fermer les paramètres');
    await app.wait(3_600_000);
    say(`${at()}  message: ${app.told()}`);
    expect(app.told()).toBe(true);
  });

  it('E. if the second write lands, nothing is lost', async () => {
    const app = await openSettings();
    usual = { afterMs: 15_000 };
    await changeTwoSettings(app);
    await app.wait(40_000);
    say(`${at()}  stored: ${holds(stored())}, message: ${app.told()}`);
    expect(holds(stored())).toBe('sound=false vibration=false');
  });

  it('F. if the second write is refused, the message comes back', async () => {
    const app = await openSettings();
    plan = [{ afterMs: 15_000 }, 'reject'];
    await changeTwoSettings(app);
    await app.wait(40_000);
    say(`${at()}  stored: ${holds(stored())}, message: ${app.told()}`);
    expect(app.told()).toBe(true);
  });

  it('G. after C, only another change brings the message back, 10 s later', async () => {
    const app = await openSettings();
    plan = [{ afterMs: 15_000 }, 'never'];
    await changeTwoSettings(app);
    await app.wait(60_000);
    expect(app.told()).toBe(false);
    await app.press('button', 'Configuration');
    await app.wait(1000);
    say(`${at()}  player: turns the vibration on again`);
    await app.press('switch', 'Vibration');
    await app.press('button', 'Fermer les paramètres');
    await app.wait(12_000);
    expect(app.told()).toBe(true);
  });
});
