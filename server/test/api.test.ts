import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';

import { createInitialGrid } from '../../src/game/rules';
import { findPlayablePuzzle } from '../src/puzzles';
import {
  APP_SECRET,
  auth,
  createGuest,
  createTestServer,
  facebookLogin,
  facebookUser,
  submit,
} from './helpers';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-09-27T12:00:00.000Z');
const LEVEL_1 = findPlayablePuzzle('campaign-01', NOW)!;
const LEVEL_2 = findPlayablePuzzle('campaign-02', NOW)!;

describe('accounts', () => {
  it('creates guests and refuses calls without a session', async () => {
    const { app } = createTestServer();
    const guest = await createGuest(app);
    const me = await app.inject({ method: 'GET', url: '/v1/me', headers: auth(guest.token) });
    assert.equal(me.statusCode, 200);
    assert.equal(me.json().player.facebook, false);
    assert.equal(me.json().player.name, null);

    assert.equal((await app.inject({ method: 'GET', url: '/v1/me' })).statusCode, 401);
    assert.equal(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: auth('nope') })).statusCode,
      401,
    );
  });

  it('logs out and deletes accounts', async () => {
    const { app } = createTestServer();
    const guest = await createGuest(app);
    await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: auth(guest.token) });
    assert.equal(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: auth(guest.token) })).statusCode,
      401,
    );

    const other = await createGuest(app);
    await submit(app, other.token, LEVEL_1, 20_000);
    const deleted = await app.inject({ method: 'DELETE', url: '/v1/me', headers: auth(other.token) });
    assert.equal(deleted.statusCode, 200);
    const third = await createGuest(app);
    const board = await app.inject({
      method: 'GET',
      url: `/v1/leaderboards/level/${LEVEL_1.id}`,
      headers: auth(third.token),
    });
    assert.equal(board.json().total, 0);
  });
});

describe('Facebook login', () => {
  const users = {
    ana: facebookUser('ana', 'Ana B.', ['ben']),
    ben: facebookUser('ben', 'Ben C.', ['ana']),
    cy: facebookUser('cy', 'Cy D.'),
  };

  it('only sends players back to the app', async () => {
    const { app } = createTestServer(users);
    const challenge = 'a'.repeat(43);
    const evil = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/start?challenge=${challenge}&redirect=${encodeURIComponent('https://evil.test')}`,
    });
    assert.equal(evil.statusCode, 400);

    const ok = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/start?challenge=${challenge}&redirect=${encodeURIComponent('traintrack://auth')}`,
    });
    assert.equal(ok.statusCode, 302);
    const location = new URL(String(ok.headers.location));
    assert.equal(location.hostname, 'www.facebook.com');
    assert.equal(location.searchParams.get('redirect_uri'), 'https://api.test/v1/auth/facebook/callback');
    assert.equal(location.searchParams.get('scope'), 'public_profile,user_friends');
  });

  it('refuses a login code without the matching secret', async () => {
    const { app } = createTestServer(users);
    const challenge = 'b'.repeat(43);
    const start = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/start?challenge=${challenge}&redirect=${encodeURIComponent('traintrack://auth')}`,
    });
    const state = new URL(String(start.headers.location)).searchParams.get('state');
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/callback?code=ana&state=${state}`,
    });
    const code = new URL(String(callback.headers.location)).searchParams.get('code');
    const stolen = await app.inject({
      method: 'POST',
      url: '/v1/auth/facebook/complete',
      payload: { code, verifier: 'x'.repeat(43) },
    });
    assert.equal(stolen.statusCode, 400);

    // The state is spent too: replaying Facebook's callback does nothing.
    const replay = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/callback?code=ana&state=${state}`,
    });
    assert.equal(replay.statusCode, 400);
  });

  it('sends the player back with an error when they cancel', async () => {
    const { app } = createTestServer(users);
    const start = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/start?challenge=${'c'.repeat(43)}&redirect=${encodeURIComponent('traintrack://auth')}`,
    });
    const state = new URL(String(start.headers.location)).searchParams.get('state');
    const callback = await app.inject({
      method: 'GET',
      url: `/v1/auth/facebook/callback?error=access_denied&state=${state}`,
    });
    assert.equal(callback.headers.location, 'traintrack://auth?error=cancelled');
  });

  it('keeps a guest’s records when they connect, and finds the account again later', async () => {
    const { app } = createTestServer(users);
    const guest = await createGuest(app);
    await submit(app, guest.token, LEVEL_1, 12_000);

    const login = await facebookLogin(app, 'ana', guest.token);
    assert.equal(login.player.id, guest.player.id);
    assert.equal(login.player.name, 'Ana B.');
    // The guest session is replaced by the new one.
    assert.equal(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: auth(guest.token) })).statusCode,
      401,
    );

    const otherPhone = await createGuest(app);
    const again = await facebookLogin(app, 'ana', otherPhone.token);
    assert.equal(again.player.id, guest.player.id);
    const bests = await app.inject({ method: 'GET', url: '/v1/me/bests', headers: auth(again.token) });
    assert.deepEqual(
      bests.json().bests.map(({ puzzleId, bestMs }: { puzzleId: string; bestMs: number }) => [
        puzzleId,
        bestMs,
      ]),
      [[LEVEL_1.id, 12_000]],
    );
  });

  it('links friends both ways and ranks among them', async () => {
    const { app } = createTestServer(users);
    const ana = await facebookLogin(app, 'ana');
    // Ben's list names Ana, so Ana sees Ben without logging in again.
    const ben = await facebookLogin(app, 'ben');
    const cy = await facebookLogin(app, 'cy');
    assert.equal(ben.friends, 1);

    await submit(app, ana.token, LEVEL_1, 30_000);
    await submit(app, ben.token, LEVEL_1, 20_000);
    await submit(app, cy.token, LEVEL_1, 10_000);

    const friends = await app.inject({
      method: 'GET',
      url: `/v1/leaderboards/level/${LEVEL_1.id}?scope=friends`,
      headers: auth(ana.token),
    });
    assert.deepEqual(
      friends.json().entries.map((entry: { player: { name: string } }) => entry.player.name),
      ['Ben C.', 'Ana B.'],
    );
    assert.equal(friends.json().me.rank, 2);

    const world = await app.inject({
      method: 'GET',
      url: `/v1/leaderboards/level/${LEVEL_1.id}`,
      headers: auth(ana.token),
    });
    assert.equal(world.json().me.rank, 3);
    assert.equal(world.json().total, 3);
  });
});

