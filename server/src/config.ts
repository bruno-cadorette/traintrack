import { parseRewardTiers, RewardTier } from './periods';

export type FacebookConfig = {
  appId: string;
  appSecret: string;
  graphVersion: string;
};

export type ServerConfig = {
  host: string;
  port: number;
  /** SQLite file, or ":memory:" for tests. */
  databasePath: string;
  /** Address the server is reached at, used for the Facebook callback and deletion status links. */
  publicUrl: string;
  /** Null when Facebook login is not configured: its routes then answer 503. */
  facebook: FacebookConfig | null;
  /** Where the login flow may send the player back to, such as "traintrack://". */
  appRedirectPrefixes: string[];
  /** Offset of the 24-hour period from UTC midnight, in minutes (-300 closes at 00:00 UTC-5). */
  periodOffsetMinutes: number;
  rewardTiers: RewardTier[];
  /** Faster solves than this are refused as implausible. */
  minDurationMs: number;
  trustProxy: boolean;
};

function readInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) {
    throw new Error(`${name} doit être un entier.`);
  }
  return parsed;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = readInt(env.PORT, 3000, 'PORT');
  const publicUrl = (env.PUBLIC_URL ?? `http://localhost:${port}`).replace(/\/+$/, '');
  const appId = env.FACEBOOK_APP_ID?.trim();
  const appSecret = env.FACEBOOK_APP_SECRET?.trim();
  const periodOffsetMinutes = readInt(
    env.PERIOD_UTC_OFFSET_MINUTES,
    0,
    'PERIOD_UTC_OFFSET_MINUTES',
  );
  if (Math.abs(periodOffsetMinutes) > 14 * 60) {
    throw new Error('PERIOD_UTC_OFFSET_MINUTES doit rester entre -840 et 840.');
  }

  return {
    host: env.HOST ?? '0.0.0.0',
    port,
    databasePath: env.DATABASE_PATH ?? './data/traintrack.db',
    publicUrl,
    facebook:
      appId && appSecret
        ? { appId, appSecret, graphVersion: env.FACEBOOK_GRAPH_VERSION ?? 'v23.0' }
        : null,
    appRedirectPrefixes: (env.APP_REDIRECT_PREFIXES ?? 'traintrack://')
      .split(',')
      .map((prefix) => prefix.trim())
      .filter(Boolean),
    periodOffsetMinutes,
    rewardTiers: parseRewardTiers(env.REWARD_TIERS ?? '1:300,2:200,3:150,10:80,25:40'),
    minDurationMs: readInt(env.MIN_DURATION_MS, 1000, 'MIN_DURATION_MS'),
    trustProxy: env.TRUST_PROXY === 'true',
  };
}
