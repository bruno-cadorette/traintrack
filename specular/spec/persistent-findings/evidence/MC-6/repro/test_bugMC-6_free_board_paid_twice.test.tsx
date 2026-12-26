/**
 * MC-6 - a free play board already solved is counted and paid again once another
 * free board was solved in between.
 *
 * Level 0: the whole <App/> (real navigation, provider, storage queue, leaderboard
 * sync), driven only by presses on its buttons. Only `fetch` is a stub, so nothing
 * leaves the machine. Run with test_bugMC-6_run.sh.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { getEarnedTickets } from '../src/game/wallet';
import {
  createEmptyProgress,
  parseProgress,
  PROGRESS_STORAGE_KEY,
  serializeProgress,
} from '../src/storage/progressStorage';

// The library's own jest mock: outside a device nothing measures the insets.
jest.mock('react-native-safe-area-context', () =>
  require('react-native-safe-area-context/jest/mock').default,
);

const sent: { tickets: number; dayTickets: number }[] = [];
const log = (line: string) => process.stdout.write(`${line}\n`);

async function wait(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function press(name: string | RegExp) {
  const buttons = screen.getAllByRole('button', { name });
  await act(async () => {
    fireEvent.press(buttons[buttons.length - 1]!);
  });
  await wait(600);
}

async function stored() {
  const raw = await AsyncStorage.getItem(PROGRESS_STORAGE_KEY);
  return parseProgress(JSON.parse(raw!)).document;
}

const stack = () =>
  navigationRef
    .getRootState()
    .routes.map((route) => {
      const id = (route.params as { puzzleId?: string } | undefined)?.puzzleId;
      return id ? `${route.name}(${id})` : route.name;
    })
    .join(' > ');

const currentBoard = () =>
  (navigationRef.getCurrentRoute()!.params as { puzzleId: string }).puzzleId;

async function report(step: string) {
  const document = await stored();
  const solves = Object.values(document.freeSolves).reduce((sum, count) => sum + count, 0);
  const tickets = getEarnedTickets(document);
  log(
    `${step}\n    stored freeSolves=${JSON.stringify(document.freeSolves)}` +
      ` last=${document.freeLastSolvedId} earnedTickets=${tickets}` +
      ` leaderboard=${JSON.stringify(sent[sent.length - 1] ?? null)}`,
  );
  return { solves, tickets };
}

/** Solves the board on screen with the game's own hint button, then lets the train arrive. */
async function solveWithHints() {
  for (let count = 0; count < 200; count += 1) {
    const help = screen.queryAllByRole('button', { name: 'Changer les réglages' });
    if (help.length > 0) return;
    const hints = screen.queryAllByRole('button', { name: 'Indice' });
    if (hints.length === 0) throw new Error('no hint button on screen');
    await act(async () => {
      fireEvent.press(hints[hints.length - 1]!);
    });
    if (screen.queryAllByTestId('train-run').length > 0) break;
  }
  await wait(10_000);
}

async function resetLevel() {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await press('Configuration');
  await press('Réinitialiser le niveau');
  const buttons = alert.mock.calls[alert.mock.calls.length - 1]![2]!;
  alert.mockRestore();
  await act(async () => {
    buttons.find((button) => button.text === 'Réinitialiser')!.onPress!();
  });
  await wait(600);
}

beforeEach(async () => {
  jest.useFakeTimers();
  sent.length = 0;
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    if (init?.body) sent.push(JSON.parse(String(init.body)));
    return { ok: true, status: 200, json: async () => ({ items: [] }) } as Response;
  }) as never;
  // A player who has seen the tutorial and typed a name; nothing else done yet.
  const document = createEmptyProgress();
  document.tutorialSeen = true;
  document.seenTerrains = ['obstacle', 'station', 'ice', 'bridge'];
  document.settings.playerName = 'Test';
  document.seenAchievements = [];
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(document));
});

afterEach(() => {
  cleanup();
  jest.useRealTimers();
});

it('MC-6: a solved free board is counted once, whatever the number of replays', async () => {
  render(<App />);
  await wait(3000);

  await press('Voyage libre');
  await press('En voiture !');
  const a = currentBoard();
  await solveWithHints();
  await wait(3000);
  const afterA = await report(`1. solved A=${a}`);

  await press('Changer les réglages');
  log(`   stack: ${stack()}`);
  await press('En voiture !');
  const b = currentBoard();
  expect(b).not.toBe(a);
  await solveWithHints();
  await wait(3000);
  const afterB = await report(`2. solved B=${b}`);

  // B's card offers the settings screen again; from there, the back buttons on screen
  // lead through B and the settings screen to A, which was never closed.
  await press('Changer les réglages');
  log(`   stack: ${stack()}`);
  await press('Retour au menu');
  await press('Retour à l’écran précédent');
  await press('Retour au menu');
  log(`   back three times, stack: ${stack()}`);
  expect(currentBoard()).toBe(a);

  await resetLevel();
  await solveWithHints();
  await wait(3000);
  const again = await report('3. reset A, solved A again');
  log(`   card shown: ${screen.queryByText(/Trajet terminé|Trajet déjà terminé/)?.props.children}`);

  // Control: with no other board in between, the same replay is not counted.
  await press('Changer les réglages');
  await press('Retour au menu');
  expect(currentBoard()).toBe(a);
  await resetLevel();
  await solveWithHints();
  await wait(3000);
  const control = await report('4. control: reset A, solved A a third time at once');

  expect(afterA.solves).toBe(1);
  expect(afterB.solves).toBe(2);
  expect(control).toEqual(again);
  log(`RESULT: 2 boards solved, ${again.solves} counted, ${again.tickets - afterB.tickets} extra tickets`);
  expect(again.solves).toBe(2);
  expect(again.tickets).toBe(afterB.tickets);
}, 240_000);

it('MC-6: the same board pays again and again, and the extra tickets stay after a restart', async () => {
  const app = render(<App />);
  await wait(3000);
  await press('Voyage libre');
  await press('En voiture !');
  const a = currentBoard();
  await solveWithHints();
  await wait(3000);
  const first = await report(`1. solved the only paying board, A=${a}`);

  for (let round = 1; round <= 3; round += 1) {
    await press('Changer les réglages');
    // A 4x4 board pays nothing; it only takes the place of A as the last one solved.
    await press('4×4');
    await press('En voiture !');
    await solveWithHints();
    await press('Changer les réglages');
    await press('Retour au menu');
    await press('Retour à l’écran précédent');
    await press('Retour au menu');
    expect(currentBoard()).toBe(a);
    await resetLevel();
    await solveWithHints();
    await wait(3000);
    await report(`2.${round} one 4x4 board, then back to A, reset, solved again`);
  }
  const last = await report('3. before closing the app');

  app.unmount();
  await wait(1000);
  render(<App />);
  await wait(3000);
  const reopened = await report('4. app reopened from storage');
  await press('Boutique');
  const shown = screen
    .queryAllByText(/^\d+$/)
    .map((node) => String(node.props.children));
  log(`   numbers on the shop screen (balance first): ${shown.slice(0, 1).join(',')}`);
  log(`RESULT: 1 paying board solved, ${reopened.tickets / 5} paid, ${reopened.tickets} tickets instead of ${first.tickets}`);
  expect(reopened).toEqual(last);
  expect(reopened.tickets).toBe(first.tickets);
}, 240_000);
