import { fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { CampaignScreen } from '../src/screens/CampaignScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);
const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
};

beforeEach(() => {
  const progress = createEmptyProgress();
  mockedUseProgress.mockReturnValue({
    progress,
    isLoading: false,
    storageError: null,
    saveCampaignDraft: jest.fn(async () => true),
    completeCampaign: jest.fn(async () => true),
    prepareDailySession: jest.fn(async () => true),
    saveDailyDraft: jest.fn(async () => true),
    completeDaily: jest.fn(async () => true),
    getCampaignDraft: () => undefined,
    getDailyDraft: () => undefined,
    isCampaignCompleted: () => false,
    isDailyCompleted: () => false,
    setLanguage: jest.fn(async () => true),
    setVibrationEnabled: jest.fn(async () => true),
    setSoundEnabled: jest.fn(async () => true),
    setBoard3d: jest.fn(async () => true),
    setReverseDragErases: jest.fn(async () => true),
    setPlayerName: jest.fn(async () => true),
    setTicketDay: jest.fn(async () => true),
    setPlayerId: jest.fn(async () => true),
    replaceProgress: jest.fn(async () => true),
    markTutorialSeen: jest.fn(async () => true),
    markTerrainSeen: jest.fn(async () => true),
    saveWeeklyDraft: jest.fn(async () => true),
    completeWeekly: jest.fn(async () => true),
    getWeeklyDraft: () => undefined,
    saveFreeDraft: jest.fn(async () => true),
    completeFree: jest.fn(async () => true),
    saveHellDraft: jest.fn(async () => true),
    completeHell: jest.fn(async () => true),
    getHellDraft: jest.fn(() => undefined),
    getFreeDraft: () => undefined,
    saveArchiveDraft: jest.fn(async () => true),
    completeArchive: jest.fn(async () => true),
    getArchiveDraft: () => undefined,
    getCampaignStars: () => undefined,
    setReminder: jest.fn(async () => true),
    buyCosmetic: jest.fn(async () => true),
    equipCosmetic: jest.fn(async () => true),
    setThemeMode: jest.fn(async () => true),
    markAchievementsSeen: jest.fn(async () => true),
  });
  navigation.goBack.mockClear();
  navigation.navigate.mockClear();
});

function renderCampaign() {
  return render(
    <CampaignScreen
      navigation={navigation as never}
      route={{ key: 'Campaign', name: 'Campaign', params: undefined } as never}
    />,
  );
}

it('opens at the bottom of the map and starts the selected level', () => {
  const screen = renderCampaign();

  // Only the stations near the first level are mounted when the map opens.
  expect(screen.queryByRole('button', { name: /Niveau 250,/ })).toBeNull();
  expect(screen.getAllByRole('button').length).toBeLessThan(CAMPAIGN_PUZZLE_IDS.length / 2);

  fireEvent.press(screen.getByRole('button', { name: /Niveau 1,/ }));

  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'campaign',
    puzzleId: CAMPAIGN_PUZZLE_IDS[0],
  });
});

it('mounts the far end of the line once the map is scrolled to the top', () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  navigation.navigate.mockClear();
  const screen = renderCampaign();

  fireEvent.scroll(screen.getByTestId('campaign-map'), {
    nativeEvent: { contentOffset: { x: 0, y: 0 } },
  });

  // The last zone is still locked for a new player.
  fireEvent.press(screen.getByRole('button', { name: 'Niveau 250, verrouillé' }));
  expect(navigation.navigate).not.toHaveBeenCalled();
  expect(alert).toHaveBeenCalledWith(
    'Zone verrouillée',
    'Termine 40 niveaux de Les Glaciers pour ouvrir la zone suivante.',
  );
  expect(screen.queryByRole('button', { name: /Niveau 1,/ })).toBeNull();
  alert.mockRestore();
});

it('opens the next zone once 40 levels of the previous one are done', () => {
  const progress = createEmptyProgress();
  progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, 40);
  mockedUseProgress.mockReturnValue({
    ...mockedUseProgress(),
    progress,
    isCampaignCompleted: (id: string) => progress.completedCampaignIds.includes(id),
    getCampaignStars: (id: string) =>
      progress.completedCampaignIds.includes(id) ? 2 : undefined,
  } as ReturnType<typeof useProgress>);
  navigation.navigate.mockClear();
  const screen = renderCampaign();

  fireEvent.press(screen.getByRole('button', { name: /Niveau 51,/ }));

  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'campaign',
    puzzleId: CAMPAIGN_PUZZLE_IDS[50],
  });
  expect(screen.getByLabelText('80 / 750 étoiles')).toBeTruthy();
});

it('goes back to the menu', () => {
  const screen = renderCampaign();

  fireEvent.press(screen.getByRole('button', { name: 'Retour au menu' }));

  expect(navigation.goBack).toHaveBeenCalled();
});
