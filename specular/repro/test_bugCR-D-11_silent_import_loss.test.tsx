/**
 * CR-D-11: an import drops entries it cannot read and still says "Game imported!".
 *
 * Level 0. Every step below goes through the real App of a real build:
 *   MAIN  = the checkout under test (cef8782, upstream main plus the localhost URL)
 *   OTHER = commit c077a6316 of the upstream branch ccr-85c2254f-lb8htw, which drops
 *           the saved setting `board3d` and keeps PROGRESS_VERSION = 2.
 * Saves are made by the provider's own actions, codes are exported and imported in
 * Settings, and the confirmation button is pressed. fetch is a stub: no request leaves.
 * The copy of this file that runs is placed in <checkout>/tests/cr-d11/ by the script.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import MainApp from '../../App';
import { CAMPAIGN_PUZZLE_IDS } from '../../src/content/campaign';
import { getEarnedTickets } from '../../src/game/wallet';
import { ProgressProvider, useProgress } from '../../src/state/ProgressProvider';
import {
  parseProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../../src/storage/progressStorage';
import { exportSaveCode, importSaveCode } from '../../src/storage/saveCode';
import OtherApp from './other/App';

// The library's own jest mock: without it SafeAreaProvider waits for native insets.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

type Device = { name: string; App: typeof MainApp; disk: string | null };

const out: string[] = [];
const log = (line: string) => out.push(line);
const WARNING = 'Certaines données locales invalides ont été ignorées.';

beforeEach(() => {
  out.length = 0;
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
});

afterEach(() => {
  process.stdout.write(`\n${out.join('\n')}\n`);
  jest.restoreAllMocks();
});

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 50))));
const stored = (device: Device) => JSON.parse(device.disk!) as ProgressDocument;

/** Opens the app on this device's own storage, runs the steps, closes it. */
async function open<T>(device: Device, steps: () => Promise<T>): Promise<T> {
  await AsyncStorage.clear();
  if (device.disk !== null) {
    await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, device.disk);
  }
  const app = render(<device.App />);
  const home = () => screen.queryByRole('button', { name: 'Réglages' });
  const skip = () => screen.queryByRole('button', { name: 'Passer le tutoriel' });
  await waitFor(() => expect(home() ?? skip()).toBeTruthy(), { timeout: 5_000 });
  await settle();
  if (skip()) {
    // A new device starts on the tutorial.
    fireEvent.press(skip()!);
    await waitFor(() => expect(home()).toBeTruthy(), { timeout: 5_000 });
    await settle();
  }
  const result = await steps();
  await settle();
  app.unmount();
  device.disk = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  return result;
}

async function exportCode(): Promise<string> {
  fireEvent.press(screen.getByRole('button', { name: 'Réglages' }));
  await settle();
  fireEvent.press(screen.getByRole('button', { name: 'Exporter' }));
  return screen.getByLabelText('Code de sauvegarde').props.value as string;
}

/** Pastes the code, accepts the confirmation, returns the texts shown afterwards. */
async function importCode(code: string): Promise<string[]> {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(screen.getByRole('button', { name: 'Réglages' }));
  await settle();
  fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
  fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
  fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
  const call = alert.mock.calls[0];
  if (call) {
    log(`    dialog : ${call[0]} ${call[1]}`);
    await act(async () => call[2]!.find((b) => b.style === 'destructive')!.onPress!());
    await settle();
  }
  alert.mockRestore();
  return messages();
}

function messages(): string[] {
  return [
    'Partie importée !',
    'Ce code est incomplet ou abîmé. Recopie-le en entier.',
    'Ce code vient d’une version du jeu incompatible.',
    WARNING,
  ].filter((text) => screen.queryAllByText(text).length > 0);
}

