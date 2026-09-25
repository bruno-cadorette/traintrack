import React from 'react';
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
    puzzleId: 'yard-01',
    durationMs: 65000,
  },
};

beforeEach(() => {
  const progress = createEmptyProgress();
  progress.completedDaily['2025-01-02'] = 'switch-02';
  progress.completedDaily['2025-01-03'] = 'bridge-03';
  progress.dailyBestTimes['2025-01-02'] = 90000;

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
  navigation.navigate.mockClear();
  navigation.replace.mockClear();
});

it('shows the daily result with the seven-day history, streak, and best time', () => {
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  expect(screen.getByText('Chemin terminé')).toBeTruthy();
  expect(screen.getByText('7 DERNIERS JOURS')).toBeTruthy();
  expect(screen.getByText('SÉRIE ACTUELLE')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  expect(screen.getByText('jours')).toBeTruthy();
  expect(screen.getAllByText('01:05')).toHaveLength(2);
  expect(screen.getAllByText('✓')).toHaveLength(4);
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
    puzzleId: 'yard-01',
    date: '2025-01-04',
  });

  fireEvent.press(screen.getAllByRole('button', { name: 'Retour au menu' })[1]!);
  expect(navigation.navigate).toHaveBeenCalledWith('Home');
});

it('shows the summary for an older completion without a saved time', () => {
  const progress = createEmptyProgress();
  progress.completedDaily['2025-01-04'] = 'yard-01';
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
    isDailyCompleted: () => true,
    setLanguage: jest.fn(async () => true),
    setVibrationEnabled: jest.fn(async () => true),
  });

  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={{
        ...route,
        params: { date: '2025-01-04', puzzleId: 'yard-01' },
      } as never}
    />,
  );

  expect(screen.getByText('7 DERNIERS JOURS')).toBeTruthy();
  expect(screen.getAllByText('Aucun pour l’instant')).toHaveLength(2);
  expect(screen.queryByRole('button', { name: 'Partager mon temps' })).toBeNull();
});
