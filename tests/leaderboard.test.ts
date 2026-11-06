import {
  fetchLeaderboard,
  isLeaderboardConfigured,
  LeaderboardError,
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

describe('leaderboard api', () => {
  it('stays off until a server URL is set', async () => {
    expect(isLeaderboardConfigured('')).toBe(false);
    expect(isLeaderboardConfigured(BASE)).toBe(true);
    await expect(fetchLeaderboard('stars', '2026-11-06', { baseUrl: '' })).rejects.toMatchObject({
      code: 'not_configured',
    });
  });

  it('puts the player record under its id', async () => {
    const fetchImpl = jest.fn(async () => jsonResponse({ ok: true }));
    const submission = {
      playerId: 'abc123abc123abc123abc123',
      name: 'Bruno',
      day: '2026-11-06',
      stars: 12,
      levels: 5,
      tickets: 300,
      dayTickets: 40,
    };
    await submitScore(submission, { baseUrl: BASE, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://scores.example.test/scores/abc123abc123abc123abc123',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(submission) }),
    );
  });

  it('asks for the daily board with the day and keeps only well-formed rows, best first', async () => {
    const fetchImpl = jest.fn(async () =>
      jsonResponse({
        entries: [
          { playerId: 'p2', name: 'Lou', value: 10 },
          { playerId: 'p1', name: 'Ana', value: 25 },
          { playerId: 'bad', name: 4, value: 'x' },
        ],
      }),
    );
    const entries = await fetchLeaderboard('day', '2026-11-06', { baseUrl: BASE, fetchImpl });
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(
      'https://scores.example.test/leaderboard?board=day&limit=50&day=2026-11-06',
    );
    expect(entries).toEqual([
      { playerId: 'p1', name: 'Ana', value: 25 },
      { playerId: 'p2', name: 'Lou', value: 10 },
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
      { playerId: 'a', name: 'Lou', value: 40 },
      { playerId: 'me', name: 'Bruno', value: 5 },
      { playerId: 'b', name: 'Ana', value: 12 },
    ];
    expect(withOwnEntry(board, { playerId: 'me', name: 'Bruno', value: 20 }).map((e) => e.playerId)).toEqual([
      'a',
      'me',
      'b',
    ]);
    expect(withOwnEntry(board.slice(0, 1), null)).toEqual(board.slice(0, 1));
  });
});
