import { fireEvent, render } from '@testing-library/react-native';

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
    markTutorialSeen: jest.fn(async () => true),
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
  const screen = renderCampaign();

  fireEvent.scroll(screen.getByTestId('campaign-map'), {
    nativeEvent: { contentOffset: { x: 0, y: 0 } },
  });

  fireEvent.press(screen.getByRole('button', { name: /Niveau 250,/ }));
  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'campaign',
    puzzleId: CAMPAIGN_PUZZLE_IDS[249],
  });
  expect(screen.queryByRole('button', { name: /Niveau 1,/ })).toBeNull();
});

it('goes back to the menu', () => {
  const screen = renderCampaign();

  fireEvent.press(screen.getByRole('button', { name: 'Retour au menu' }));

  expect(navigation.goBack).toHaveBeenCalled();
});
