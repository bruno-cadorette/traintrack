/*
 * CR-D-49: a save imported from the settings of an open game never shows its result.
 *
 * Level 0: the whole <App/>, real navigation, provider, storage module, useGame and
 * screens. Only device edges are stood in for: AsyncStorage (its own jest mock), the
 * phone's Alert (its "Remplacer" button is pressed), the permission prompt, and fetch.
 *
 * Run with test_bugCR-D-49_run.sh. EXPECT_IN_GAME_MESSAGE is "no" for ed7b97c (the bug)
 * and "yes" for e2d8cde (the version before the update).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, configure, fireEvent, render } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Alert, AlertButton, Platform } from 'react-native';

import App from '../App';
import { FEATURES } from '../src/app/features';
import { navigationRef } from '../src/app/navigation';
import { SaveTransfer } from '../src/components/SaveTransfer';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';
import { exportSaveCode } from '../src/storage/saveCode';

// A failed query must not print the whole screen.
configure({ defaultDebugOptions: { mapProps: () => ({}) } });

// A loaded machine must not fail the test: the app's own clock is simulated.
jest.setTimeout(60_000);

const expected = process.env.EXPECT_IN_GAME_MESSAGE === 'yes';
const DONE = /Partie importée !/;
const NOT_SAVED = /Partie chargée, mais elle n’a pas pu être enregistrée/;
const DENIED = /Les notifications sont bloquées/;
const WARNING = /n’a pas pu être sauvegardée/;

const alert = jest.spyOn(Alert, 'alert');
const originalFetch = globalThis.fetch;
const originalSetItem = jest.mocked(AsyncStorage.setItem).getMockImplementation()!;
const originalOs = Platform.OS;
const originalFlag = FEATURES.dailyReminders;
const log = (name: string, seen: object) =>
  process.stdout.write(`OBSERVED ${name}: ${JSON.stringify(seen)}\n`);

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

function save(change: (document: ProgressDocument) => void = () => undefined): ProgressDocument {
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  document.seenTerrains = [...TERRAINS];
  change(document);
  return document;
}

async function start() {
  const screen = render(<App />);
  act(() => {
    fireEvent(screen.UNSAFE_root.findByType('RNCSafeAreaProvider' as never), 'insetsChange', {
      nativeEvent: {
        insets: { top: 24, bottom: 16, left: 0, right: 0 },
        frame: { x: 0, y: 0, width: 390, height: 844 },
      },
    });
  });
  await pass(1000);
  return screen;
}

/** Opens the settings where the player is, pastes the code, imports, answers "Remplacer". */
async function importHere(screen: Awaited<ReturnType<typeof start>>, code: string) {
  const buttons = screen.getAllByRole('button', { name: 'Configuration' });
  fireEvent.press(buttons[buttons.length - 1]!);
  await pass(500);
  fireEvent.press(screen.getByRole('button', { name: 'Importer' }));
  fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
  const before = screen.UNSAFE_getByType(SaveTransfer);
  fireEvent.press(screen.getByRole('button', { name: 'Importer ce code' }));
  const [title, , answers] = alert.mock.lastCall!;
  expect(title).toBe('Remplacer ta partie ?');
  await act(async () => {
    (answers as AlertButton[]).find(({ text }) => text === 'Remplacer')!.onPress!();
  });
  // Look at the screen all along: a message shown only for a moment would count.
  const seen = { done: false, notSaved: false, denied: false };
  const look = () => {
    seen.done ||= screen.queryByText(DONE) !== null;
    seen.notSaved ||= screen.queryByText(NOT_SAVED) !== null;
    seen.denied ||= screen.queryByText(DENIED) !== null;
  };
  for (let step = 0; step < 20; step += 1) {
    look();
    await pass(100);
  }
  await pass(10_000);
  look();
  return {
    ...seen,
    dialogOpen: screen.queryByRole('button', { name: 'Fermer les paramètres' }) !== null,
    importPanelOpen: screen.queryByRole('button', { name: 'Importer ce code' }) !== null,
    sameSaveTransfer: screen.UNSAFE_queryAllByType(SaveTransfer).includes(before),
  };
}

/** An Android phone whose player blocked the notifications. */
function refuseReminders() {
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
  FEATURES.dailyReminders = true;
  const refused = { granted: false, canAskAgain: false } as never;
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(refused);
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue(refused);
}

async function openLevel(screen: Awaited<ReturnType<typeof start>>) {
  act(() =>
    navigationRef.navigate('Game', { mode: 'campaign', puzzleId: CAMPAIGN_PUZZLE_IDS[0]! }),
  );
  await pass(1000);
  expect(navigationRef.getCurrentRoute()?.name).toBe('Game');
  expect(screen.queryByText('Chargement de la partie…')).toBeNull();
}

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  alert.mockReset();
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  await AsyncStorage.clear();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(save()));
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  jest.mocked(AsyncStorage.setItem).mockImplementation(originalSetItem);
  Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
  FEATURES.dailyReminders = originalFlag;
  jest.useRealTimers();
});

const imported = () => save((document) => void (document.hellCleared = 7));

it('control: from the home screen, the result is shown', async () => {
  const screen = await start();
  const seen = await importHere(screen, exportSaveCode(imported()));
  log('home, saved', seen);
  expect((await stored()).hellCleared).toBe(7);
  expect(seen).toMatchObject({ done: true, dialogOpen: true, sameSaveTransfer: true });
});

it('control: from the home screen, the refused reminders are explained', async () => {
  refuseReminders();
  const screen = await start();
  const document = imported();
  document.settings.reminderEnabled = true;
  const seen = await importHere(screen, exportSaveCode(document));
  log('home, reminders refused', seen);
  // The version before the update did not ask for the permission at all.
  expect(seen).toMatchObject({ done: true, denied: !expected });
});

it('in a game: the import works, and its result', async () => {
  const screen = await start();
  await openLevel(screen);
  const seen = await importHere(screen, exportSaveCode(imported()));
  log('game, saved', seen);
  // The import itself went through, and the dialog is on the screen to tell so.
  expect((await stored()).hellCleared).toBe(7);
  expect(seen).toMatchObject({ dialogOpen: true, importPanelOpen: false });
  expect(seen).toMatchObject({ done: expected, sameSaveTransfer: expected });
});

it('in a game, when the phone cannot write the save', async () => {
  const screen = await start();
  await openLevel(screen);
  jest.mocked(AsyncStorage.setItem).mockImplementation(async () => {
    throw new Error('disk full');
  });
  const seen = await importHere(screen, exportSaveCode(imported()));
  // What else tells the player: the board's own storage warning, once the dialog is closed.
  fireEvent.press(screen.getByRole('button', { name: 'Fermer les paramètres' }));
  await pass(500);
  const boardWarning = screen.queryByText(WARNING) !== null;
  log('game, write fails', { ...seen, boardWarning });
  expect(seen).toMatchObject({ dialogOpen: true, notSaved: expected });
});

it('in a game, when the phone refuses the reminders of the save', async () => {
  refuseReminders();
  const screen = await start();
  await openLevel(screen);
  const document = imported();
  document.settings.reminderEnabled = true;
  const seen = await importHere(screen, exportSaveCode(document));
  const { reminderEnabled } = (await stored()).settings;
  log('game, reminders refused', { ...seen, reminderEnabled });
  expect(seen).toMatchObject({ dialogOpen: true, done: expected });
  if (!expected) {
    // Reminders were on in the save; they are off now, and nothing says why.
    expect(reminderEnabled).toBe(false);
    expect(seen.denied).toBe(false);
  }
});
