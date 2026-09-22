import {
  createEmptyProgress,
  parseProgress,
  serializeProgress,
} from '../../src/storage/progressStorage';

describe('progress storage format', () => {
  it('round-trips a versioned document', () => {
    const document = createEmptyProgress();
    document.completedCampaignIds.push('yard-01');

    const parsed = parseProgress(JSON.parse(serializeProgress(document)));

    expect(parsed.document).toEqual(document);
    expect(parsed.recovered).toBe(false);
  });

  it('keeps valid progression while dropping an invalid draft', () => {
    const parsed = parseProgress({
      version: 1,
      completedCampaignIds: ['yard-01'],
      campaignDrafts: {
        'switch-02': { puzzleId: 'switch-02', grid: 'broken' },
      },
      dailyDraft: null,
      completedDaily: {},
    });

    expect(parsed.document.completedCampaignIds).toEqual(['yard-01']);
    expect(parsed.document.campaignDrafts).toEqual({});
    expect(parsed.recovered).toBe(true);
  });
});
