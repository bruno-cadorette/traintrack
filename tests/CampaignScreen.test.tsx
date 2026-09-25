import { fireEvent, render } from '@testing-library/react-native';

import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { getPuzzleById } from '../src/content/puzzles';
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
  });
  navigation.goBack.mockClear();
  navigation.navigate.mockClear();
});

it('shows every campaign station and starts the selected level', () => {
  const screen = render(
    <CampaignScreen
      navigation={navigation as never}
      route={{ key: 'Campaign', name: 'Campaign', params: undefined } as never}
    />,
  );

  expect(screen.getAllByRole('button')).toHaveLength(CAMPAIGN_PUZZLE_IDS.length + 1);
  expect(screen.getByRole('button', { name: /Niveau 50/ })).toBeTruthy();

  fireEvent.press(screen.getByRole('button', { name: /Niveau 1,/ }));

  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'campaign',
    puzzleId: CAMPAIGN_PUZZLE_IDS[0],
  });
});
