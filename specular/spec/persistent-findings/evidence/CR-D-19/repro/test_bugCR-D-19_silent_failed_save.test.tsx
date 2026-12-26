/**
 * CR-D-19: a failed save is not shown on the shop (and on other screens).
 *
 * The whole app (App.tsx) is rendered and driven through its real UI. The only
 * thing that is not ordinary is the storage fault: AsyncStorage.setItem rejects,
 * as it does when the device storage or the browser quota is full.
 *
 * Run it with test_bugCR-D-19_run.sh, which copies it to <checkout>/tests/.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, renderHook, waitFor } from '@testing-library/react-native';
import { PropsWithChildren } from 'react';
import { Alert, AlertButton } from 'react-native';

import App from '../App';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { getTicketBalance } from '../src/game/wallet';
import { ProgressProvider, useProgress } from '../src/state/ProgressProvider';
import { PROGRESS_STORAGE_KEY, ProgressDocument } from '../src/storage/progressStorage';

// The library's own Jest mock: without a native layout event the app root stays empty.
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

const SAVE_FAILED = 'La dernière modification n’a pas pu être sauvegardée.';
const setItem = AsyncStorage.setItem as jest.Mock;
const realSetItem = setItem.getMockImplementation()!;
const diskFull = async () => {
  throw new Error('database or disk is full (code 13 SQLITE_FULL)');
};

const log = (...parts: unknown[]) => process.stdout.write(`[CR-D-19] ${parts.join(' ')}\n`);

type Screen = ReturnType<typeof render>;

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);
}

/** Plays through the provider's own actions, storage working, to earn tickets. */
async function earnTickets(purchases: string[] = [], dump = false) {
  const wrapper = ({ children }: PropsWithChildren) => (
    <ProgressProvider>{children}</ProgressProvider>
  );
  const hook = renderHook(() => useProgress(), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  await act(async () => {
    await hook.result.current.markTutorialSeen();
    for (const id of CAMPAIGN_PUZZLE_IDS.slice(0, 20)) {
      await hook.result.current.completeCampaign(id, 3);
    }
    for (const id of purchases) {
      expect(await hook.result.current.buyCosmetic(id)).toBe(true);
    }
  });
  hook.unmount();
  // The same save feeds the Chrome run (test_bugCR-D-19_chrome.cjs).
  const out = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
    .CRD19_SAVE_OUT;
  if (dump && out) {
    require('node:fs').writeFileSync(out, (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!);
  }
}

/** Opens the app and lets its start-up writes (player id, ticket day, badges) settle. */
async function openApp(): Promise<Screen> {
  const screen = render(<App />);
  await screen.findByRole('button', { name: 'Boutique' });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  return screen;
}

async function openShopTab(screen: Screen, tab: string) {
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Boutique' }));
  });
  fireEvent.press(await screen.findByRole('tab', { name: tab }));
}

