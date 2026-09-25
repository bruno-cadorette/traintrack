import { ZONE_THEMES } from '../src/components/CampaignMap';
import { dailySceneryIndex } from '../src/components/GameBackdrop';
import { shiftDateKey } from '../src/game/dailyProgress';

describe('daily scenery', () => {
  it('rotates through every zone, one per calendar day', () => {
    const start = '2026-02-26';
    const indices = Array.from({ length: ZONE_THEMES.length * 2 }, (_, offset) =>
      dailySceneryIndex(shiftDateKey(start, offset)),
    );

    // Consecutive days step to the next zone, across month ends too.
    indices.slice(1).forEach((index, offset) => {
      expect(index).toBe((indices[offset]! + 1) % ZONE_THEMES.length);
    });
    expect(new Set(indices).size).toBe(ZONE_THEMES.length);
  });

  it('gives the same scenery for the same date and falls back for bad input', () => {
    expect(dailySceneryIndex('2026-09-25')).toBe(dailySceneryIndex('2026-09-25'));
    expect(dailySceneryIndex('not-a-date')).toBe(0);
  });
});
