import {
  createEmptyProgress,
  parseProgress,
  serializeProgress,
} from '../../src/storage/progressStorage';

describe('progress storage format', () => {
  it('round-trips a versioned document', () => {
    const document = createEmptyProgress();
    document.completedCampaignIds.push('yard-01');
    document.campaignDrafts['yard-01'] = {
      puzzleId: 'yard-01',
      grid: [{ kind: 'placeholder', incoming: 'west' }],
    };
    document.completedDaily['2025-01-01'] = 'yard-01';
    document.dailyBestTimes['2025-01-01'] = 45200;
    document.dailyDraft = {
      date: '2025-01-01',
      puzzleId: 'yard-01',
      grid: [{ kind: 'unknown' }],
      startedAtMs: 1735689600000,
    };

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

  it('loads older progress documents with the default settings', () => {
    const parsed = parseProgress({
      version: 1,
      completedCampaignIds: [],
      campaignDrafts: {},
      dailyDraft: null,
      completedDaily: { '2025-01-01': 'yard-01' },
    });

    expect(parsed.document.version).toBe(2);
    expect(parsed.document.settings).toEqual({
      language: 'fr',
      vibrationEnabled: true,
    });
    expect(parsed.document.completedDaily).toEqual({ '2025-01-01': 'yard-01' });
    expect(parsed.document.dailyBestTimes).toEqual({});
    expect(parsed.recovered).toBe(false);
  });

  it('keeps only daily best times that match a completed date', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      completedDaily: { '2025-01-01': 'yard-01' },
      dailyBestTimes: {
        '2025-01-01': 45200,
        '2025-01-02': 50000,
        invalid: 10000,
      },
    });

    expect(parsed.document.dailyBestTimes).toEqual({ '2025-01-01': 45200 });
    expect(parsed.recovered).toBe(true);
  });

  it('preserves valid language and vibration preferences', () => {
    const document = createEmptyProgress();
    document.settings = { language: 'en', vibrationEnabled: false };

    const parsed = parseProgress(JSON.parse(serializeProgress(document)));

    expect(parsed.document.settings).toEqual({
      language: 'en',
      vibrationEnabled: false,
    });
    expect(parsed.recovered).toBe(false);
  });
});
