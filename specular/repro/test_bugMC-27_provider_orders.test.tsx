/**
 * MC-27, <ProgressProvider> + <LeaderboardSync> only: the counterexample's order,
 * the other changes the old provider can undo, and how long the storage stays
 * wrong when nothing else is changed. Real modules; only fetch, storage delays
 * and the unmount + mount of a recreated activity are controlled (level 1).
 * EXPECT=lost (ed7b97c) or EXPECT=kept (a candidate fix).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render } from '@testing-library/react-native';

import { LeaderboardSync } from '../src/leaderboard/LeaderboardSync';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

const LOST = (process.env.EXPECT ?? 'lost') === 'lost';
const T0 = new Date(2026, 10, 6, 12).getTime();
const PLAYER = 'abc123abc123abc123abc123';
const originalFetch = globalThis.fetch;
const setItem = jest.mocked(AsyncStorage.setItem);
const realSet = setItem.getMockImplementation()!;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let log: string[] = [];
let writes: { at: number; document: ProgressDocument }[] = [];
let record: (Record<string, unknown> & { rev?: number }) | null = null;
let travel = { there: 0, back: 0 };
/** Delay of the answer to the first PATCH only, when set. */
let slowPatch: number | null = null;
let storageDelay = 0;
const now = () => Date.now() - T0;
const say = (text: string) => log.push(`  ${String(now()).padStart(6)} ms  ${text}`);

async function server(url: string, init: RequestInit = {}) {
  if (!String(url).startsWith('http://127.0.0.1:18090/')) {
    throw new Error(`refused: ${url}`);
  }
  const { there } = travel;
  let { back } = travel;
  if (init.method === 'PATCH' && slowPatch !== null) {
    back = slowPatch;
    slowPatch = null;
  }
  await wait(there);
  const body = init.body ? (JSON.parse(String(init.body)) as { rev: number }) : null;
  let status = record ? 200 : 404;
  if (record && body) {
    if (body.rev > (record.rev ?? 0)) {
      record = { ...record, ...body };
    } else {
      status = 404;
    }
  }
  const answer = { ...record };
  await wait(back);
  return { ok: status < 300, status, json: async () => answer };
}

/** In small steps: React only runs effects between two `act`s. */
async function pass(ms: number, step = 50) {
  for (let left = ms; left >= 0; left -= step) {
    await act(async () => {
      await jest.advanceTimersByTimeAsync(Math.min(left, step));
    });
    if (left === 0) {
      return;
    }
  }
}
async function disk() {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

function mount() {
  const holder: { current: ReturnType<typeof useProgress> | null } = { current: null };
  function Probe() {
    holder.current = useProgress();
    return null;
  }
  const screen = render(
    <ProgressProvider>
      <LeaderboardSync />
      <Probe />
    </ProgressProvider>,
  );
  return { api: () => holder.current!, unmount: () => screen.unmount() };
}

/** Whether a change was stored, told as the caller sees it. */
function change(action: () => Promise<boolean>) {
  const outcome: { told: boolean | null } = { told: null };
  act(() => {
    void action().then((saved) => (outcome.told = saved));
  });
  return outcome;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: T0 });
  log = [];
  writes = [];
  record = null;
  travel = { there: 0, back: 0 };
  slowPatch = null;
  storageDelay = 0;
  globalThis.fetch = jest.fn(server) as never;
  setItem.mockImplementation(async (key: string, value: string) => {
    if (storageDelay) {
      await wait(storageDelay);
    }
    await realSet(key, value);
    writes.push({ at: now(), document: JSON.parse(value) as ProgressDocument });
  });
  await AsyncStorage.clear();
  // What setPlayerName('') leaves in the save of a player who has an id.
  await realSet(
    PROGRESS_STORAGE_KEY,
    serializeProgress({
      ...createEmptyProgress(),
      tutorialSeen: true,
      ticketDay: { date: '2026-11-06', startTickets: 0 },
      playerId: PLAYER,
      leaderboardRemoval: true,
    }),
  );
});

afterEach(() => {
  process.stdout.write(`\n[${expect.getState().currentTestName}]\n${log.join('\n')}\n`);
  globalThis.fetch = originalFetch;
  setItem.mockImplementation(realSet);
  jest.useRealTimers();
});

/** First activity: its removal is sent at 2 s; the activity is recreated at 2.5 s. */
async function recreatedDuringRemoval(back: number) {
  const first = mount();
  travel = { there: 0, back };
  await pass(2500);
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  first.unmount();
  const second = mount();
  await pass(100);
  expect(second.api().canPersist).toBe(true);
  return second;
}

