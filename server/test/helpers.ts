import { createHash } from 'node:crypto';

import { findPuzzleSolutions } from '../../src/content/solutionValidator';
import { createInitialGrid, indexForPosition } from '../../src/game/rules';
import type { Direction, Grid, PuzzleDefinition } from '../../src/game/types';
import { buildApp } from '../src/app';
import { loadConfig, ServerConfig } from '../src/config';
import { createFacebookClient, FacebookClient, FacebookProfile } from '../src/facebook';
import { Store } from '../src/store';
import { randomToken } from '../src/tokens';

export const APP_SECRET = 'test-secret';

/** A grid solving the puzzle, laid along the solver's first path. */
export function solvedGrid(puzzle: PuzzleDefinition): Grid {
  const [path] = findPuzzleSolutions(puzzle, createInitialGrid(puzzle), 1);
  if (!path) {
    throw new Error(`Aucune solution pour ${puzzle.id}`);
  }
  const grid = createInitialGrid(puzzle);
  path.forEach((step, index) => {
    const first: Direction = index === 0 ? puzzle.entry.side : step.incoming!;
    const second: Direction = index === path.length - 1 ? puzzle.exit.side : step.outgoing!;
    grid[indexForPosition(puzzle, step.position)] = { kind: 'rail', connections: [first, second] };
  });
  return grid;
}

export type FakeFacebookUser = { profile: FacebookProfile; friends: string[] };

/**
 * Real URL building and signature checks, with Graph calls answered from
 * `users`: the code Facebook would send back is simply the user's id.
 */
export function fakeFacebook(users: Record<string, FakeFacebookUser>): FacebookClient {
  const real = createFacebookClient({ appId: 'app-id', appSecret: APP_SECRET, graphVersion: 'v23.0' });
  const user = (id: string) => {
    const found = users[id];
    if (!found) {
      throw new Error(`Utilisateur Facebook inconnu : ${id}`);
    }
    return found;
  };
  return {
    ...real,
    exchangeCode: async (_redirectUri, code) => `token-${code}`,
    fetchProfile: async (token) => user(token.replace('token-', '')).profile,
    fetchFriendIds: async (token) => user(token.replace('token-', '')).friends,
  };
}

export function facebookUser(id: string, name: string, friends: string[] = []): FakeFacebookUser {
  return { profile: { id, displayName: name, avatarUrl: null }, friends };
}

export function createTestServer(
  users: Record<string, FakeFacebookUser> = {},
  overrides: Partial<ServerConfig> = {},
) {
  const clock = { now: Date.parse('2026-09-27T12:00:00.000Z') };
  const config: ServerConfig = {
    ...loadConfig({ PUBLIC_URL: 'https://api.test' }),
    databasePath: ':memory:',
    facebook: { appId: 'app-id', appSecret: APP_SECRET, graphVersion: 'v23.0' },
    ...overrides,
  };
  const store = new Store(':memory:');
  const { app, housekeeping } = buildApp({
    config,
    store,
    facebook: fakeFacebook(users),
    now: () => clock.now,
  });
  return { app, store, clock, config, housekeeping };
}

type TestApp = ReturnType<typeof createTestServer>['app'];

export function auth(token: string) {
  return { authorization: `Bearer ${token}` };
}

export async function createGuest(app: TestApp): Promise<{ token: string; player: { id: string } }> {
  const response = await app.inject({ method: 'POST', url: '/v1/auth/guest' });
  return response.json();
}

/** Walks the whole login: start, Facebook's callback, then the app's completion. */
export async function facebookLogin(app: TestApp, facebookId: string, currentToken?: string) {
  const verifier = randomToken(32);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const start = await app.inject({
    method: 'GET',
    url: `/v1/auth/facebook/start?challenge=${challenge}&redirect=${encodeURIComponent('traintrack://auth')}`,
  });
  const state = new URL(String(start.headers.location)).searchParams.get('state');
  const callback = await app.inject({
    method: 'GET',
    url: `/v1/auth/facebook/callback?code=${facebookId}&state=${state}`,
  });
  const code = new URL(String(callback.headers.location)).searchParams.get('code');
  const complete = await app.inject({
    method: 'POST',
    url: '/v1/auth/facebook/complete',
    headers: currentToken ? auth(currentToken) : {},
    payload: { code, verifier },
  });
  return complete.json() as { token: string; player: { id: string; name: string }; friends: number };
}

export async function submit(
  app: TestApp,
  token: string,
  puzzle: PuzzleDefinition,
  durationMs: number,
  options: { hintUsed?: boolean; grid?: Grid } = {},
) {
  return app.inject({
    method: 'POST',
    url: '/v1/scores',
    headers: auth(token),
    payload: {
      puzzleId: puzzle.id,
      durationMs,
      hintUsed: options.hintUsed ?? false,
      grid: options.grid ?? solvedGrid(puzzle),
    },
  });
}
