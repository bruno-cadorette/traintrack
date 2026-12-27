import { act, fireEvent, render } from '@testing-library/react-native';

import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { getLocalDateKey } from '../src/game/daily';
import { shiftDateKey } from '../src/game/dailyProgress';
import { DailyArchiveScreen } from '../src/screens/DailyArchiveScreen';
import { StatsScreen } from '../src/screens/StatsScreen';
import { createEmptyProgress } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({
  useProgress: jest.fn(),
}));

const mockedUseProgress = jest.mocked(useProgress);
const navigation = { goBack: jest.fn(), navigate: jest.fn() };
const today = getLocalDateKey(new Date());
const yesterday = shiftDateKey(today, -1);

function mockProgress(progress = createEmptyProgress()) {
  mockedUseProgress.mockReturnValue({
    progress,
    isDailyCompleted: (date: string) => Boolean(progress.completedDaily[date]),
  } as unknown as ReturnType<typeof useProgress>);
  return progress;
}

function renderScreen(Screen: typeof StatsScreen | typeof DailyArchiveScreen) {
  return render(
    <Screen navigation={navigation as never} route={{ key: 'k', name: 'Stats' } as never} />,
  );
}

beforeEach(() => {
  navigation.navigate.mockClear();
});

describe('DailyArchiveScreen', () => {
  it('replays a past day as an archive game', () => {
    mockProgress();
    const screen = renderScreen(DailyArchiveScreen);

    // Yesterday may belong to the previous month.
    if (yesterday.slice(0, 7) !== today.slice(0, 7)) {
      fireEvent.press(screen.getByRole('button', { name: 'Mois précédent' }));
    }
    fireEvent.press(screen.getByRole('button', { name: `${yesterday} : à jouer` }));

    expect(navigation.navigate).toHaveBeenCalledWith('Game', {
      mode: 'archive',
      puzzleId: `daily-${yesterday}`,
      date: yesterday,
    });
  });

  it('sends today to the regular daily puzzle', () => {
    mockProgress();
    const screen = renderScreen(DailyArchiveScreen);

    fireEvent.press(screen.getByRole('button', { name: `${today} : Aujourd’hui` }));

    expect(navigation.navigate).toHaveBeenCalledWith('Game', {
      mode: 'daily',
      puzzleId: `daily-${today}`,
      date: today,
    });
  });

  it('sends a day that has ended since the screen was drawn to the archive', () => {
    jest.useFakeTimers({ now: new Date(2026, 10, 6, 23, 59) });
    try {
      mockProgress();
      const screen = renderScreen(DailyArchiveScreen);
      const button = screen.getByRole('button', { name: '2026-11-06 : Aujourd’hui' });
      // The clock passes midnight before the screen is drawn again.
      jest.setSystemTime(new Date(2026, 10, 7, 0, 1));
      fireEvent.press(button);
      expect(navigation.navigate).toHaveBeenCalledWith('Game', {
        mode: 'archive',
        puzzleId: 'daily-2026-11-06',
        date: '2026-11-06',
      });

      act(() => jest.advanceTimersByTime(120_000));
      expect(screen.getByRole('button', { name: '2026-11-07 : Aujourd’hui' })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('cannot go past the current month', () => {
    mockProgress();
    const screen = renderScreen(DailyArchiveScreen);

    expect(
      screen.getByRole('button', { name: 'Mois suivant' }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});

describe('StatsScreen', () => {
  it('shows campaign and daily figures', () => {
    const progress = createEmptyProgress();
    progress.completedCampaignIds = [CAMPAIGN_PUZZLE_IDS[0]!];
    progress.campaignStars = { [CAMPAIGN_PUZZLE_IDS[0]!]: 3 };
    progress.completedDaily = { [today]: 'x' };
    progress.dailyBestTimes = { [today]: 75000 };
    mockProgress(progress);

    const screen = renderScreen(StatsScreen);

    expect(screen.getByLabelText('Niveaux terminés : 1 / 250')).toBeTruthy();
    expect(screen.getByLabelText('Étoiles : 3 / 750')).toBeTruthy();
    expect(screen.getByLabelText('Série actuelle : 1 jour')).toBeTruthy();
    expect(screen.getByLabelText('Meilleur temps : 01:15')).toBeTruthy();
    expect(screen.getByLabelText('La Forêt : Verrouillée')).toBeTruthy();
  });
});