it('counterexample order: change stored and acknowledged, then the old removal is answered', async () => {
  const second = await recreatedDuringRemoval(2000);
  const sound = change(() => second.api().setSoundEnabled(false));
  await pass(400);
  say(`sound turned off: told saved=${sound.told}, storage says sound=${(await disk()).settings.soundEnabled}`);
  expect(sound.told).toBe(true);
  expect((await disk()).settings.soundEnabled).toBe(false);
  await pass(1250); // the old answer arrives at 4.05 s; the new removal is sent only at 4.6 s
  const after = (await disk()).settings.soundEnabled;
  say(`old removal answered: storage says sound=${after}, screen says sound=${second.api().progress.settings.soundEnabled}, error=${second.api().storageError}`);
  expect(after).toBe(LOST);
  expect(second.api().progress.settings.soundEnabled).toBe(false);
  await pass(60_000);
  const settled = (await disk()).settings.soundEnabled;
  say(`left open for a minute (its own removal is answered meanwhile): storage says sound=${settled}`);
  expect(settled).toBe(false);
  second.unmount();
});

it('a waiting write is replaced: the caller is told "saved" though the change never reached storage', async () => {
  const second = await recreatedDuringRemoval(2000);
  storageDelay = 600;
  await pass(1200);
  const sound = change(() => second.api().setSoundEnabled(false)); // in flight until 4.4 s
  await pass(100);
  const win = change(() => second.api().completeCampaign('campaign-01', 3)); // waits behind it
  await pass(1200); // the old answer (4 s) arrives while the win waits
  const stored = await disk();
  const holding = writes.filter(({ document }) => document.completedCampaignIds.length > 0).length;
  say(`told: sound=${sound.told} win=${win.told}; storage: won=${JSON.stringify(stored.completedCampaignIds)}; writes holding the win so far: ${holding}`);
  expect(win.told).toBe(true);
  expect(holding).toBe(LOST ? 0 : 1);
  second.unmount();
});

it('an imported save is replaced by the old progress', async () => {
  const second = await recreatedDuringRemoval(2000);
  const imported = change(() =>
    second.api().replaceProgress({
      ...createEmptyProgress(),
      tutorialSeen: true,
      completedCampaignIds: ['campaign-01', 'campaign-02'],
      campaignStars: { 'campaign-01': 3, 'campaign-02': 3 },
    }),
  );
  await pass(400);
  expect(imported.told).toBe(true);
  expect((await disk()).completedCampaignIds).toHaveLength(2);
  await pass(1250);
  const stored = await disk();
  say(`import told saved=${imported.told}; after the old answer storage holds ${stored.completedCampaignIds.length} won levels`);
  expect(stored.completedCampaignIds).toHaveLength(LOST ? 0 : 2);
  second.unmount();
});

it.each([
  ['same delay for all requests', [300, 1000, 2000, 4000, 7000, 9500], false],
  ['only the old PATCH answer is slow, 300 ms otherwise', [1000, 3000, 5000, 7000, 9500], true],
])('how long the storage stays wrong if the player changes nothing more: %s', async (_name, delays, onlyOld) => {
  let wrong = 0;
  for (const roundTrip of delays) {
    const cells: string[] = [];
    for (const recreatedAfter of [200, 1500, 3500, 6000]) {
      await act(async () => jest.runOnlyPendingTimersAsync());
      await realSet(
        PROGRESS_STORAGE_KEY,
        serializeProgress({
          ...createEmptyProgress(),
          tutorialSeen: true,
          ticketDay: { date: '2026-11-06', startTickets: 0 },
          playerId: PLAYER,
          leaderboardRemoval: true,
        }),
      );
      record = { rev: 3, name: 'Ana' };
      travel = onlyOld ? { there: 150, back: 150 } : { there: roundTrip / 2, back: roundTrip / 2 };
      slowPatch = onlyOld ? roundTrip : null;
      const first = mount();
      jest.mocked(globalThis.fetch).mockClear();
      await pass(2050 + recreatedAfter);
      expect(globalThis.fetch).toHaveBeenCalled(); // the removal is really under way or done
      first.unmount();
      const second = mount();
      await pass(500);
      change(() => second.api().setSoundEnabled(false));
      await pass(0);
      writes = [];
      await pass(40_000);
      await pass(80_000, 1000);
      const bad = writes.find(({ document }) => document.settings.soundEnabled);
      const good = bad && writes.find((w) => w.at > bad.at && !w.document.settings.soundEnabled);
      wrong += bad ? 1 : 0;
      cells.push(
        (!bad ? 'ok' : good ? `${((good.at - bad.at) / 1000).toFixed(1)} s` : 'for good').padStart(9),
      );
      second.unmount();
    }
    log.push(`  ${onlyOld ? 'old answer' : 'round trip'} ${String(roundTrip).padStart(5)} ms | ${cells.join(' | ')}`);
  }
  log.unshift('  activity recreated after:      0.2 s |     1.5 s |     3.5 s |     6.0 s   (from the first request)');
  if (LOST) {
    expect(wrong).toBeGreaterThan(0);
  } else {
    expect(wrong).toBe(0);
  }
});
