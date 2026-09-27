import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  currentPeriod,
  parseRewardTiers,
  periodKeyAt,
  previousPeriod,
  ticketsForRank,
} from '../src/periods';

describe('periods', () => {
  it('names a period after the UTC day it covers by default', () => {
    const noon = Date.parse('2026-09-27T12:00:00.000Z');
    assert.equal(periodKeyAt(noon, 0), '2026-09-27');
    assert.deepEqual(currentPeriod(noon, 0), {
      key: '2026-09-27',
      startsAt: Date.parse('2026-09-27T00:00:00.000Z'),
      endsAt: Date.parse('2026-09-28T00:00:00.000Z'),
    });
    assert.equal(previousPeriod(noon, 0).key, '2026-09-26');
  });

  it('shifts the 24 hours to close at local midnight', () => {
    // 03:00 UTC is still the evening of the 26th five hours behind UTC.
    const early = Date.parse('2026-09-27T03:00:00.000Z');
    assert.equal(periodKeyAt(early, -300), '2026-09-26');
    const period = currentPeriod(early, -300);
    assert.equal(period.startsAt, Date.parse('2026-09-26T05:00:00.000Z'));
    assert.equal(period.endsAt - period.startsAt, 24 * 60 * 60 * 1000);
  });

  it('pays ranks by tier and nothing below the last one', () => {
    const tiers = parseRewardTiers('10:80, 1:300,3:150');
    assert.deepEqual(tiers, [
      { maxRank: 1, tickets: 300 },
      { maxRank: 3, tickets: 150 },
      { maxRank: 10, tickets: 80 },
    ]);
    assert.equal(ticketsForRank(1, tiers), 300);
    assert.equal(ticketsForRank(2, tiers), 150);
    assert.equal(ticketsForRank(10, tiers), 80);
    assert.equal(ticketsForRank(11, tiers), 0);
  });

  it('refuses malformed tiers', () => {
    assert.throws(() => parseRewardTiers('1:abc'));
    assert.throws(() => parseRewardTiers('0:100'));
    assert.throws(() => parseRewardTiers('1:100,1:50'));
  });
});
