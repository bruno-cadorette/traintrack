import { fireEvent, render } from '@testing-library/react-native';

import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import { CAMPAIGN_LEVELS_PER_ZONE } from '../src/content/campaignLevels';
import { getLocalDateKey } from '../src/game/daily';
import { shiftDateKey } from '../src/game/dailyProgress';
import { AchievementsScreen } from '../src/screens/AchievementsScreen';
import { StampBookScreen } from '../src/screens/StampBookScreen';
import { createEmptyProgress, ProgressDocument } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));

const mockedUseProgress = jest.mocked(useProgress);
const navigation = { goBack: jest.fn(), navigate: jest.fn() };
const today = getLocalDateKey(new Date());

function mockProgress(progress: ProgressDocument) {
  mockedUseProgress.mockReturnValue({
    isLoading: false,
    progress,
  } as unknown as ReturnType<typeof useProgress>);
}

/** Meadow finished with 2 stars, and a 7-day streak in March 2025. */
function travelledProgress(language: 'fr' | 'en' = 'fr') {
  const progress = createEmptyProgress();
  progress.settings.language = language;
  CAMPAIGN_PUZZLE_IDS.slice(0, CAMPAIGN_LEVELS_PER_ZONE).forEach((id) => {
    progress.completedCampaignIds.push(id);
    progress.campaignStars[id] = 2;
  });
  for (let offset = 0; offset < 7; offset += 1) {
    const date = shiftDateKey('2025-03-10', offset);
    progress.completedDaily[date] = `daily-${date}`;
  }
  return progress;
}

function renderBook() {
  return render(
    <StampBookScreen navigation={navigation as never} route={{ key: 'k', name: 'StampBook' } as never} />,
  );
}

beforeEach(() => {
  navigation.goBack.mockClear();
  navigation.navigate.mockClear();
});

describe('StampBookScreen', () => {
  it('inks earned stamps and leaves hints on the empty outlines', () => {
    mockProgress(travelledProgress());
    const screen = renderBook();

    expect(screen.getByRole('header', { name: 'Carnet de voyage' })).toBeTruthy();
    // Meadow + 7-day streak, out of 10 zone stamps, 3 streaks and this month.
    expect(screen.getByLabelText('Carnet de voyage, 2 / 14 tampons')).toBeTruthy();

    expect(screen.getByTestId('stamp-zone-1').props.accessibilityLabel).toBe(
      'La Prairie, terminée : tampon obtenu',
    );
    // On the inked ribbon, and faintly in the empty gold seal beside it.
    expect(screen.getAllByText('LA PRAIRIE')).toHaveLength(2);
    expect(screen.getByTestId('stamp-streak-7').props.accessibilityLabel).toBe(
      'Série de 7 jours : tampon obtenu le 2025-03-16',
    );
    expect(screen.getByText('16.03.25')).toBeTruthy();

    expect(screen.getAllByText('3 étoiles à chaque niveau (0/50)')).toHaveLength(5);
    expect(screen.getByText('Joue 30 jours de suite (record : 7)')).toBeTruthy();
    expect(screen.getByTestId(`stamp-month-${today.slice(0, 7)}`).props.accessibilityLabel).toContain(
      'à obtenir',
    );
  });

  it('speaks English too', () => {
    mockProgress(travelledProgress('en'));
    const screen = renderBook();

    expect(screen.getByLabelText('Travel book, 2 / 14 stamps')).toBeTruthy();
    expect(screen.getByText('Play 100 days in a row (best: 7)')).toBeTruthy();
    expect(screen.getAllByText('MEADOW')).toHaveLength(2);
  });

  it('goes back to the previous screen', () => {
    mockProgress(travelledProgress());
    const screen = renderBook();

    fireEvent.press(screen.getByRole('button', { name: 'Retour au menu' }));

    expect(navigation.goBack).toHaveBeenCalled();
  });

  it('opens from the achievements header', () => {
    mockProgress(createEmptyProgress());
    const screen = render(
      <AchievementsScreen
        navigation={navigation as never}
        route={{ key: 'k', name: 'Achievements' } as never}
      />,
    );

    fireEvent.press(screen.getByRole('button', { name: 'Ouvrir le carnet de voyage' }));

    expect(navigation.navigate).toHaveBeenCalledWith('StampBook');
  });
});
