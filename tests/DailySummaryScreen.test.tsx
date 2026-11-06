import { fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { getPuzzleById } from '../src/content/puzzles';
import { DailySummaryScreen } from '../src/screens/DailySummaryScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);
const share = jest
  .spyOn(Share, 'share')
  .mockResolvedValue({ action: Share.sharedAction } as never);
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
  navigation.navigate.mockClear();
  navigation.replace.mockClear();
  jest.mocked(Sharing.shareAsync).mockClear();
  jest.mocked(captureRef).mockClear();
  share.mockClear();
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

it('draws the day as a ticket off screen, ready to be shared as a picture', () => {
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );
  const puzzle = getPuzzleById('daily-2025-01-04')!;
  const ticket = within(screen.getByTestId('share-ticket', { includeHiddenElements: true }));
  const hidden = { includeHiddenElements: true };

  expect(ticket.getByText('TRAIN TRACK', hidden)).toBeTruthy();
  expect(ticket.getByText('Puzzle du jour', hidden)).toBeTruthy();
  expect(ticket.getByText('01:05', hidden)).toBeTruthy();
  expect(ticket.getByText(`${puzzle.rows}×${puzzle.columns}`, hidden)).toBeTruthy();
  expect(ticket.getByText('3', hidden)).toBeTruthy();
  expect(ticket.getByText('COMPOSTÉ', hidden)).toBeTruthy();
  expect(ticket.getByText('JANV', hidden)).toBeTruthy();
  expect(ticket.getByText('N° 250104-7676', hidden)).toBeTruthy();
  expect(ticket.getAllByLabelText(/: Terminé$/, hidden)).toHaveLength(3);
  // The picture stays out of the screen reader's way.
  expect(screen.getAllByText('01:05')).toHaveLength(1);
});

it('shares the ticket picture and offers replay or return to the home screen', async () => {
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Partager mon temps' }));
  await waitFor(() =>
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/ticket.png', {
      dialogTitle: 'Puzzle du jour TrainTrack',
      mimeType: 'image/png',
      UTI: 'public.png',
    }),
  );
  expect(captureRef).toHaveBeenCalledWith(
    expect.anything(),
    expect.objectContaining({ format: 'png', result: 'tmpfile' }),
  );
  expect(share).not.toHaveBeenCalled();

  fireEvent.press(screen.getByRole('button', { name: 'Rejouer' }));
  expect(navigation.replace).toHaveBeenCalledWith('Game', {
    mode: 'daily',
    puzzleId: 'daily-2025-01-04',
    date: '2025-01-04',
  });

  fireEvent.press(screen.getAllByRole('button', { name: 'Retour au menu' })[1]!);
  expect(navigation.navigate).toHaveBeenCalledWith('Home');
});

it('falls back to a text recap when the picture cannot be taken', async () => {
  jest.mocked(captureRef).mockRejectedValueOnce(new Error('capture impossible'));
  const screen = render(
    <DailySummaryScreen
      navigation={navigation as never}
      route={route as never}
    />,
  );

  fireEvent.press(screen.getByRole('button', { name: 'Partager mon temps' }));
  await waitFor(() =>
    expect(share).toHaveBeenCalledWith({
      title: 'Puzzle du jour TrainTrack',
      message: 'TrainTrack · puzzle du jour (2025-01-04)\n🚂 01:05 · 🔥 3 jours\n⬜⬜⬜⬜🟩🟩🟩',
    }),
  );
  expect(Sharing.shareAsync).not.toHaveBeenCalled();
});
