import { fireEvent, render, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { FEATURES } from '../src/app/features';

import { getDailySelectionForDate } from '../src/content/daily';
import { getWeeklySelection } from '../src/content/weekly';
import { getLocalDateKey } from '../src/game/daily';
import { HomeScreen } from '../src/screens/HomeScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);

function createProgressContext(
  dailyCompleted: boolean,
): ReturnType<typeof useProgress> {
  const progress = createEmptyProgress();
  progress.tutorialSeen = true;
  const today = getLocalDateKey(new Date());
  if (dailyCompleted) {
    progress.completedDaily[today] = getDailySelectionForDate(today).puzzleId;
    progress.dailyBestTimes[today] = 87000;
  }

  return {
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
    isDailyCompleted: (date) => Boolean(progress.completedDaily[date]),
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
  };
}

function createNavigation() {
  return { navigate: jest.fn() };
}

function renderHome(navigation = createNavigation()) {
  const screen = render(
    <HomeScreen
      navigation={navigation as never}
      route={{ key: 'Home', name: 'Home', params: undefined } as never}
    />,
  );
  return { screen, navigation };
}

beforeEach(() => {
  mockedUseProgress.mockReturnValue(createProgressContext(true));
});

it('keeps the daily progress summary off the home screen after completion', () => {
  const { screen } = renderHome();

  expect(screen.queryByText('7 DERNIERS JOURS')).toBeNull();
  expect(screen.queryByText('SÉRIE ACTUELLE')).toBeNull();
  expect(screen.queryByText('MEILLEUR TEMPS')).toBeNull();
});

it('opens the daily summary directly when today’s puzzle is already complete', () => {
  const { screen, navigation } = renderHome();
  const daily = getDailySelectionForDate(new Date());

  fireEvent.press(screen.getByRole('button', { name: 'Puzzle du jour' }));

  expect(navigation.navigate).toHaveBeenCalledWith('DailySummary', {
    date: daily.date,
    puzzleId: daily.puzzleId,
    durationMs: 87000,
  });
});

it('opens the daily game when today’s puzzle is not complete', () => {
  mockedUseProgress.mockReturnValue(createProgressContext(false));
  const { screen, navigation } = renderHome();
  const daily = getDailySelectionForDate(new Date());

  fireEvent.press(screen.getByRole('button', { name: 'Puzzle du jour' }));

  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'daily',
    puzzleId: daily.puzzleId,
    date: daily.date,
  });
});

it('opens the campaign from its home option', () => {
  const { screen, navigation } = renderHome();

  fireEvent.press(screen.getByRole('button', { name: 'Jouer la campagne' }));

  expect(navigation.navigate).toHaveBeenCalledWith('Campaign');
});

it('opens configuration and saves language, vibration and sound preferences', () => {
  const progress = createProgressContext(true);
  mockedUseProgress.mockReturnValue(progress);
  const { screen } = renderHome();

  fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));

  expect(screen.getByText('Paramètres')).not.toBeNull();
  fireEvent.press(screen.getByRole('button', { name: 'English' }));
  expect(progress.setLanguage).toHaveBeenCalledWith('en');

  fireEvent.press(screen.getByRole('switch', { name: 'Vibration' }));
  expect(progress.setVibrationEnabled).toHaveBeenCalledWith(
    !progress.progress.settings.vibrationEnabled,
  );

  fireEvent.press(screen.getByRole('switch', { name: 'Effets sonores' }));
  expect(progress.setSoundEnabled).toHaveBeenCalledWith(
    !progress.progress.settings.soundEnabled,
  );
});

it('starts the tutorial by itself on first launch', () => {
  const progress = createProgressContext(false);
  progress.progress.tutorialSeen = false;
  mockedUseProgress.mockReturnValue(progress);

  const { navigation } = renderHome();

  expect(navigation.navigate).toHaveBeenCalledWith('Tutorial');
});

it('leaves players who have seen the tutorial on the menu', () => {
  const { navigation } = renderHome();

  expect(navigation.navigate).not.toHaveBeenCalled();
});

it('replays the tutorial from the configuration', () => {
  const { screen, navigation } = renderHome();

  fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
  fireEvent.press(screen.getByRole('button', { name: 'Revoir le tutoriel' }));

  expect(navigation.navigate).toHaveBeenCalledWith('Tutorial');
});

it('opens the archive and the statistics from the menu tiles', () => {
  const { screen, navigation } = renderHome();

  fireEvent.press(screen.getByRole('button', { name: 'Archives' }));
  fireEvent.press(screen.getByRole('button', { name: 'Statistiques' }));

  expect(navigation.navigate).toHaveBeenCalledWith('DailyArchive');
  expect(navigation.navigate).toHaveBeenCalledWith('Stats');
});

