import {
  createEmptyProgress,
  parseProgress,
  serializeProgress,
} from '../../src/storage/progressStorage';

describe('progress storage format', () => {
  it('round-trips a versioned document', () => {
    const document = createEmptyProgress();
    document.completedCampaignIds.push('campaign-01');
    document.campaignDrafts['campaign-01'] = {
      puzzleId: 'campaign-01',
      grid: [{ kind: 'placeholder', incoming: 'west' }],
    };
    document.completedDaily['2025-01-01'] = 'daily-2025-01-01';
    document.dailyBestTimes['2025-01-01'] = 45200;
    document.dailyDraft = {
      date: '2025-01-01',
      puzzleId: 'daily-2025-01-01',
      grid: [{ kind: 'unknown' }],
      startedAtMs: 1735689600000,
    };

    const parsed = parseProgress(JSON.parse(serializeProgress(document)));

    expect(parsed.document).toEqual(document);
    expect(parsed.recovered).toBe(false);
  });

  it('keeps valid progression while dropping an invalid draft', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      completedCampaignIds: ['campaign-01'],
      campaignDrafts: {
        'campaign-02': { puzzleId: 'campaign-02', grid: 'broken' },
      },
    });

    expect(parsed.document.completedCampaignIds).toEqual(['campaign-01']);
    expect(parsed.document.campaignDrafts).toEqual({});
    expect(parsed.recovered).toBe(true);
  });

  it('rejects progress documents from unsupported versions', () => {
    const parsed = parseProgress({ ...createEmptyProgress(), version: 1 });

    expect(parsed.document).toEqual(createEmptyProgress());
    expect(parsed.recovered).toBe(false);
    expect(parsed.warning).toBe(
      'Les données locales ne sont pas compatibles avec cette version.',
    );
  });

  it('drops daily drafts without a start timestamp', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      dailyDraft: {
        date: '2025-01-01',
        puzzleId: 'daily-2025-01-01',
        grid: [{ kind: 'unknown' }],
      },
    });

    expect(parsed.document.dailyDraft).toBeNull();
    expect(parsed.recovered).toBe(true);
  });

  it('drops completed daily entries without a saved time', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      completedDaily: { '2025-01-01': 'daily-2025-01-01' },
    });

    expect(parsed.document.completedDaily).toEqual({});
    expect(parsed.recovered).toBe(true);
  });

  it('keeps only daily best times that match a completed date', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      completedDaily: { '2025-01-01': 'daily-2025-01-01' },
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
