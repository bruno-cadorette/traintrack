import {
  createEmptyProgress,
  parseProgress,
  saveProgress,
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

  it('shows the tutorial to new players only', () => {
    expect(createEmptyProgress().tutorialSeen).toBe(false);

    const { tutorialSeen: _omitted, ...savedBeforeTutorial } = createEmptyProgress();
    const parsed = parseProgress(savedBeforeTutorial);

    expect(parsed.document.tutorialSeen).toBe(true);
    expect(parsed.recovered).toBe(false);
  });

  it('starts stars, archive and reminders empty for older saves', () => {
    const {
      campaignStars: _stars,
      archiveDraft: _draft,
      archiveBestTimes: _times,
      ...olderSave
    } = createEmptyProgress();
    const { reminderEnabled: _enabled, reminderHour: _hour, ...olderSettings } =
      olderSave.settings;

    const parsed = parseProgress({ ...olderSave, settings: olderSettings });

    expect(parsed.document.campaignStars).toEqual({});
    expect(parsed.document.archiveDraft).toBeNull();
    expect(parsed.document.archiveBestTimes).toEqual({});
    expect(parsed.document.settings.reminderEnabled).toBe(false);
    expect(parsed.document.settings.reminderHour).toBe(18);
    expect(parsed.recovered).toBe(false);
  });

  it('keeps campaign stars, draft timers and archive results', () => {
    const document = createEmptyProgress();
    document.campaignStars = { 'campaign-001': 3, 'campaign-002': 1 };
    document.campaignDrafts['campaign-003'] = {
      puzzleId: 'campaign-003',
      grid: [{ kind: 'unknown' }],
      elapsedMs: 12000,
      hintUsed: true,
    };
    document.archiveBestTimes = { '2025-02-02': 64000 };

    const parsed = parseProgress(
      JSON.parse(serializeProgress(document).replace('"campaign-002":1', '"campaign-002":7')),
    );

    expect(parsed.document.campaignStars).toEqual({ 'campaign-001': 3 });
    expect(parsed.document.campaignDrafts['campaign-003']).toEqual(
      document.campaignDrafts['campaign-003'],
    );
    expect(parsed.document.archiveBestTimes).toEqual({ '2025-02-02': 64000 });
  });

  it('marks older saves so their earned achievements are not announced again', () => {
    expect(createEmptyProgress().seenAchievements).toEqual([]);
    const { seenAchievements: _seen, ...olderSave } = createEmptyProgress();

    expect(parseProgress(olderSave).document.seenAchievements).toBeNull();
    expect(
      parseProgress({ ...olderSave, seenAchievements: ['first-trip', 4] }).document
        .seenAchievements,
    ).toEqual(['first-trip']);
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

  it('preserves valid language, vibration, sound and reminder preferences', () => {
    const document = createEmptyProgress();
    document.settings = {
      language: 'en',
      vibrationEnabled: false,
      soundEnabled: false,
      reminderEnabled: true,
      reminderHour: 9,
      themeMode: 'dark',
      board3d: true,
      reverseDragErases: true,
      playerName: 'Bruno',
    };

    const parsed = parseProgress(JSON.parse(serializeProgress(document)));

    expect(parsed.document.settings).toEqual({
      language: 'en',
      vibrationEnabled: false,
      soundEnabled: false,
      reminderEnabled: true,
      reminderHour: 9,
      themeMode: 'dark',
      board3d: true,
      reverseDragErases: true,
      playerName: 'Bruno',
    });
    expect(parsed.recovered).toBe(false);
  });

  it('keeps leaderboard names to one short trimmed line', () => {
    const document = createEmptyProgress();
    const raw = JSON.parse(serializeProgress(document));
    raw.settings.playerName = '  Le   grand\nchef des trains du nord  ';
    raw.ticketDay = { date: '2026-11-06', startTickets: 120 };
    const parsed = parseProgress(raw);
    expect(parsed.document.settings.playerName).toBe('Le grand chef de');
    expect(parsed.document.ticketDay).toEqual({ date: '2026-11-06', startTickets: 120 });
    raw.ticketDay = { date: 'hier', startTickets: -1 };
    expect(parseProgress(raw).document.ticketDay).toBeNull();
  });

  it('turns sound on for saves made before the sound setting existed', () => {
    const document = createEmptyProgress();
    const legacy = JSON.parse(serializeProgress(document));
    delete legacy.settings.soundEnabled;

    const parsed = parseProgress(legacy);

    expect(parsed.document.settings.soundEnabled).toBe(true);
    expect(parsed.recovered).toBe(false);
  });

  it('keeps the weekly challenge draft and times, and starts older saves without them', () => {
    const document = createEmptyProgress();
    document.weeklyDraft = {
      week: '2026-W39',
      puzzleId: 'weekly-2026-W39',
      grid: [{ kind: 'unknown' }],
      elapsedMs: 42000,
    };
    document.weeklyBestTimes = { '2026-W38': 300000 };
    expect(parseProgress(JSON.parse(serializeProgress(document))).document).toMatchObject({
      weeklyDraft: document.weeklyDraft,
      weeklyBestTimes: document.weeklyBestTimes,
    });

    const { weeklyDraft: _draft, weeklyBestTimes: _times, ...olderSave } = createEmptyProgress();
    const parsed = parseProgress(olderSave);
    expect(parsed.document.weeklyDraft).toBeNull();
    expect(parsed.document.weeklyBestTimes).toEqual({});
    expect(parsed.recovered).toBe(false);
  });

  it('drops weekly entries that do not name a real week', () => {
    const parsed = parseProgress({
      ...createEmptyProgress(),
      weeklyDraft: { week: '2025-W53', puzzleId: 'weekly-2025-W53', grid: [{ kind: 'unknown' }] },
      weeklyBestTimes: { '2026-W39': 1000, '2026-09-21': 2000, '2026-W40': -5 },
    });

    expect(parsed.document.weeklyDraft).toBeNull();
    expect(parsed.document.weeklyBestTimes).toEqual({ '2026-W39': 1000 });
  });

  it('keeps the free play draft and counts, and starts older saves without them', () => {
    const document = createEmptyProgress();
    document.freeDraft = {
      puzzleId: 'free-6x6-ts-abc123',
      grid: [{ kind: 'unknown' }],
      elapsedMs: 9000,
    };
    document.freeSolves = { '6x6': 3, '4x4': 1 };
    document.freeLastSolvedId = 'free-4x4-n-zzz';
    expect(parseProgress(JSON.parse(serializeProgress(document))).document).toMatchObject({
      freeDraft: document.freeDraft,
      freeSolves: document.freeSolves,
      freeLastSolvedId: 'free-4x4-n-zzz',
    });

    const {
      freeDraft: _draft,
      freeSolves: _solves,
      freeLastSolvedId: _last,
      ...olderSave
    } = createEmptyProgress();
    const parsed = parseProgress(olderSave);
    expect(parsed.document.freeDraft).toBeNull();
    expect(parsed.document.freeSolves).toEqual({});
    expect(parsed.document.freeLastSolvedId).toBeNull();
    expect(parsed.recovered).toBe(false);

    const broken = parseProgress({
      ...createEmptyProgress(),
      freeDraft: { puzzleId: 'free-6x6-t-abc', grid: 'broken' },
      freeSolves: { '6x6': 2, big: 4, '7x7': -1, '8x8': 1.5 },
      freeLastSolvedId: 12,
    });
    expect(broken.document.freeDraft).toBeNull();
    expect(broken.document.freeSolves).toEqual({ '6x6': 2 });
    expect(broken.document.freeLastSolvedId).toBeNull();
  });
});

describe('saveProgress', () => {
  it('collapses snapshots queued behind a write in flight into the newest one', async () => {
    let finishFirstWrite = () => {};
    const writes: string[] = [];
    const storage = {
      getItem: jest.fn(async () => null),
      setItem: jest.fn((_key: string, value: string) => {
        writes.push(value);
        return writes.length === 1
          ? new Promise<void>((resolve) => {
              finishFirstWrite = resolve;
            })
          : Promise.resolve();
      }),
    };
    const snapshot = (id: string) => ({
      ...createEmptyProgress(),
      completedCampaignIds: [id],
    });

    const first = saveProgress(snapshot('a'), storage);
    for (let tick = 0; tick < 10 && writes.length === 0; tick += 1) {
      await Promise.resolve();
    }
    expect(writes).toHaveLength(1);
    const second = saveProgress(snapshot('b'), storage);
    const third = saveProgress(snapshot('c'), storage);
    finishFirstWrite();
    await Promise.all([first, second, third]);

    expect(writes.map((value) => JSON.parse(value).completedCampaignIds)).toEqual([
      ['a'],
      ['c'],
    ]);
  });
});
