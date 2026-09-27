import { fireEvent, render } from '@testing-library/react-native';
import { Share } from 'react-native';

import { DailySummaryScreen } from '../src/screens/DailySummaryScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);
const navigation = {
  goBack: jest.fn(),
  navigate: jest.fn(),
  replace: jest.fn(),
};
const route = {
  key: 'DailySummary',
  name: 'DailySummary',
  params: {
    date: '2025-01-04',
    puzzleId: 'daily-2025-01-04',
    durationMs: 65000,
  },
};

beforeEach(() => {
  const progress = createEmptyProgress();
  progress.completedDaily['2025-01-02'] = 'daily-2025-01-02';
  progress.completedDaily['2025-01-03'] = 'daily-2025-01-03';
  progress.dailyBestTimes['2025-01-02'] = 90000;
  progress.dailyBestTimes['2025-01-03'] = 70000;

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
    markTerrainSeen: jest.fn(async () => true),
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
  navigation.navigate.mockClear();
  navigation.replace.mockClear();
});

it('shows the daily result with the seven-day history, streak, and a new record', () => {
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  expect(screen.getByText('Chemin terminé')).toBeTruthy();
  expect(screen.getByText('7 DERNIERS JOURS')).toBeTruthy();
  fireEvent(screen.getByTestId('week-tickets'), 'layout', {
    nativeEvent: { layout: { height: 110, width: 330, x: 0, y: 0 } },
  });
  expect(screen.getByText('SÉRIE ACTUELLE')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  expect(screen.getByText('jours')).toBeTruthy();
  expect(screen.getByText('01:05')).toBeTruthy();
  expect(screen.getByText('NOUVEAU RECORD !')).toBeTruthy();
  expect(screen.getAllByLabelText(/: Terminé$/)).toHaveLength(3);
  expect(screen.getAllByLabelText(/: Non terminé$/)).toHaveLength(4);
});

it('shows the previous best when the run is not a record', () => {
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={{ ...route, params: { ...route.params, durationMs: 80000 } } as never}
    />,
  );

  expect(screen.getByText('01:20')).toBeTruthy();
  expect(screen.getByText('Record : 01:10')).toBeTruthy();
  expect(screen.queryByText('NOUVEAU RECORD !')).toBeNull();
});

it('shares the result and offers replay or return to the home screen', () => {
  const share = jest
    .spyOn(Share, 'share')
    .mockResolvedValue({ action: Share.sharedAction } as never);
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Partager mon temps' }));
  expect(share).toHaveBeenCalledWith({
    title: 'Puzzle du jour TrainTrack',
    message: 'TrainTrack : puzzle du jour (2025-01-04)\nRésolu en 01:05.',
  });

  fireEvent.press(screen.getByRole('button', { name: 'Rejouer' }));
  expect(navigation.replace).toHaveBeenCalledWith('Game', {
    mode: 'daily',
    puzzleId: 'daily-2025-01-04',
    date: '2025-01-04',
  });

  fireEvent.press(screen.getAllByRole('button', { name: 'Retour au menu' })[1]!);
  expect(navigation.navigate).toHaveBeenCalledWith('Home');
});
