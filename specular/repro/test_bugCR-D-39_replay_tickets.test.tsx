/**
 * CR-D-39: replaying a beaten weekly or hell board announces tickets that are not paid.
 *
 * Level 0, black box: the whole <App/> runs with its real navigation, screens, useGame,
 * ProgressProvider and storage code. Only device modules are stubbed, no app code is mocked, no state is injected
 * and the source is not changed. The test starts from an empty storage and only presses
 * what a player can press; boards are solved with the game's own "Indice" button.
 * Fake timers only let the train animation finish quickly.
 *
 * Run by test_bugCR-D-39_run.sh, which copies this file into <worktree>/tests/.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, RenderAPI, within } from '@testing-library/react-native';
import { Alert, Modal } from 'react-native';

import App from '../App';
import { getEarnedTickets } from '../src/game/wallet';
import { parseProgress, PROGRESS_STORAGE_KEY } from '../src/storage/progressStorage';

// The native safe-area view never reports its size in jest: use the library's own stub.
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

jest.setTimeout(240_000);

const fetchSpy = jest.fn(async () => {
  throw new Error('no network in this test');
});

type Stored = { tickets: number; weekly: number; hell: number; free: Record<string, number> };

/** What the app has really saved, and what the wallet counts from it. */
async function stored(): Promise<Stored> {
  const raw = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  const { document } = parseProgress(JSON.parse(raw ?? 'null'));
  return {
    tickets: getEarnedTickets(document),
    weekly: Object.keys(document.weeklyBestTimes).length,
    hell: document.hellCleared,
    free: document.freeSolves,
  };
}

async function settle(ms = 300) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function press(screen: RenderAPI, name: string | RegExp) {
  const buttons = screen.getAllByRole('button', { name });
  await act(async () => {
    fireEvent.press(buttons[buttons.length - 1]!);
  });
  await settle();
}

function resultDialog(screen: RenderAPI) {
  return screen.UNSAFE_getAllByType(Modal).find(
    (modal) => modal.props.visible && within(modal).queryByText('Chemin terminé') !== null,
  );
}

const MESSAGE = /tickets|billets|Défi déjà|ne compte qu/;

/** Presses "Indice" until the train has arrived and the result dialog is open. */
async function winWithHints(screen: RenderAPI): Promise<string> {
  for (let presses = 0; presses < 600; presses += 1) {
    const start = screen.queryAllByRole('button', { name: /C’est parti/ });
    if (start.length > 0) {
      // A ground met for the first time introduces itself before the game.
      await act(async () => {
        fireEvent.press(start[start.length - 1]!);
      });
      await settle();
      continue;
    }
    const before = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Indice' }));
    });
    await settle(1);
    // A press that no longer changes the save means the board is won.
    if ((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY)) === before) {
      break;
    }
  }
  // The train crosses the board in at most 6.25 s, then the dialog opens.
  let dialog = resultDialog(screen);
  for (let waited = 0; !dialog && waited < 10_000; waited += 250) {
    await settle(250);
    dialog = resultDialog(screen);
  }
  if (!dialog) {
    throw new Error('the result dialog did not open');
  }
  return String(within(dialog).getByText(MESSAGE).props.children);
}

async function openAppPastTutorial(): Promise<RenderAPI> {
  const screen = render(<App />);
  await settle(3000);
  await press(screen, /tutoriel/i);
  return screen;
}

function report(title: string, rows: [string, string, Stored, Stored][]) {
  const lines = rows.map(
    ([what, message, before, after]) =>
      `  ${what}\n    dialog : ${message}\n    tickets: ${before.tickets} -> ${after.tickets} (gain ${
        after.tickets - before.tickets
      })`,
  );
  process.stdout.write(`\n[${title}]\n${lines.join('\n')}\n`);
}

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-09-23T10:00:00'));
  await AsyncStorage.clear();
  (globalThis as { fetch: unknown }).fetch = fetchSpy;
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it('weekly: replay from the result dialog', async () => {
  const screen = await openAppPastTutorial();
  await press(screen, 'Défi de la semaine');

  const s0 = await stored();
  const first = await winWithHints(screen);
  const s1 = await stored();
  await press(screen, 'Rejouer');
  expect(resultDialog(screen)).toBeUndefined();
  const second = await winWithHints(screen);
  const s2 = await stored();

  // Control: same beaten board, but the screen was left and opened again.
  await press(screen, 'Retour au menu');
  await press(screen, 'Défi de la semaine');
  const control = await winWithHints(screen);
  const s3 = await stored();

  report('weekly', [
    ['1st win', first, s0, s1],
    ['2nd win, after "Rejouer"', second, s1, s2],
    ['3rd win, after menu + reopen (control)', control, s2, s3],
  ]);

  // The first win is announced and paid.
  expect(first).toContain('+100 tickets');
  expect(s1.weekly - s0.weekly).toBe(1);
  expect(s1.tickets - s0.tickets).toBeGreaterThanOrEqual(100);
  // The control shows what the game means to say on a replay.
  expect(control).toContain('Défi déjà relevé');
  expect(s3.tickets).toBe(s2.tickets);
  // Replay: nothing is paid, so nothing may be announced.
  expect(s2.tickets).toBe(s1.tickets);
  expect(second).not.toContain('+100 tickets');
});

it('hell: replay from the result dialog', async () => {
  const screen = await openAppPastTutorial();
  await press(screen, 'ENFER');

  const s0 = await stored();
  const first = await winWithHints(screen);
  const s1 = await stored();
  await press(screen, 'Rejouer');
  expect(resultDialog(screen)).toBeUndefined();
  const second = await winWithHints(screen);
  const s2 = await stored();

  report('hell', [
    ['1st win', first, s0, s1],
    ['2nd win, after "Rejouer"', second, s1, s2],
  ]);

  expect(first).toContain('+50 billets');
  expect(s1.hell - s0.hell).toBe(1);
  expect(s1.tickets - s0.tickets).toBeGreaterThanOrEqual(50);
  expect(s2.hell).toBe(s1.hell);
  expect(s2.tickets).toBe(s1.tickets);
  expect(second).not.toContain('+50 billets');
});

it('free play: close the dialog, reset the board in the settings, win again', async () => {
  const screen = await openAppPastTutorial();
  await press(screen, 'Voyage libre');
  await press(screen, 'En voiture !');

  const s0 = await stored();
  const first = await winWithHints(screen);
  const s1 = await stored();
  // Android back button on the dialog, then Configuration > Réinitialiser le niveau > confirm.
  await act(async () => {
    resultDialog(screen)!.props.onRequestClose();
  });
  await press(screen, 'Configuration');
  await press(screen, 'Réinitialiser le niveau');
  const buttons = jest.mocked(Alert.alert).mock.calls.at(-1)?.[2];
  await act(async () => {
    buttons?.find((button) => button.style === 'destructive')?.onPress?.();
  });
  await settle();
  const second = await winWithHints(screen);
  const s2 = await stored();

  report('free play', [
    ['1st win', first, s0, s1],
    ['2nd win, after reset in the settings', second, s1, s2],
  ]);

  expect(first).toContain('+5 tickets');
  expect(s1.tickets - s0.tickets).toBeGreaterThanOrEqual(5);
  expect(s2.free).toEqual(s1.free);
  expect(s2.tickets).toBe(s1.tickets);
  expect(second).not.toContain('+5 tickets');
});