describe('scores', () => {
  it('only accepts real solutions at a plausible speed', async () => {
    const { app } = createTestServer();
    const { token } = await createGuest(app);
    assert.equal(
      (await submit(app, token, LEVEL_1, 20_000, { grid: createInitialGrid(LEVEL_1) })).statusCode,
      422,
    );
    assert.equal((await submit(app, token, LEVEL_1, 200)).json().error, 'too-fast');
    const future = findPlayablePuzzle('daily-2026-09-28', NOW)!;
    const tooFar = { ...future, id: 'daily-2027-01-01' };
    assert.equal((await submit(app, token, tooFar, 20_000, { grid: [] })).statusCode, 404);
  });

  it('keeps the best time per level and counts each puzzle once per period', async () => {
    const { app } = createTestServer();
    const { token } = await createGuest(app);

    const first = (await submit(app, token, LEVEL_1, 40_000)).json();
    assert.equal(first.isNewBest, true);
    assert.equal(first.awarded, first.points.total);
    assert.equal(first.periodPoints, first.points.total);

    const slower = (await submit(app, token, LEVEL_1, 45_000)).json();
    assert.equal(slower.isNewBest, false);
    assert.equal(slower.bestMs, 40_000);
    assert.equal(slower.awarded, 0);
    assert.equal(slower.periodPoints, first.points.total);

    const faster = (await submit(app, token, LEVEL_1, 5_000)).json();
    assert.equal(faster.isNewBest, true);
    assert.equal(faster.awarded, faster.points.total - first.points.total);
    assert.equal(faster.periodPoints, faster.points.total);

    const other = (await submit(app, token, LEVEL_2, 20_000, { hintUsed: true })).json();
    assert.equal(other.points.noHintBonus, 0);
    assert.equal(other.periodPoints, faster.points.total + other.points.total);
  });

  it('starts a fresh total in the next period', async () => {
    const { app, clock } = createTestServer();
    const { token } = await createGuest(app);
    await submit(app, token, LEVEL_1, 20_000);
    clock.now += DAY_MS;
    const next = (await submit(app, token, LEVEL_1, 20_000)).json();
    assert.equal(next.periodKey, '2026-09-28');
    assert.equal(next.awarded, next.points.total);
  });
});

