import { ZONE_NAME_KEYS } from '../../src/components/CampaignMap';
import { CAMPAIGN_PUZZLE_IDS } from '../../src/content/campaign';
import { CAMPAIGN_LEVELS_PER_ZONE, CAMPAIGN_ZONE_COUNT } from '../../src/content/campaignLevels';
import { shiftDateKey } from '../../src/game/dailyProgress';
import {
  getStampTilt,
  getStamps,
  getStreakMilestoneDates,
  MONTH_STAMP_TARGET,
  Stamp,
  STAMP_ZONE_NAME_KEYS,
} from '../../src/game/stampBook';
import { createEmptyProgress, ProgressDocument, StarCount } from '../../src/storage/progressStorage';

const TODAY = '2026-09-27';

function byId(stamps: Stamp[]): Record<string, Stamp> {
  return Object.fromEntries(stamps.map((stamp) => [stamp.id, stamp]));
}

function zoneIds(zoneIndex: number): string[] {
  return CAMPAIGN_PUZZLE_IDS.slice(
    zoneIndex * CAMPAIGN_LEVELS_PER_ZONE,
    (zoneIndex + 1) * CAMPAIGN_LEVELS_PER_ZONE,
  );
}

function finishZone(progress: ProgressDocument, zoneIndex: number, stars: StarCount) {
  zoneIds(zoneIndex).forEach((id) => {
    progress.completedCampaignIds.push(id);
    progress.campaignStars[id] = stars;
  });
}

/** Solves `count` consecutive days starting at `first`. */
function solveDays(progress: ProgressDocument, first: string, count: number) {
  for (let offset = 0; offset < count; offset += 1) {
    const date = shiftDateKey(first, offset);
    progress.completedDaily[date] = `daily-${date}`;
    progress.dailyBestTimes[date] = 60000;
  }
}

describe('stamp book', () => {
  it('lists every stamp locked on a new save, with unique ids and hints', () => {
    const stamps = getStamps(createEmptyProgress(), TODAY);

    // Two per zone, three streaks, and the current month still to earn.
    expect(stamps).toHaveLength(CAMPAIGN_ZONE_COUNT * 2 + 3 + 1);
    expect(new Set(stamps.map(({ id }) => id)).size).toBe(stamps.length);
    expect(stamps.every(({ earned }) => !earned)).toBe(true);
    expect(byId(stamps)['zone-1']).toMatchObject({
      hintKey: 'stampZoneHint',
      hintValues: { count: 0, total: CAMPAIGN_LEVELS_PER_ZONE },
      labelKey: 'campaignZoneMeadow',
      date: null,
    });
    expect(byId(stamps)['month-2026-09']).toMatchObject({
      kind: 'month',
      earned: false,
      hintValues: { count: 0, total: MONTH_STAMP_TARGET },
    });
  });

  it('names zones in the same order as the campaign map', () => {
    expect(STAMP_ZONE_NAME_KEYS).toEqual(ZONE_NAME_KEYS);
  });

  it('stamps a finished zone, and gilds it only when every level has 3 stars', () => {
    const progress = createEmptyProgress();
    finishZone(progress, 0, 3);
    finishZone(progress, 1, 2);
    // One level of the forest brought up to 3 stars is not enough for gold.
    progress.campaignStars[zoneIds(1)[0]!] = 3;
    progress.completedCampaignIds.push(...zoneIds(2).slice(0, 10));

    const stamps = byId(getStamps(progress, TODAY));

    expect(stamps['zone-1']).toMatchObject({ earned: true, zoneIndex: 0 });
    expect(stamps['zone-1-gold']).toMatchObject({ earned: true, kind: 'zoneGold' });
    expect(stamps['zone-2']).toMatchObject({ earned: true, labelKey: 'campaignZoneForest' });
    expect(stamps['zone-2-gold']).toMatchObject({
      earned: false,
      current: 1,
      hintValues: { count: 1, total: CAMPAIGN_LEVELS_PER_ZONE },
    });
    expect(stamps['zone-3']).toMatchObject({ earned: false, current: 10 });
  });

  it('dates a month stamp on the day its tenth puzzle was solved', () => {
    const progress = createEmptyProgress();
    // Ten scattered days in March, nine in April, three this month.
    ['01', '03', '05', '07', '09', '11', '13', '15', '17', '28'].forEach((day) => {
      progress.completedDaily[`2026-03-${day}`] = 'x';
    });
    solveDays(progress, '2026-04-01', 9);
    solveDays(progress, '2026-09-20', 3);

    const months = getStamps(progress, TODAY).filter(({ kind }) => kind === 'month');

    expect(months.map(({ id }) => id)).toEqual(['month-2026-03', 'month-2026-09']);
    expect(months[0]).toMatchObject({
      earned: true,
      date: '2026-03-28',
      labelKey: 'stampMonthLabel',
      labelValues: { count: 10 },
    });
    expect(months[1]).toMatchObject({ earned: false, date: null, current: 3 });
  });

  it('shows the current month earned once it reaches the target', () => {
    const progress = createEmptyProgress();
    solveDays(progress, '2026-09-01', 12);

    const months = getStamps(progress, TODAY).filter(({ kind }) => kind === 'month');

    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ earned: true, date: '2026-09-10', current: MONTH_STAMP_TARGET });
  });

  it('keeps streak stamps for the best streak ever, even after it broke', () => {
    const progress = createEmptyProgress();
    solveDays(progress, '2026-01-28', 8);
    solveDays(progress, '2026-09-25', 3);

    const stamps = byId(getStamps(progress, TODAY));

    expect(stamps['streak-7']).toMatchObject({ earned: true, days: 7, date: '2026-02-03' });
    expect(stamps['streak-30']).toMatchObject({
      earned: false,
      date: null,
      current: 8,
      hintKey: 'stampStreakHint',
      hintValues: { days: 30, best: 8 },
    });
    expect(stamps['streak-100']).toMatchObject({ earned: false, current: 8 });
  });

  it('finds the first day each streak length was reached', () => {
    const completed: Record<string, string> = {};
    ['2026-05-01', '2026-05-02', '2026-05-04', '2026-05-05', '2026-05-06'].forEach((date) => {
      completed[date] = 'x';
    });

    expect(getStreakMilestoneDates(completed, [2, 3, 4])).toEqual({
      2: '2026-05-02',
      3: '2026-05-06',
      4: null,
    });
  });

  it('tilts each stamp the same way every time, never quite straight', () => {
    const stamps = getStamps(createEmptyProgress(), TODAY);
    stamps.forEach(({ id }) => {
      const tilt = getStampTilt(id);
      expect(getStampTilt(id)).toEqual(tilt);
      expect(Math.abs(tilt.angle)).toBeGreaterThanOrEqual(4);
      expect(Math.abs(tilt.angle)).toBeLessThanOrEqual(12);
      expect(Math.abs(tilt.dx)).toBeLessThanOrEqual(4);
      expect(Math.abs(tilt.dy)).toBeLessThanOrEqual(3);
    });
    expect(new Set(stamps.map(({ id }) => getStampTilt(id).angle)).size).toBeGreaterThan(3);
  });
});