/** A save made only by the provider's own actions, the ones useGame and Settings call. */
async function playedSave(): Promise<string> {
  await AsyncStorage.clear();
  const hook = renderHook(() => useProgress(), { wrapper: ProgressProvider });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await act(async () => {
    const p = hook.result.current;
    await p.markTutorialSeen();
    for (const [i, id] of CAMPAIGN_PUZZLE_IDS.slice(0, 12).entries()) {
      await p.completeCampaign(id, ((i % 3) + 1) as 1 | 2 | 3);
    }
    for (const day of ['2026-12-21', '2026-12-22', '2026-12-23']) {
      await p.completeDaily(day, `daily-${day}`, 61_000);
    }
    await p.completeWeekly('2026-W51', 'weekly-2026-W51', 300_000);
    await p.completeHell('hell-1');
    await p.setBoard3d(true);
  });
  hook.unmount();
  return (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
}

const summary = (d: ProgressDocument) =>
  `campaign=${d.completedCampaignIds.length} stars=${Object.keys(d.campaignStars).length} ` +
  `daily=${Object.keys(d.completedDaily).length} weekly=${Object.keys(d.weeklyBestTimes).length} ` +
  `inferno=${d.hellCleared} tickets=${getEarnedTickets(d)} board3d=${d.settings.board3d}`;

it('A. two real builds: a round trip loses a saved field without a word', async () => {
  const first: Device = { name: 'MAIN', App: MainApp, disk: await playedSave() };
  const second: Device = { name: 'OTHER', App: OtherApp, disk: null };
  log('A. MAIN -> OTHER (c077a6316) -> MAIN, exported and imported in Settings');
  log(`  MAIN  before          : ${summary(stored(first))}`);

  const code = await open(first, exportCode);
  const shownThere = await open(second, () => importCode(code));
  log(`  OTHER import says     : ${JSON.stringify(shownThere)}`);
  log(`  OTHER stores board3d  : ${'board3d' in stored(second).settings}`);

  const back = await open(second, exportCode);
  const shownHere = await open(first, () => importCode(back));
  log(`  MAIN  import says     : ${JSON.stringify(shownHere)}`);
  log(`  MAIN  after           : ${summary(stored(first))}`);

  expect(shownThere).toEqual(['Partie importée !']);
  expect(shownHere).toEqual(['Partie importée !']);
  expect(stored(first).settings.board3d).toBe(false);
});

/** Look-alike characters, as a code read from a screenshot or retyped would mix up. */
const LOOKALIKES: Record<string, string[]> = {
  O: ['0'], '0': ['O'], l: ['1', 'I'], I: ['1', 'l'], '1': ['l', 'I'],
};

type Case = { index: number; from: string; to: string; code: string; doc: ProgressDocument; recovered: boolean };

function misreadings(code: string, original: ProgressDocument) {
  const tally = { total: 0, refused: 0, harmless: 0, changed: 0, dropped: 0 };
  const dropped: Case[] = [];
  const count = (d: ProgressDocument) =>
    d.completedCampaignIds.length + Object.keys(d.campaignStars).length +
    Object.keys(d.completedDaily).length + Object.keys(d.weeklyBestTimes).length +
    (d.hellCleared > 0 ? 1 : 0);
  for (let index = 'TRAINTRACK1.'.length; index < code.length; index += 1) {
    for (const to of LOOKALIKES[code[index]!] ?? []) {
      tally.total += 1;
      const damaged = code.slice(0, index) + to + code.slice(index + 1);
      const result = importSaveCode(damaged);
      if (!result.ok) tally.refused += 1;
      else if (serializeProgress(result.document) === serializeProgress(original)) tally.harmless += 1;
      else if (count(result.document) >= count(original)) tally.changed += 1;
      else {
        tally.dropped += 1;
        const raw = JSON.parse(Buffer.from(damaged.slice(12), 'base64').toString('utf8'));
        dropped.push({
          index, from: code[index]!, to, code: damaged, doc: result.document,
          recovered: parseProgress(raw).recovered,
        });
      }
    }
  }
  return { tally, dropped };
}

it('B. MAIN alone: a code with one misread character replaces the game and says it worked', async () => {
  const source: Device = { name: 'MAIN', App: MainApp, disk: await playedSave() };
  const target: Device = { name: 'MAIN', App: MainApp, disk: source.disk };
  const original = stored(source);
  const code = await open(source, exportCode);
  const { tally, dropped } = misreadings(code, stored(source));
  log(`B. MAIN -> MAIN, code of ${code.length} characters, one look-alike character changed`);
  log(`  every such change     : ${JSON.stringify(tally)}`);
  log(`  of the dropped ones   : recovered=true ${dropped.filter((c) => c.recovered).length}, recovered=false ${dropped.filter((c) => !c.recovered).length}`);

  const worst = [...dropped].sort((a, b) => getEarnedTickets(a.doc) - getEarnedTickets(b.doc))[0]!;
  log(`  used below            : character ${worst.index}, ${worst.from} read as ${worst.to}, recovered=${worst.recovered}`);
  log(`  device before         : ${summary(original)}`);
  const shown = await open(target, () => importCode(worst.code));
  log(`  import says           : ${JSON.stringify(shown)}`);
  log(`  device after          : ${summary(stored(target))}`);
  const later = await open(target, async () => messages());
  log(`  next start says       : ${JSON.stringify(later)}`);

  const startup: Device = {
    name: 'MAIN', App: MainApp,
    disk: Buffer.from(worst.code.slice(12), 'base64').toString('utf8'),
  };
  const atStart = await open(startup, async () => messages());
  log(`  same bytes at start-up: ${JSON.stringify(atStart)}   <- control`);

  expect(shown).toEqual(['Partie importée !']);
  expect(getEarnedTickets(stored(target))).toBeLessThan(getEarnedTickets(original));
  expect(later).toEqual([]);
});

it('C. control: an undamaged code between two copies of MAIN loses nothing', async () => {
  const source: Device = { name: 'MAIN', App: MainApp, disk: await playedSave() };
  const target: Device = { name: 'MAIN', App: MainApp, disk: null };
  const code = await open(source, exportCode);
  const shown = await open(target, () => importCode(code));
  log(`C. undamaged MAIN -> MAIN: ${JSON.stringify(shown)} ${summary(stored(target))}`);
  expect(summary(stored(target))).toBe(summary(stored(source)));
  expect(exportSaveCode(stored(source)).length).toBeGreaterThan(0);
});
