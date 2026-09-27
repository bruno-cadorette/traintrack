import Fastify, { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { ServerConfig } from './config';
import type { FacebookClient } from './facebook';
import { currentPeriod, periodKeyAt, previousPeriod } from './periods';
import { computePuzzlePoints, findPlayablePuzzle, isSolution, parseGrid } from './puzzles';
import { RateLimiter } from './rateLimit';
import { PlayerRow, PUZZLE_POINTS_RETENTION_DAYS, Store, toPublicPlayer } from './store';
import { isChallenge, randomToken, verifierMatches } from './tokens';

export type AppOptions = {
  config: ServerConfig;
  store: Store;
  facebook: FacebookClient | null;
  /** Injected so tests can move time across period ends. */
  now?: () => number;
  logger?: boolean;
};

const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const LOGIN_CODE_TTL_MS = 5 * 60 * 1000;
const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

type Scope = 'global' | 'friends';

function withQuery(url: string, params: Record<string, string>): string {
  const query = new URLSearchParams(params).toString();
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

function htmlPage(title: string, message: string): string {
  const escape = (text: string) =>
    text.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title></head><body style="font-family:system-ui,sans-serif;max-width:32rem;margin:3rem auto;padding:0 1rem;line-height:1.5"><h1>${escape(title)}</h1><p>${escape(message)}</p></body></html>`;
}

export function buildApp({ config, store, facebook, now = Date.now, logger = false }: AppOptions) {
  const app: FastifyInstance = Fastify({
    logger: logger ? { redact: ['req.headers.authorization'] } : false,
    trustProxy: config.trustProxy,
    bodyLimit: 64 * 1024,
  });
  const guestLimiter = new RateLimiter(20, 60 * 60 * 1000);
  const scoreLimiter = new RateLimiter(120, 60 * 1000);
  const callbackUrl = `${config.publicUrl}/v1/auth/facebook/callback`;

  // Facebook posts account deletion requests as a form.
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))),
  );

  // The app sends a bearer token rather than cookies, so any origin may call the API (Expo web).
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Access-Control-Allow-Origin', '*');
    if (request.method === 'OPTIONS') {
      return reply
        .header('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS')
        .header('Access-Control-Allow-Headers', 'Authorization,Content-Type')
        .code(204)
        .send();
    }
  });

  const settle = () => {
    const at = now();
    store.settleDuePeriods(periodKeyAt(at, config.periodOffsetMinutes), config.rewardTiers, at);
  };

  const housekeeping = () => {
    const at = now();
    settle();
    store.purgeExpired(
      at,
      periodKeyAt(at - PUZZLE_POINTS_RETENTION_DAYS * DAY_MS, config.periodOffsetMinutes),
    );
  };

  function bearer(request: FastifyRequest): string | null {
    const header = request.headers.authorization;
    return header?.startsWith('Bearer ') ? header.slice(7).trim() || null : null;
  }

  function optionalPlayer(request: FastifyRequest): PlayerRow | null {
    const token = bearer(request);
    return token ? store.playerForToken(token, now()) : null;
  }

  async function requirePlayer(request: FastifyRequest, reply: FastifyReply): Promise<PlayerRow | null> {
    const player = optionalPlayer(request);
    if (!player) {
      await reply.code(401).send({ error: 'unauthorized' });
    }
    return player;
  }

  function scopeOf(request: FastifyRequest): Scope {
    return (request.query as { scope?: string }).scope === 'friends' ? 'friends' : 'global';
  }

  function limitOf(request: FastifyRequest): number {
    const limit = Number((request.query as { limit?: string }).limit);
    return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 50;
  }

  app.get('/health', async () => ({ ok: true }));

  // Accounts

  app.post('/v1/auth/guest', async (request, reply) => {
    if (!guestLimiter.allow(request.ip, now())) {
      return reply.code(429).send({ error: 'rate-limited' });
    }
    const player = store.createGuest(now());
    return { token: store.createSession(player.id, now()), player: toPublicPlayer(player) };
  });

  app.get('/v1/me', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    return { player: toPublicPlayer(player), friends: store.countFriends(player.id) };
  });

  app.post('/v1/auth/logout', async (request) => {
    const token = bearer(request);
    if (token) {
      store.deleteSession(token);
    }
    return { ok: true };
  });

  /** Removes the player and everything recorded for them. */
  app.delete('/v1/me', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    store.deletePlayer(player.id);
    return { ok: true };
  });

  // Facebook login: app → /start → Facebook → /callback → app → /complete

  app.get('/v1/auth/facebook/start', async (request, reply) => {
    const { challenge = '', redirect = '' } = request.query as Record<string, string | undefined>;
    if (!facebook) {
      return reply.code(503).send({ error: 'facebook-disabled' });
    }
    if (!isChallenge(challenge) || !config.appRedirectPrefixes.some((prefix) => redirect.startsWith(prefix))) {
      return reply.code(400).send({ error: 'invalid-request' });
    }
    const state = randomToken();
    store.saveOAuthState(state, challenge, redirect, now() + OAUTH_STATE_TTL_MS);
    return reply.redirect(facebook.authorizeUrl(callbackUrl, state));
  });

  app.get('/v1/auth/facebook/callback', async (request, reply) => {
    const { code, state = '', error } = request.query as Record<string, string | undefined>;
    const pending = facebook ? store.takeOAuthState(state, now()) : null;
    if (!facebook || !pending) {
      return reply
        .code(400)
        .type('text/html')
        .send(htmlPage('Connexion expirée', 'Retourne dans Train Track et relance la connexion Facebook.'));
    }
    if (error || !code) {
      return reply.redirect(withQuery(pending.redirect, { error: 'cancelled' }));
    }
    try {
      const accessToken = await facebook.exchangeCode(callbackUrl, code);
      const [profile, friendIds] = await Promise.all([
        facebook.fetchProfile(accessToken),
        // Without the friends permission the player still signs in, just without friends.
        facebook.fetchFriendIds(accessToken).catch(() => []),
      ]);
      const loginCode = randomToken();
      store.saveLoginCode(
        loginCode,
        { challenge: pending.challenge, profile, friendIds },
        now() + LOGIN_CODE_TTL_MS,
      );
      return reply.redirect(withQuery(pending.redirect, { code: loginCode }));
    } catch (failure) {
      request.log.warn({ err: failure }, 'Facebook login failed');
      return reply.redirect(withQuery(pending.redirect, { error: 'facebook' }));
    }
  });

  app.post('/v1/auth/facebook/complete', async (request, reply) => {
    const { code, verifier } = (request.body ?? {}) as { code?: unknown; verifier?: unknown };
    if (typeof code !== 'string' || typeof verifier !== 'string') {
      return reply.code(400).send({ error: 'invalid-request' });
    }
    const login = store.takeLoginCode(code, now());
    if (!login || !verifierMatches(verifier, login.challenge)) {
      return reply.code(400).send({ error: 'invalid-code' });
    }
    // A guest connecting for the first time brings their records along.
    const current = optionalPlayer(request);
    const player = store.completeFacebookLogin(
      current?.id ?? null,
      login.profile,
      login.friendIds,
      now(),
    );
    const previousToken = bearer(request);
    if (previousToken) {
      store.deleteSession(previousToken);
    }
    return {
      token: store.createSession(player.id, now()),
      player: toPublicPlayer(player),
      friends: store.countFriends(player.id),
    };
  });

  // Facebook platform callbacks for account deletion

  app.post('/v1/facebook/data-deletion', async (request, reply) => {
    const signedRequest = (request.body as { signed_request?: unknown } | undefined)?.signed_request;
    const facebookId =
      facebook && typeof signedRequest === 'string' ? facebook.parseSignedRequest(signedRequest) : null;
    if (!facebookId) {
      return reply.code(400).send({ error: 'invalid-signed-request' });
    }
    store.deletePlayerByFacebookId(facebookId);
    const code = randomToken(9);
    store.recordDeletionRequest(code, now());
    return { url: `${config.publicUrl}/v1/facebook/data-deletion/${code}`, confirmation_code: code };
  });

  app.get('/v1/facebook/data-deletion/:code', async (request, reply) => {
    const { code } = request.params as { code: string };
    const found = store.hasDeletionRequest(code);
    return reply
      .code(found ? 200 : 404)
      .type('text/html')
      .send(
        found
          ? htmlPage('Données supprimées', `Demande ${code} : ton compte Train Track et tes scores ont été effacés.`)
          : htmlPage('Demande inconnue', 'Aucune demande de suppression ne porte ce code.'),
      );
  });

  // Scores

  app.post(
    '/v1/scores',
    {
      schema: {
        body: {
          type: 'object',
          required: ['puzzleId', 'durationMs', 'grid'],
          properties: {
            puzzleId: { type: 'string', maxLength: 64 },
            durationMs: { type: 'integer', minimum: 0 },
            hintUsed: { type: 'boolean' },
            grid: { type: 'array', maxItems: 400 },
          },
        },
      },
    },
    async (request, reply) => {
      const player = await requirePlayer(request, reply);
      if (!player) return reply;
      if (!scoreLimiter.allow(player.id, now())) {
        return reply.code(429).send({ error: 'rate-limited' });
      }
      const body = request.body as {
        puzzleId: string;
        durationMs: number;
        hintUsed?: boolean;
        grid: unknown[];
      };
      const at = now();
      const puzzle = findPlayablePuzzle(body.puzzleId, at);
      if (!puzzle) {
        return reply.code(404).send({ error: 'unknown-puzzle' });
      }
      const grid = parseGrid(body.grid, puzzle);
      if (!grid || !isSolution(puzzle, grid)) {
        return reply.code(422).send({ error: 'not-solved' });
      }
      if (body.durationMs < config.minDurationMs) {
        return reply.code(422).send({ error: 'too-fast' });
      }
      const durationMs = Math.min(body.durationMs, MAX_DURATION_MS);
      const points = computePuzzlePoints(puzzle, durationMs, body.hintUsed === true);
      const period = currentPeriod(at, config.periodOffsetMinutes);
      const result = store.recordScore(player.id, puzzle.id, durationMs, points.total, period.key, at);
      return { puzzleId: puzzle.id, points, periodKey: period.key, ...result };
    },
  );

  // Rankings

  app.get('/v1/leaderboards/period', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    settle();
    const at = now();
    const which = (request.query as { period?: string }).period === 'previous' ? 'previous' : 'current';
    const period =
      which === 'previous'
        ? previousPeriod(at, config.periodOffsetMinutes)
        : currentPeriod(at, config.periodOffsetMinutes);
    const scope = scopeOf(request);
    return {
      period: { ...period, settled: store.isSettled(period.key) },
      serverTime: at,
      scope,
      rewards: config.rewardTiers,
      ...store.periodRanking(period.key, player.id, scope === 'friends', limitOf(request)),
    };
  });

  app.get('/v1/leaderboards/level/:puzzleId', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    const { puzzleId } = request.params as { puzzleId: string };
    if (!findPlayablePuzzle(puzzleId, now())) {
      return reply.code(404).send({ error: 'unknown-puzzle' });
    }
    const scope = scopeOf(request);
    return {
      puzzleId,
      scope,
      ...store.levelRanking(puzzleId, player.id, scope === 'friends', limitOf(request)),
    };
  });

  app.get('/v1/me/bests', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    return { bests: store.playerBests(player.id) };
  });

  // Rewards for the top of each finished period

  app.get('/v1/rewards', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    settle();
    return { rewards: store.pendingRewards(player.id) };
  });

  app.post('/v1/rewards/:id/claim', async (request, reply) => {
    const player = await requirePlayer(request, reply);
    if (!player) return reply;
    const { id } = request.params as { id: string };
    if (!store.claimReward(player.id, id, now())) {
      return reply.code(404).send({ error: 'unknown-reward' });
    }
    return { ok: true };
  });

  return { app, housekeeping };
}
