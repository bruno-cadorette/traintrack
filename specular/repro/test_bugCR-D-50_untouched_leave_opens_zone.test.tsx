/*
 * CR-D-50: importing a save from inside a campaign level whose zone is locked in
 * that save, then leaving the level without drawing, opens the zone for good.
 *
 * Level 0: the real <App />, driven by presses and a pasted code only. The two
 * starting saves are ordinary stored documents, as in the project's own tests;
 * the save code is read from the app's own export field. Run through
 * test_bugCR-D-50_run.sh, which copies this file into a checkout.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert, AlertButton, AppState } from 'react-native';

import App from '../App';
import { navigationRef } from '../src/app/navigation';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { TERRAINS } from '../src/game/types';
import {
  createEmptyProgress,
  PROGRESS_STORAGE_KEY,
  ProgressDocument,
  serializeProgress,
} from '../src/storage/progressStorage';

jest.setTimeout(120_000);

/** 'open': the source has the defect. 'locked': it does not (old version, or a fix). */
const EXPECTED = process.env.CRD50_EXPECT === 'locked' ? 'locked' : 'open';
/** Level 51 is the first of zone 2; level 52 is another one of that zone. */
const LEVEL = 51;
const OTHER_LEVEL = 52;
const LEVEL_ID = CAMPAIGN_PUZZLE_IDS[LEVEL - 1]!;

const originalFetch = globalThis.fetch;
const alert = jest.spyOn(Alert, 'alert');
const appStateListeners = new Set<(status: string) => void>();

type Screen = Awaited<ReturnType<typeof start>>;

async function pass(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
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

/** The screen on top is the last one mounted. */
function button(screen: Screen, name: string | RegExp) {
  const found = screen.getAllByRole('button', { name });
  return found[found.length - 1]!;
}

async function press(screen: Screen, name: string | RegExp) {
  fireEvent.press(button(screen, name));
  await pass(1000);
}

const route = () => navigationRef.getCurrentRoute()!.name;

async function stored(): Promise<ProgressDocument> {
  return JSON.parse((await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!) as ProgressDocument;
}

function save(finishedLevels: number): ProgressDocument {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  progress.seenTerrains = [...TERRAINS];
  progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, finishedLevels);
  progress.campaignStars = Object.fromEntries(
    progress.completedCampaignIds.map((id) => [id, 2 as const]),
  );
  return progress;
}

async function useDevice(progress: ProgressDocument) {
  await AsyncStorage.clear();
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, serializeProgress(progress));
}

/** The other device: 5 levels finished, zone 2 locked. Its code comes from Settings > Exporter. */
async function exportFromOtherDevice(): Promise<string> {
  await useDevice(save(5));
  const screen = await start();
  await press(screen, 'Configuration');
  await press(screen, 'Exporter');
  const code = screen.getByLabelText('Code de sauvegarde').props.value as string;
  screen.unmount();
  await pass(5000);
  expect(code).toMatch(/^TRAINTRACK\d\./);
  return code;
}

async function importInSettings(screen: Screen, code: string) {
  await press(screen, 'Configuration');
  await press(screen, 'Importer');
  fireEvent.changeText(screen.getByLabelText('Code de sauvegarde'), code);
  await press(screen, 'Importer ce code');
  const buttons = alert.mock.lastCall![2] as AlertButton[];
  await act(async () => {
    buttons.find(({ text }) => text === 'Remplacer')!.onPress!();
  });
  await pass(1000);
  // Not checked through the "Partie importée !" message: a game reloads its
  // screen on import, which closes the panel that shows it.
  expect((await stored()).completedCampaignIds).toHaveLength(5);
  await press(screen, 'Fermer les paramètres');
}

const banner = (screen: Screen) =>
  (screen.queryByLabelText(/^SUCCÈS DÉBLOQUÉ/)?.props.accessibilityLabel as string | undefined) ??
  'none';

const label = (screen: Screen, level: number) =>
  button(screen, new RegExp(`^Niveau ${level},`)).props.accessibilityLabel as string;

type Seen = {
  mapSays: string;
  opensOtherLevel: boolean;
  tickets: string;
  canBuyFor150: boolean;
};

/** What the player finds after closing the app and opening it again. */
async function reopenAndLook(name: string): Promise<Seen> {
  const screen = await start();
  await press(screen, 'Boutique');
  const tickets = screen.getByLabelText(/^\d+ billets$/).props.accessibilityLabel as string;
  fireEvent.press(screen.getByRole('tab', { name: 'Peintures' }));
  await pass(100);
  const item = button(screen, /, 150 billets$/);
  const canBuyFor150 = item.props.accessibilityState?.disabled === false;
  await act(async () => navigationRef.goBack());
  await pass(1000);

  await press(screen, 'Jouer la campagne');
  fireEvent.scroll(screen.getByTestId('campaign-map'), {
    nativeEvent: { contentOffset: { x: 0, y: mapOffset } },
  });
  await pass(100);
  const mapSays = label(screen, OTHER_LEVEL);
  await press(screen, new RegExp(`^Niveau ${OTHER_LEVEL},`));
  const opensOtherLevel = route() === 'Game';
  screen.unmount();
  await pass(5000);

  const document = await stored();
  const draft = document.campaignDrafts[LEVEL_ID];
  console.log(
    [
      `[CR-D-50] ${name}`,
      `  finished levels in zone 1 (40 needed)      : ${document.completedCampaignIds.length}`,
      `  stored draft of level ${LEVEL}                   : ${
        draft
          ? `untouched=${draft.untouched === true}, elapsedMs=${draft.elapsedMs}`
          : 'none'
      }`,
      `  new-horizons in seenAchievements           : ${document.seenAchievements?.includes('new-horizons')}`,
      `  after restart, map says                    : ${mapSays}`,
      `  after restart, pressing level ${OTHER_LEVEL} opens it   : ${opensOtherLevel}`,
      `  after restart, shop balance                : ${tickets}`,
      `  after restart, 150-ticket item can be bought: ${canBuyFor150}`,
    ].join('\n'),
  );
  return { mapSays, opensOtherLevel, tickets, canBuyFor150 };
}

