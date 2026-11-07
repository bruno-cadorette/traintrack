import { CAMPAIGN_PUZZLE_IDS } from '../../src/content/campaign';
import {
  DAILY_ARCHIVE_START,
  getArchiveDayStatus,
  getArchiveMonth,
  shiftMonth,
} from '../../src/game/archive';
import {
  getUnlockedZones,
  isCampaignPuzzleUnlocked,
  ZONE_UNLOCK_THRESHOLD,
} from '../../src/game/campaignProgress';
import { bestStars, computeCampaignStars, getCampaignTargetMs } from '../../src/game/stars';
import { getBestStreak, getPlayerStats } from '../../src/game/stats';
import { createEmptyProgress } from '../../src/storage/progressStorage';

describe('campaign stars', () => {
  const grid5 = { rows: 5, columns: 5 };

  it('scales the target time with the board size', () => {
    expect(getCampaignTargetMs({ rows: 3, columns: 3 })).toBe(47000);
    expect(getCampaignTargetMs(grid5)).toBe(95000);
    expect(getCampaignTargetMs({ rows: 9, columns: 9 })).toBe(263000);
  });

  it('gives boards that need harder reasoning more time', () => {
    expect(getCampaignTargetMs({ ...grid5, level: 1 })).toBe(70000);
    expect(getCampaignTargetMs({ ...grid5, level: 2 })).toBe(95000);
    expect(getCampaignTargetMs({ ...grid5, level: 3 })).toBe(120000);
  });

  it('gives one star for finishing, one without hint and one under the target', () => {
    expect(computeCampaignStars(grid5, 60000, false).stars).toBe(3);
    expect(computeCampaignStars(grid5, 60000, true).stars).toBe(2);
    expect(computeCampaignStars(grid5, 95001, false)).toMatchObject({
      stars: 2,
      noHint: true,
      underTarget: false,
    });
    expect(computeCampaignStars(grid5, 200000, true).stars).toBe(1);
  });

  it('keeps the best result when a level is replayed', () => {
    expect(bestStars(undefined, 1)).toBe(1);
    expect(bestStars(3, 1)).toBe(3);
    expect(bestStars(2, 3)).toBe(3);
  });
});

describe('zone unlocking', () => {
  it('opens only the first zone for a new player', () => {
    expect(getUnlockedZones(createEmptyProgress())).toEqual([true, false, false, false, false]);
  });

  it(`opens the next zone at ${ZONE_UNLOCK_THRESHOLD} finished levels`, () => {
    const progress = createEmptyProgress();
    progress.completedCampaignIds = CAMPAIGN_PUZZLE_IDS.slice(0, ZONE_UNLOCK_THRESHOLD - 1);
    expect(isCampaignPuzzleUnlocked(progress, CAMPAIGN_PUZZLE_IDS[50]!)).toBe(false);

    progress.completedCampaignIds.push(CAMPAIGN_PUZZLE_IDS[ZONE_UNLOCK_THRESHOLD - 1]!);
    expect(isCampaignPuzzleUnlocked(progress, CAMPAIGN_PUZZLE_IDS[50]!)).toBe(true);
    expect(isCampaignPuzzleUnlocked(progress, CAMPAIGN_PUZZLE_IDS[100]!)).toBe(false);
  });

  it('keeps zones open where an older save already made progress', () => {
    const progress = createEmptyProgress();
    const id = CAMPAIGN_PUZZLE_IDS[160]!;
    progress.campaignDrafts[id] = { puzzleId: id, grid: [{ kind: 'unknown' }] };

    expect(getUnlockedZones(progress)).toEqual([true, false, false, true, false]);
  });
});

describe('player statistics', () => {
  it('finds the longest run of consecutive solved days', () => {
    expect(getBestStreak({})).toBe(0);
    expect(
      getBestStreak({
        '2025-12-30': 'a',
        '2025-12-31': 'b',
        '2026-01-01': 'c',
        '2026-01-05': 'd',
        '2026-01-06': 'e',
      }),
    ).toBe(3);
  });

  it('sums campaign, daily and archive progress', () => {
    const progress = createEmptyProgress();
    progress.completedCampaignIds = [CAMPAIGN_PUZZLE_IDS[0]!, CAMPAIGN_PUZZLE_IDS[1]!];
    // A level finished before stars existed counts as one star.
    progress.campaignStars = { [CAMPAIGN_PUZZLE_IDS[0]!]: 3 };
    progress.completedDaily = { '2026-09-24': 'x', '2026-09-25': 'y' };
    progress.dailyBestTimes = { '2026-09-24': 60000, '2026-09-25': 30000 };
    progress.archiveBestTimes = { '2026-01-01': 90000 };

    const stats = getPlayerStats(progress, '2026-09-25');

    expect(stats).toMatchObject({
      campaignCompleted: 2,
      campaignTotal: 250,
      stars: 4,
      maxStars: 750,
      dailySolved: 2,
      currentStreak: 2,
      bestStreak: 2,
      bestDailyTimeMs: 30000,
      averageDailyTimeMs: 45000,
      archiveSolved: 1,
    });
    expect(stats.zones[0]).toEqual({ completed: 2, stars: 4, unlocked: true });
    expect(stats.zones[1]?.unlocked).toBe(false);
  });
});

describe('daily archive', () => {
  const progress = {
    ...createEmptyProgress(),
    completedDaily: { '2026-09-10': 'daily-2026-09-10' },
    archiveBestTimes: { '2026-09-11': 50000 },
  };
  progress.archiveDraft = {
    date: '2026-09-12',
    puzzleId: 'daily-2026-09-12',
    grid: [{ kind: 'unknown' }],
    startedAtMs: 0,
  };

  it('tells solved, replayed, started and future days apart', () => {
    const today = '2026-09-26';
    expect(getArchiveDayStatus('2026-09-10', today, progress)).toBe('solved');
    expect(getArchiveDayStatus('2026-09-11', today, progress)).toBe('solvedLater');
    expect(getArchiveDayStatus('2026-09-12', today, progress)).toBe('inProgress');
    expect(getArchiveDayStatus('2026-09-13', today, progress)).toBe('open');
    expect(getArchiveDayStatus(today, today, progress)).toBe('today');
    expect(getArchiveDayStatus('2026-09-27', today, progress)).toBe('unavailable');
    expect(getArchiveDayStatus('2024-12-31', today, progress)).toBe('unavailable');
    expect(DAILY_ARCHIVE_START).toBe('2025-01-01');
  });

  it('lays a month out in Sunday-first weeks', () => {
    // September 1st, 2026 is a Tuesday.
    const month = getArchiveMonth(2026, 9, '2026-09-26', progress);

    expect(month.weeks[0]!.slice(0, 2)).toEqual([null, null]);
    expect(month.weeks[0]![2]).toMatchObject({ date: '2026-09-01', day: 1 });
    expect(month.weeks.every((week) => week.length === 7)).toBe(true);
    expect(month.playableCount).toBe(26);
    expect(month.solvedCount).toBe(2);
  });

  it('steps across years', () => {
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
    expect(shiftMonth(2025, 12, 1)).toEqual({ year: 2026, month: 1 });
  });
});