it('shows this week’s challenge ticket and opens it', () => {
  const { screen, navigation } = renderHome();
  const weekly = getWeeklySelection(getLocalDateKey(new Date()));

  expect(screen.getByText('DÉFI HEBDO')).toBeTruthy();
  expect(screen.getByText(/^À JOUER · [89]×[89]$/)).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Défi de la semaine' }));

  expect(navigation.navigate).toHaveBeenCalledWith('Game', {
    mode: 'weekly',
    puzzleId: weekly.puzzleId,
    date: weekly.week,
  });
});

it('shows the weekly challenge as in progress, then done with its time', () => {
  const context = createProgressContext(true);
  const weekly = getWeeklySelection(getLocalDateKey(new Date()));
  mockedUseProgress.mockReturnValue({
    ...context,
    getWeeklyDraft: () => ({
      week: weekly.week,
      puzzleId: weekly.puzzleId,
      grid: [{ kind: 'unknown' }],
      elapsedMs: 1000,
    }),
  });
  const first = renderHome();
  expect(first.screen.getByText(/^EN COURS · /)).toBeTruthy();
  first.screen.unmount();

  context.progress.weeklyBestTimes[weekly.week] = 300000;
  mockedUseProgress.mockReturnValue(context);
  const { screen } = renderHome();
  expect(screen.getByText(/^TERMINÉ · /)).toBeTruthy();
  expect(screen.getByText('Temps : 05:00')).toBeTruthy();
});

it('opens free play from its ticket, which shows the board under way', () => {
  const context = createProgressContext(true);
  context.progress.freeDraft = {
    puzzleId: 'free-5x5-n-abc123',
    grid: [{ kind: 'unknown' }],
    elapsedMs: 0,
  };
  context.progress.freeSolves = { '5x5': 2, '7x7': 1 };
  mockedUseProgress.mockReturnValue(context);
  const { screen, navigation } = renderHome();

  expect(screen.getByText('VOYAGE LIBRE')).toBeTruthy();
  expect(screen.getByText('EN COURS · 5×5')).toBeTruthy();
  expect(screen.getByText('3')).toBeTruthy();
  fireEvent.press(screen.getByRole('button', { name: 'Voyage libre' }));

  expect(navigation.navigate).toHaveBeenCalledWith('FreePlay');
});

it('hides the daily reminder while the feature is switched off', () => {
  const originalFlag = FEATURES.dailyReminders;
  FEATURES.dailyReminders = false;
  try {
    const { screen } = renderHome();

    fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));

    expect(screen.queryByRole('switch', { name: 'Rappel quotidien' })).toBeNull();
  } finally {
    FEATURES.dailyReminders = originalFlag;
  }
});

describe('daily reminder setting', () => {
  const originalOs = Platform.OS;
  const originalFlag = FEATURES.dailyReminders;

  beforeEach(() => {
    FEATURES.dailyReminders = true;
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: originalOs });
    FEATURES.dailyReminders = originalFlag;
  });

  it('asks for permission before turning the reminder on', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    const progress = createProgressContext(true);
    mockedUseProgress.mockReturnValue(progress);
    const { screen } = renderHome();

    fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
    fireEvent.press(screen.getByRole('switch', { name: 'Rappel quotidien' }));

    await waitFor(() => expect(progress.setReminder).toHaveBeenCalledWith(true));
  });

  it('explains when notifications are blocked', async () => {
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValueOnce({
      granted: false,
      canAskAgain: false,
    } as never);
    const progress = createProgressContext(true);
    mockedUseProgress.mockReturnValue(progress);
    const { screen } = renderHome();

    fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
    fireEvent.press(screen.getByRole('switch', { name: 'Rappel quotidien' }));

    expect(await screen.findByText(/Les notifications sont bloquées/)).toBeTruthy();
    expect(progress.setReminder).not.toHaveBeenCalled();
  });

  it('offers the reminder hours once it is on', () => {
    const progress = createProgressContext(true);
    progress.progress.settings.reminderEnabled = true;
    mockedUseProgress.mockReturnValue(progress);
    const { screen } = renderHome();

    fireEvent.press(screen.getByRole('button', { name: 'Configuration' }));
    fireEvent.press(screen.getByRole('button', { name: '9 h' }));

    expect(progress.setReminder).toHaveBeenCalledWith(true, 9);
  });
});