describe('24-hour ranking and rewards', () => {
  it('ranks by points, shows the player below the list, and pays the top when the period ends', async () => {
    const { app, clock } = createTestServer({}, {
      rewardTiers: [
        { maxRank: 1, tickets: 300 },
        { maxRank: 2, tickets: 200 },
      ],
    });
    const players = [];
    for (let index = 0; index < 3; index += 1) {
      players.push(await createGuest(app));
    }
    const [gold, silver, bronze] = players as [
      (typeof players)[number],
      (typeof players)[number],
      (typeof players)[number],
    ];
    await submit(app, gold.token, LEVEL_1, 5_000);
    await submit(app, gold.token, LEVEL_2, 5_000);
    await submit(app, silver.token, LEVEL_1, 5_000);
    await submit(app, bronze.token, LEVEL_1, 40_000);

    const board = await app.inject({
      method: 'GET',
      url: '/v1/leaderboards/period?limit=2',
      headers: auth(bronze.token),
    });
    const body = board.json();
    assert.equal(body.period.key, '2026-09-27');
    assert.equal(body.period.settled, false);
    assert.deepEqual(
      body.entries.map((entry: { player: { id: string } }) => entry.player.id),
      [gold.player.id, silver.player.id],
    );
    assert.equal(body.me.rank, 3);
    assert.equal(body.total, 3);
    assert.deepEqual(body.rewards, [
      { maxRank: 1, tickets: 300 },
      { maxRank: 2, tickets: 200 },
    ]);

    // Nothing is paid while the period runs.
    const early = await app.inject({ method: 'GET', url: '/v1/rewards', headers: auth(gold.token) });
    assert.deepEqual(early.json().rewards, []);

    clock.now = Date.parse('2026-09-28T00:00:01.000Z');
    const goldRewards = (
      await app.inject({ method: 'GET', url: '/v1/rewards', headers: auth(gold.token) })
    ).json().rewards;
    assert.equal(goldRewards.length, 1);
    assert.equal(goldRewards[0].rank, 1);
    assert.equal(goldRewards[0].tickets, 300);
    assert.equal(goldRewards[0].periodKey, '2026-09-27');

    const silverRewards = (
      await app.inject({ method: 'GET', url: '/v1/rewards', headers: auth(silver.token) })
    ).json().rewards;
    assert.equal(silverRewards[0].tickets, 200);
    const bronzeRewards = (
      await app.inject({ method: 'GET', url: '/v1/rewards', headers: auth(bronze.token) })
    ).json().rewards;
    assert.deepEqual(bronzeRewards, []);

    // Yesterday's results stay readable, marked as paid out.
    const previous = await app.inject({
      method: 'GET',
      url: '/v1/leaderboards/period?period=previous',
      headers: auth(bronze.token),
    });
    assert.equal(previous.json().period.settled, true);
    assert.equal(previous.json().me.rank, 3);

    // Someone else cannot claim it; the winner can, once.
    const stolen = await app.inject({
      method: 'POST',
      url: `/v1/rewards/${goldRewards[0].id}/claim`,
      headers: auth(silver.token),
    });
    assert.equal(stolen.statusCode, 404);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const claim = await app.inject({
        method: 'POST',
        url: `/v1/rewards/${goldRewards[0].id}/claim`,
        headers: auth(gold.token),
      });
      assert.equal(claim.statusCode, 200);
    }
    const after = await app.inject({ method: 'GET', url: '/v1/rewards', headers: auth(gold.token) });
    assert.deepEqual(after.json().rewards, []);
  });

  it('breaks ties in favour of whoever got there first, and settles only once', async () => {
    const { app, clock, store, config } = createTestServer();
    const first = await createGuest(app);
    const second = await createGuest(app);
    await submit(app, first.token, LEVEL_1, 10_000);
    clock.now += 1000;
    await submit(app, second.token, LEVEL_1, 10_000);

    clock.now += DAY_MS;
    const settled = store.settleDuePeriods('2026-09-28', config.rewardTiers, clock.now);
    assert.deepEqual(settled, ['2026-09-27']);
    assert.deepEqual(store.settleDuePeriods('2026-09-28', config.rewardTiers, clock.now), []);
    assert.equal(store.pendingRewards(first.player.id)[0]?.rank, 1);
    assert.equal(store.pendingRewards(second.player.id)[0]?.rank, 2);
  });
});

describe('Facebook data deletion', () => {
  it('deletes the account named by a signed request', async () => {
    const { app } = createTestServer({ ana: facebookUser('ana', 'Ana B.') });
    const ana = await facebookLogin(app, 'ana');
    const payload = Buffer.from(
      JSON.stringify({ algorithm: 'HMAC-SHA256', user_id: 'ana', issued_at: 1 }),
    ).toString('base64url');
    const signature = createHmac('sha256', APP_SECRET).update(payload).digest('base64url');

    const forged = await app.inject({
      method: 'POST',
      url: '/v1/facebook/data-deletion',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: `signed_request=${signature.slice(1)}x.${payload}`,
    });
    assert.equal(forged.statusCode, 400);

    const response = await app.inject({
      method: 'POST',
      url: '/v1/facebook/data-deletion',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      payload: `signed_request=${signature}.${payload}`,
    });
    assert.equal(response.statusCode, 200);
    const { url, confirmation_code: code } = response.json();
    assert.equal(url, `https://api.test/v1/facebook/data-deletion/${code}`);
    assert.equal(
      (await app.inject({ method: 'GET', url: '/v1/me', headers: auth(ana.token) })).statusCode,
      401,
    );
    const status = await app.inject({ method: 'GET', url: `/v1/facebook/data-deletion/${code}` });
    assert.equal(status.statusCode, 200);
  });
});
