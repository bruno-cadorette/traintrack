import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { navigationRef } from '../src/app/navigation';
import { AchievementToaster } from '../src/components/AchievementToaster';
import { CAMPAIGN_PUZZLE_IDS } from '../src/content/campaign';
import {
  ACHIEVEMENTS,
  getAchievementRewards,
  getAchievementStatuses,
  getUnlockedAchievementIds,
} from '../src/game/achievements';
import { AchievementsScreen } from '../src/screens/AchievementsScreen';
import { createEmptyProgress, ProgressDocument } from '../src/storage/progressStorage';
import { useProgress } from '../src/state/ProgressProvider';

jest.mock('../src/state/ProgressProvider', () => ({ useProgress: jest.fn() }));
jest.mock('../src/app/navigation', () => ({
  navigationRef: { isReady: jest.fn(() => true), navigate: jest.fn() },
}));

const mockedUseProgress = jest.mocked(useProgress);
const markAchievementsSeen = jest.fn(async () => true);

function mockProgress(progress: ProgressDocument) {
  mockedUseProgress.mockReturnValue({
    isLoading: false,
    markAchievementsSeen,
    progress,
  } as unknown as ReturnType<typeof useProgress>);
}

function progressWithLevels(count: number, stars: 1 | 2 | 3 = 1) {
  const progress = createEmptyProgress();
  progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, count);
  progress.completedCampaignIds.forEach((id) => {
    progress.campaignStars[id] = stars;
  });
  return progress;
}

beforeEach(() => {
  markAchievementsSeen.mockClear();
});

describe('achievement rules', () => {
  it('has unique ids and a reward for every badge', () => {
    expect(new Set(ACHIEVEMENTS.map(({ id }) => id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.every(({ reward, target }) => reward > 0 && target > 0)).toBe(true);
  });

  it('starts with nothing unlocked', () => {
    expect(getUnlockedAchievementIds(createEmptyProgress())).toEqual([]);
    expect(getAchievementRewards(createEmptyProgress())).toBe(0);
  });

  it('tracks campaign milestones and caps the progress at the target', () => {
    const statuses = getAchievementStatuses(progressWithLevels(12, 3));
    const byId = Object.fromEntries(statuses.map((status) => [status.achievement.id, status]));

    expect(byId['first-trip']).toMatchObject({ unlocked: true, current: 1 });
    expect(byId.traveller).toMatchObject({ unlocked: true, current: 10 });
    expect(byId.flawless).toMatchObject({ unlocked: true, current: 10 });
    expect(byId.globetrotter).toMatchObject({ unlocked: false, current: 12 });
    expect(byId['star-collector']).toMatchObject({ unlocked: false, current: 36 });
  });

  it('counts the best daily streak and fast solves', () => {
    const progress = createEmptyProgress();
    ['2026-09-01', '2026-09-02', '2026-09-03'].forEach((date, index) => {
      progress.completedDaily[date] = `daily-${date}`;
      progress.dailyBestTimes[date] = index === 0 ? 45000 : 90000;
    });

    expect(getUnlockedAchievementIds(progress)).toEqual(['on-time', 'regular', 'express']);
    expect(getAchievementRewards(progress)).toBe(20 + 40 + 60);
  });
});

describe('AchievementToaster', () => {
  function renderToaster() {
    return render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { height: 800, width: 400, x: 0, y: 0 },
          insets: { bottom: 0, left: 0, right: 0, top: 0 },
        }}
      >
        <AchievementToaster />
      </SafeAreaProvider>,
    );
  }

  it('records what an older save already earned without announcing it', () => {
    const progress = progressWithLevels(10);
    progress.seenAchievements = null;
    mockProgress(progress);

    const screen = renderToaster();

    expect(markAchievementsSeen).toHaveBeenCalledWith(['first-trip', 'traveller']);
    expect(screen.queryByText('SUCCÈS DÉBLOQUÉ')).toBeNull();
  });

  it('announces a new achievement once, then opens the list when tapped', () => {
    const progress = progressWithLevels(1);
    mockProgress(progress);

    const screen = renderToaster();

    expect(screen.getByText('SUCCÈS DÉBLOQUÉ')).toBeTruthy();
    expect(screen.getByText('Premier trajet')).toBeTruthy();
    expect(screen.getByText('+20')).toBeTruthy();
    expect(markAchievementsSeen).toHaveBeenCalledWith(['first-trip']);

    act(() => {
      fireEvent.press(screen.getByRole('button', { name: 'SUCCÈS DÉBLOQUÉ : Premier trajet' }));
    });
    expect(navigationRef.navigate).toHaveBeenCalledWith('Achievements');
    expect(screen.queryByText('SUCCÈS DÉBLOQUÉ')).toBeNull();
  });

  it('stays quiet for achievements already announced', () => {
    const progress = progressWithLevels(1);
    progress.seenAchievements = ['first-trip'];
    mockProgress(progress);

    const screen = renderToaster();

    expect(screen.queryByText('SUCCÈS DÉBLOQUÉ')).toBeNull();
    expect(markAchievementsSeen).not.toHaveBeenCalled();
  });
});

it('lists every achievement with its progress', () => {
  mockProgress(progressWithLevels(12, 3));
  const screen = render(
    <AchievementsScreen
      navigation={{ goBack: jest.fn() } as never}
      route={{ key: 'Achievements', name: 'Achievements' } as never}
    />,
  );

  expect(screen.getByText('3 / 16 débloqués')).toBeTruthy();
  expect(screen.getByText('+130 billets')).toBeTruthy();
  expect(
    screen.getByLabelText('Grand voyageur : à débloquer, 12 sur 50, récompense 100 billets'),
  ).toBeTruthy();
  expect(
    screen.getByLabelText('Premier trajet : Débloqué, 1 sur 1, récompense 20 billets'),
  ).toBeTruthy();
});
