import {
  fetchLeaderboard,
  fetchRank,
  isLeaderboardConfigured,
  isTemporaryError,
  LeaderboardError,
  removeScore,
  submitScore,
} from '../src/leaderboard/api';
import { getLeaderboardStats, newPlayerId } from '../src/leaderboard/stats';
import { getEarnedTickets } from '../src/game/wallet';
import { createEmptyProgress } from '../src/storage/progressStorage';

const BASE = 'https://scores.example.test/';

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

describe('leaderboard stats', () => {
  it('counts stars, levels from both modes and tickets earned since the day began', () => {
    const progress = {
      ...createEmptyProgress(),
      completedCampaignIds: ['a', 'b', 'c'],
      campaignStars: { a: 3 as const, b: 2 as const },
      hellCleared: 4,
    };
    const tickets = getEarnedTickets(progress);
    const stats = getLeaderboardStats(
      { ...progress, ticketDay: { date: '2026-11-06', startTickets: tickets - 30 } },
      '2026-11-06',
    );
    expect(stats).toEqual({ stars: 6, levels: 7, tickets, dayTickets: 30 });
  });

  it('counts nothing for today until the day has a starting count', () => {
    const progress = {
      ...createEmptyProgress(),
      completedCampaignIds: ['a'],
      ticketDay: { date: '2026-11-05', startTickets: 0 },
    };
    expect(getLeaderboardStats(progress, '2026-11-06').dayTickets).toBe(0);
  });

  it('makes valid player ids', () => {
    expect(newPlayerId()).toMatch(/^[a-z0-9]{24}$/);
  });
});