const LOCKED: Seen = {
  mapSays: `Niveau ${OTHER_LEVEL}, verrouillé`,
  opensOtherLevel: false,
  tickets: '120 billets',
  canBuyFor150: false,
};
const OPEN: Seen = {
  mapSays: expect.stringMatching(/^Niveau 52, grille .*JOUER$/) as never,
  opensOtherLevel: true,
  tickets: '170 billets',
  canBuyFor150: true,
};
const AFTER_LEAVING = EXPECTED === 'open' ? OPEN : LOCKED;

/** This device: 40 levels finished, so level 51 can be opened from the map. */
async function openLevelOnThisDevice() {
  await useDevice(save(40));
  const screen = await start();
  // This save's own achievement banners play first, one after the other.
  for (let shown = 0; shown < 10 && banner(screen) !== 'none'; shown += 1) {
    await pass(4000);
  }
  expect(banner(screen)).toBe('none');
  await press(screen, 'Jouer la campagne');
  await press(screen, new RegExp(`^Niveau ${LEVEL},`));
  expect(route()).toBe('Game');
  return screen;
}

let code = '';
let mapOffset = 0;

beforeEach(async () => {
  jest.useFakeTimers({ now: new Date(2026, 10, 6, 12) });
  jest.spyOn(console, 'log');
  // Nothing may reach a real server.
  globalThis.fetch = jest.fn(async () => {
    throw new Error('offline');
  }) as never;
  alert.mockReset();
  appStateListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((
    type: string,
    listener: (status: string) => void,
  ) => {
    if (type === 'change') {
      appStateListeners.add(listener);
    }
    return { remove: () => appStateListeners.delete(listener) };
  }) as never);
  if (code) {
    return;
  }
  // Where the map opens when level 51 is next: this scrolls level 52 into view.
  await useDevice(save(50));
  const screen = await start();
  await press(screen, 'Jouer la campagne');
  mapOffset = screen.getByTestId('campaign-map').props.contentOffset.y as number;
  screen.unmount();
  await pass(5000);
  code = await exportFromOtherDevice();
});

afterEach(() => {
  const requests = jest.mocked(globalThis.fetch).mock.calls.length;
  globalThis.fetch = originalFetch;
  jest.useRealTimers();
  expect(requests).toBe(0);
});

it('MAIN: import inside level 51, then the back button, nothing drawn', async () => {
  const screen = await openLevelOnThisDevice();
  await importInSettings(screen, code);
  const before = await stored();
  expect(before.campaignDrafts).toEqual({});
  expect(before.completedCampaignIds).toHaveLength(5);
  const bannerBefore = banner(screen);
  await press(screen, 'Retour à l’écran précédent');
  expect(route()).toBe('Campaign');
  await pass(1000);
  const shown = banner(screen);
  console.log(`[CR-D-50] MAIN: banner before leaving = ${bannerBefore}, after leaving = ${shown}`);
  expect(bannerBefore).toBe('none');
  expect(shown).toBe(EXPECTED === 'open' ? 'SUCCÈS DÉBLOQUÉ : Nouveaux horizons' : 'none');
  screen.unmount();
  await pass(5000);

  expect(await reopenAndLook('MAIN: import in level 51, back button, no move')).toEqual(
    AFTER_LEAVING,
  );
});

it('VARIANT: import inside level 51, then switch to another app, nothing drawn', async () => {
  const screen = await openLevelOnThisDevice();
  await importInSettings(screen, code);
  act(() => appStateListeners.forEach((listener) => listener('background')));
  await pass(1000);
  // The system closes the app in the background: nothing else runs.
  const storedInBackground = (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
  screen.unmount();
  await pass(5000);
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, storedInBackground);

  expect(await reopenAndLook('VARIANT: import in level 51, app sent to background')).toEqual(
    AFTER_LEAVING,
  );
});

it('CONTROL: import inside level 51, app killed before leaving the level', async () => {
  const screen = await openLevelOnThisDevice();
  await importInSettings(screen, code);
  await pass(1000);
  const storedAtKill = (await AsyncStorage.getItem(PROGRESS_STORAGE_KEY))!;
  screen.unmount();
  await pass(5000);
  // A killed app runs no cleanup: put back what the storage held at that moment.
  await AsyncStorage.setItem(PROGRESS_STORAGE_KEY, storedAtKill);

  expect(await reopenAndLook('CONTROL: import in level 51, killed before leaving')).toEqual(LOCKED);
});

it('CONTROL: import from the home screen, no game open', async () => {
  await useDevice(save(40));
  const screen = await start();
  await importInSettings(screen, code);
  screen.unmount();
  await pass(5000);

  expect(await reopenAndLook('CONTROL: import from the home screen')).toEqual(LOCKED);
});

it('SCOPE: import inside level 51, one hint, then the back button', async () => {
  const screen = await openLevelOnThisDevice();
  await importInSettings(screen, code);
  await press(screen, 'Indice');
  await press(screen, 'Retour à l’écran précédent');
  screen.unmount();
  await pass(5000);

  // A drawn board is real progress for getUnlockedZones, on every version tried.
  expect(await reopenAndLook('SCOPE: import in level 51, one hint, back button')).toEqual(OPEN);
});