/** Presses the card, then "Acheter" in the confirmation. */
async function buy(screen: Screen, label: string) {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  fireEvent.press(screen.getByRole('button', { name: label }));
  const buttons = alert.mock.calls[0]![2] as AlertButton[];
  await act(async () => {
    buttons.find(({ text }) => text === 'Acheter')!.onPress!();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  const alerts = alert.mock.calls.length;
  alert.mockRestore();
  return alerts;
}

/** Everything the player can read, including what is hidden under the current screen. */
function warnings(screen: Screen) {
  return {
    visible: screen.queryAllByText(SAVE_FAILED).length,
    anywhere: screen.queryAllByText(SAVE_FAILED, { includeHiddenElements: true }).length,
  };
}

function labels(screen: Screen, pattern: RegExp) {
  return screen.getAllByLabelText(pattern).map((node) => node.props.accessibilityLabel);
}

beforeEach(async () => {
  // No request ever leaves the test: the leaderboard screen gets a network error.
  globalThis.fetch = jest.fn(async () => {
    throw new TypeError('Network request failed');
  }) as unknown as typeof fetch;
  setItem.mockImplementation(realSetItem);
  await AsyncStorage.clear();
});

afterEach(() => {
  setItem.mockImplementation(realSetItem);
});

it('A. shows a purchase as done while it was not stored, and loses it at the next start', async () => {
  await earnTickets();
  let screen = await openApp();
  await openShopTab(screen, 'Rails');
  const before = labels(screen, /^[0-9]+ billets$|^Cuivre/);
  log('A shop before purchase       :', JSON.stringify(before));

  setItem.mockImplementation(diskFull);
  const callsBefore = setItem.mock.calls.length;
  const alerts = await buy(screen, 'Cuivre, 120 billets');
  const failed = setItem.mock.calls.length - callsBefore;

  log('A failed writes              :', failed);
  log('A shop after failed purchase :', JSON.stringify(labels(screen, /^[0-9]+ billets$|^Cuivre/)));
  log('A alerts raised by the app   :', alerts, '(1 = the purchase confirmation only)');
  log('A save warning on the shop   :', JSON.stringify(warnings(screen)));
  log('A stored ownedCosmetics      :', JSON.stringify((await stored()).ownedCosmetics));
  expect(failed).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: 'Cuivre, équipé' })).toBeTruthy();
  const silent = warnings(screen).visible === 0 && alerts === 1;

  // The player leaves the app from the shop; the storage works again at the next start.
  screen.unmount();
  setItem.mockImplementation(realSetItem);
  screen = await openApp();
  await openShopTab(screen, 'Rails');
  log('A shop after restart         :', JSON.stringify(labels(screen, /^[0-9]+ billets$|^Cuivre/)));
  log('A save warning after restart :', JSON.stringify(warnings(screen)));
  const lost = screen.queryByRole('button', { name: 'Cuivre, 120 billets' }) !== null;
  screen.unmount();

  log('A RESULT silent =', silent, ' lost =', lost);
  // Expected behaviour (ARCHITECTURE.md:226): the failure is indicated.
  expect({ silent, lost }).toEqual({ silent: false, lost: true });
});

it('B. one failed write is enough when no later change saves the document again', async () => {
  // "New look" (first purchase) is already earned: the badge banner writes nothing more.
  await earnTickets(['rail-copper']);
  let screen = await openApp();
  await openShopTab(screen, 'Fumée');

  setItem.mockImplementationOnce(diskFull);
  await buy(screen, 'Étincelles, 200 billets');
  const silent = warnings(screen).visible === 0;
  log('B shop after one failed write:', JSON.stringify(labels(screen, /^Étincelles/)));
  log('B save warning on the shop   :', JSON.stringify(warnings(screen)));
  screen.unmount();

  screen = await openApp();
  await openShopTab(screen, 'Fumée');
  log('B shop after restart         :', JSON.stringify(labels(screen, /^Étincelles/)));
  const lost = screen.queryByRole('button', { name: 'Étincelles, 200 billets' }) !== null;
  screen.unmount();
  log('B RESULT silent =', silent, ' lost =', lost);
  expect({ silent, lost }).toEqual({ silent: false, lost: true });
});

it('C. shows an equipped item as put on while the change was not stored', async () => {
  await earnTickets(['rail-copper']);
  let screen = await openApp();
  await openShopTab(screen, 'Rails');

  setItem.mockImplementation(diskFull);
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Acier, possédé' }));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  const silent = warnings(screen).visible === 0;
  log('C shop after failed equip    :', JSON.stringify(labels(screen, /^Acier|^Cuivre/)));
  log('C save warning on the shop   :', JSON.stringify(warnings(screen)));
  screen.unmount();

  setItem.mockImplementation(realSetItem);
  screen = await openApp();
  await openShopTab(screen, 'Rails');
  log('C shop after restart         :', JSON.stringify(labels(screen, /^Acier|^Cuivre/)));
  const lost = screen.queryByRole('button', { name: 'Cuivre, équipé' }) !== null;
  screen.unmount();
  log('C RESULT silent =', silent, ' lost =', lost);
  expect({ silent, lost }).toEqual({ silent: false, lost: true });
});