describe('leaderboard api (PocketBase records)', () => {
  const submission = {
    playerId: 'abc123abc123abc123abc123',
    name: 'Bruno',
    day: '2026-11-06',
    stars: 12,
    levels: 5,
    tickets: 300,
    dayTickets: 40,
  };
  const { playerId: _playerId, ...withoutPlayerId } = submission;

  it('stays off until a server URL is set', async () => {
    expect(isLeaderboardConfigured('')).toBe(false);
    expect(isLeaderboardConfigured(BASE)).toBe(true);
    await expect(fetchLeaderboard('stars', '2026-11-06', { baseUrl: '' })).rejects.toMatchObject({
      code: 'not_configured',
    });
  });

  it('updates the player record under its fixed id', async () => {
    const fetchImpl = jest.fn(async (..._args: unknown[]) => jsonResponse({}));
    await submitScore(submission, { baseUrl: BASE, fetchImpl: fetchImpl as unknown as typeof fetch });
    const recordUrl = 'https://scores.example.test/api/collections/scores/records/abc123abc123abc';
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl).toHaveBeenNthCalledWith(
      1,
      recordUrl,
      expect.objectContaining({ method: 'GET' }),
    );
    expect(fetchImpl).toHaveBeenNthCalledWith(
      2,
      recordUrl,
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify(withoutPlayerId) }),
    );
  });

  it('creates the record with that id the first time', async () => {
    const fetchImpl = jest
      .fn(async (..._args: unknown[]) => jsonResponse({}))
      .mockResolvedValueOnce(jsonResponse({}, 404));
    await submitScore(submission, { baseUrl: BASE, fetchImpl: fetchImpl as unknown as typeof fetch });
    expect(fetchImpl).toHaveBeenLastCalledWith(
      'https://scores.example.test/api/collections/scores/records',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ id: 'abc123abc123abc', ...withoutPlayerId }),
      }),
    );
  });

  it('does not create a record when the update fails for another reason', async () => {
    const fetchImpl = jest.fn(async (..._args: unknown[]) => jsonResponse({}, 403));
    await expect(
      submitScore(submission, { baseUrl: BASE, fetchImpl: fetchImpl as unknown as typeof fetch }),
    ).rejects.toMatchObject({ code: 'server', status: 403 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  /** A server holding `stored`; what it was asked to write goes into `writes`. */
  function server(stored: Record<string, unknown> | null, writeStatus: number[] = []) {
    const writes: { method: string; body: Record<string, unknown> }[] = [];
    const fetchImpl = jest.fn(async (_url: unknown, init: RequestInit) => {
      if (init.method === 'GET') {
        return stored ? jsonResponse(stored) : jsonResponse({}, 404);
      }
      writes.push({ method: init.method!, body: JSON.parse(init.body as string) });
      return jsonResponse({}, writeStatus.shift() ?? 200);
    }) as unknown as typeof fetch;
    return { writes, options: { baseUrl: BASE, fetchImpl } };
  }

  it('never lowers the totals sent by a newer copy of the save', async () => {
    const newer = { stars: 30, levels: 4, tickets: 900, dayTickets: 90 };
    const sameDay = server({ ...newer, day: submission.day });
    await submitScore(submission, sameDay.options);
    expect(sameDay.writes[0]!.body).toEqual({ ...withoutPlayerId, ...newer, levels: 5 });

    // Yesterday's tickets do not count for today.
    const dayBefore = server({ ...newer, day: '2026-11-05' });
    await submitScore(submission, dayBefore.options);
    expect(dayBefore.writes[0]!.body).toMatchObject({ day: submission.day, dayTickets: 40 });
  });

  it('numbers its updates only on a server that keeps count of them', async () => {
    const counting = server({ rev: 6 });
    await submitScore(submission, counting.options);
    expect(counting.writes[0]!.body.rev).toBe(7);

    const plain = server({});
    await submitScore(submission, plain.options);
    expect(plain.writes[0]!.body).not.toHaveProperty('rev');
  });

  it('empties the record of a player who gave up their name', async () => {
    const zeros = { stars: 0, levels: 0, tickets: 0, dayTickets: 0 };
    const accepting = server({ name: 'Bruno' });
    await removeScore(submission.playerId, accepting.options);
    expect(accepting.writes).toEqual([{ method: 'PATCH', body: { name: '', ...zeros } }]);

    // A server that insists on a name gets a placeholder, which the boards hide.
    const strict = server({ name: 'Bruno' }, [400]);
    await removeScore(submission.playerId, strict.options);
    expect(strict.writes[1]!.body).toEqual({ name: '-', ...zeros });
    const boards = jest.fn(async () =>
      jsonResponse({ items: [{ id: 'x1', name: '-', stars: 0 }, { id: 'x2', name: '', stars: 0 }] }),
    );
    expect(
      await fetchLeaderboard('stars', '2026-11-06', { baseUrl: BASE, fetchImpl: boards }),
    ).toEqual([]);

    // Nothing to empty: no record is created.
    const unknown = server(null);
    await removeScore(submission.playerId, unknown.options);
    expect(unknown.writes).toEqual([]);
  });

  it('ranks a player by counting those ahead', async () => {
    const fetchImpl = jest.fn(async (..._args: unknown[]) =>
      jsonResponse({ items: [{ id: 'x' }], totalItems: 83 }),
    );
    const own = { recordId: 'abc123abc123abc', value: 40 };
    const options = { baseUrl: BASE, fetchImpl: fetchImpl as unknown as typeof fetch };
    expect(await fetchRank('day', '2026-11-06', own, options)).toBe(84);
    const url = new URL(fetchImpl.mock.calls[0]![0] as string);
    expect(url.searchParams.get('filter')).toBe(
      "(dayTickets>40 && id!='abc123abc123abc' && day='2026-11-06')",
    );
    expect(url.searchParams.has('skipTotal')).toBe(false);
  });

  it('gives up on an answer whose body never ends', async () => {
    jest.useFakeTimers();
    try {
      const stalled = {
        ok: true,
        status: 200,
        json: () => new Promise(() => undefined),
      } as unknown as Response;
      const board = fetchLeaderboard('stars', '2026-11-06', {
        baseUrl: BASE,
        fetchImpl: jest.fn(async () => stalled),
      });
      const failure = expect(board).rejects.toMatchObject({ code: 'network' });
      await jest.advanceTimersByTimeAsync(60_000);
      await failure;
    } finally {
      jest.useRealTimers();
    }
  });

  it('gives up when the board is closed', async () => {
    const controller = new AbortController();
    const board = fetchLeaderboard('stars', '2026-11-06', {
      baseUrl: BASE,
      fetchImpl: jest.fn(() => new Promise<Response>(() => undefined)),
      signal: controller.signal,
    });
    controller.abort();
    await expect(board).rejects.toMatchObject({ code: 'network' });
  });

  it('knows which failures are worth another try', () => {
    const status = (code: number) => new LeaderboardError('server', '', code);
    expect([408, 429, 500, 503].map((code) => isTemporaryError(status(code)))).toEqual(
      Array(4).fill(true),
    );
    expect([400, 403, 404].map((code) => isTemporaryError(status(code)))).toEqual(
      Array(3).fill(false),
    );
    expect(isTemporaryError(new LeaderboardError('network', ''))).toBe(true);
    expect(isTemporaryError(new LeaderboardError('not_configured', ''))).toBe(false);
  });

  it('sorts on the board field, filters the daily board and keeps well-formed rows', async () => {
    const fetchImpl = jest.fn(async (..._args: unknown[]) =>
      jsonResponse({
        page: 1,
        perPage: 50,
        items: [
          { id: 'x2', name: 'Lou', dayTickets: 10 },
          { id: 'x1', name: 'Ana', dayTickets: 25 },
          { id: 'x3', name: 4, dayTickets: 'x' },
        ],
      }),
    );
    const entries = await fetchLeaderboard('day', '2026-11-06', {
      baseUrl: BASE,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    const url = new URL(fetchImpl.mock.calls[0]![0] as string);
    expect(url.pathname).toBe('/api/collections/scores/records');
    expect(url.searchParams.get('sort')).toBe('-dayTickets');
    expect(url.searchParams.get('filter')).toBe("(day='2026-11-06')");
    expect(url.searchParams.get('perPage')).toBe('50');
    expect(entries).toEqual([
      { recordId: 'x1', name: 'Ana', value: 25 },
      { recordId: 'x2', name: 'Lou', value: 10 },
    ]);
  });

  it('reports server and network failures with a code', async () => {
    await expect(
      fetchLeaderboard('stars', '2026-11-06', {
        baseUrl: BASE,
        fetchImpl: jest.fn(async () => jsonResponse({}, 500)),
      }),
    ).rejects.toMatchObject({ code: 'server' });
    await expect(
      fetchLeaderboard('stars', '2026-11-06', {
        baseUrl: BASE,
        fetchImpl: jest.fn(async () => {
          throw new TypeError('Failed to fetch');
        }),
      }),
    ).rejects.toBeInstanceOf(LeaderboardError);
  });
});

describe('own leaderboard row', () => {
  // Imported here so the screen's React Native imports stay out of the api tests above.
  const { withOwnEntry } = jest.requireActual('../src/screens/LeaderboardScreen') as typeof import('../src/screens/LeaderboardScreen');

  it('adds or refreshes the player in rank order', () => {
    const board = [
      { recordId: 'a', name: 'Lou', value: 40 },
      { recordId: 'me', name: 'Bruno', value: 5 },
      { recordId: 'b', name: 'Ana', value: 12 },
    ];
    expect(withOwnEntry(board, { recordId: 'me', name: 'Bruno', value: 20 }).map((e) => e.recordId)).toEqual([
      'a',
      'me',
      'b',
    ]);
    expect(withOwnEntry(board.slice(0, 1), null)).toEqual(board.slice(0, 1));
  });
});