it('D. control: the provider knows, and Home shows the same failure once the player goes back', async () => {
  await earnTickets();
  const screen = await openApp();
  await openShopTab(screen, 'Rails');
  setItem.mockImplementation(diskFull);
  await buy(screen, 'Cuivre, 120 billets');
  const onShop = warnings(screen);
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Retour au menu' }));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  const onHome = warnings(screen);
  log('D warning on shop / on home  :', JSON.stringify(onShop), '/', JSON.stringify(onHome));
  expect(onHome.visible).toBe(1);

  // The same error stays set while the player visits the other screens.
  const seen: Record<string, number> = {};
  for (const [name, button] of [
    ['DailyArchive', /^Archives/],
    ['Stats', /^Statistiques/],
    ['FreePlay', /^Voyage libre/],
    ['Leaderboard', /^Ouvrir le classement/],
  ] as const) {
    const target = screen.queryAllByRole('button', { name: button })[0];
    if (!target) {
      seen[name] = -1;
      continue;
    }
    await act(async () => {
      fireEvent.press(target);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    seen[name] = warnings(screen).visible;
    await act(async () => {
      fireEvent.press(screen.getAllByRole('button', { name: /^Retour/ }).at(-1)!);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  }
  log('D warning on other screens   :', JSON.stringify(seen), '(-1 = button not found)');
  log('D back on home               :', JSON.stringify(warnings(screen)));
  screen.unmount();
});

it('F. (Level 1, slow write) a move whose save fails after the player left the game for free play', async () => {
  await earnTickets();
  let screen = await openApp();
  const press = async (name: string | RegExp) =>
    act(async () => {
      fireEvent.press(screen.getAllByRole('button', { name }).at(-1)!);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
  await press('Voyage libre');
  await press('En voiture !');
  await press('C’est parti !'); // closes the introduction of the board's special ground
  const rejects: ((error: Error) => void)[] = [];
  setItem.mockImplementation(() => new Promise((_, reject) => rejects.push(reject)));
  await press('Indice'); // plays one move, which saves the draft
  await press(/^Retour/);
  const onFreePlay = screen.queryByRole('button', { name: 'En voiture !' }) !== null;
  const pending = rejects.length;
  setItem.mockImplementation(diskFull);
  await act(async () => {
    rejects.forEach((reject) => reject(new Error('database or disk is full (code 13 SQLITE_FULL)')));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  const draftShown = screen.queryByRole('button', { name: 'Reprendre le trajet en cours' }) !== null;
  log('F on free play =', onFreePlay, ' writes pending when leaving =', pending);
  log('F draft offered to resume    :', draftShown, ' save warning:', JSON.stringify(warnings(screen)));
  const silent = warnings(screen).visible === 0;
  screen.unmount();
  setItem.mockImplementation(realSetItem);
  screen = await openApp();
  await press('Voyage libre');
  const lost = screen.queryByRole('button', { name: 'Reprendre le trajet en cours' }) === null;
  screen.unmount();
  log('F RESULT silent =', silent, ' lost =', lost);
  expect({ onFreePlay, pending, draftShown }).toEqual({ onFreePlay: true, pending: 1, draftShown: true });
  expect({ silent, lost }).toEqual({ silent: false, lost: true });
});

it('G. limit: after a first purchase, the badge banner saves again, so one failed write heals', async () => {
  await earnTickets();
  let screen = await openApp();
  await openShopTab(screen, 'Rails');
  setItem.mockImplementationOnce(diskFull);
  await buy(screen, 'Cuivre, 120 billets');
  log('G stored after one failure   :', JSON.stringify((await stored()).ownedCosmetics));
  screen.unmount();
  screen = await openApp();
  await openShopTab(screen, 'Rails');
  log('G shop after restart         :', JSON.stringify(labels(screen, /^Cuivre/)));
  expect(screen.getByRole('button', { name: 'Cuivre, équipé' })).toBeTruthy();
  screen.unmount();
});

it('E. control: with working storage the same purchase survives a restart', async () => {
  await earnTickets([], true);
  let screen = await openApp();
  await openShopTab(screen, 'Rails');
  await buy(screen, 'Cuivre, 120 billets');
  screen.unmount();
  screen = await openApp();
  await openShopTab(screen, 'Rails');
  log('E shop after restart         :', JSON.stringify(labels(screen, /^[0-9]+ billets$|^Cuivre/)));
  expect(screen.getByRole('button', { name: 'Cuivre, équipé' })).toBeTruthy();
  screen.unmount();
});
