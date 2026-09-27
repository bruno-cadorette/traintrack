import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, SQLInputValue, StatementSync } from 'node:sqlite';

import type { FacebookProfile } from './facebook';
import { lastPaidRank, RewardTier, ticketsForRank } from './periods';
import { hashToken, randomTag, randomToken } from './tokens';

export type PlayerRow = {
  id: string;
  facebook_id: string | null;
  name: string | null;
  avatar_url: string | null;
  tag: number;
  created_at: number;
};

export type PublicPlayer = {
  id: string;
  /** Null for guests, which the app names after their tag. */
  name: string | null;
  tag: number;
  avatarUrl: string | null;
  facebook: boolean;
};

export type PeriodEntry = { rank: number; player: PublicPlayer; points: number; puzzles: number };
export type LevelEntry = { rank: number; player: PublicPlayer; bestMs: number };

export type Ranking<T> = {
  entries: T[];
  /** The asking player's own line, even when it falls below the list. */
  me: T | null;
  /** Everyone ranked in this scope. */
  total: number;
};

export type ScoreResult = {
  isNewBest: boolean;
  bestMs: number;
  /** Points this solve added to the period: only an improvement on the same puzzle counts. */
  awarded: number;
  periodPoints: number;
};

export type LevelBest = {
  puzzleId: string;
  bestMs: number;
  achievedAt: number;
  rank: number;
  players: number;
};

export type Reward = {
  id: string;
  periodKey: string;
  rank: number;
  points: number;
  tickets: number;
};

export type PendingLogin = {
  challenge: string;
  profile: FacebookProfile;
  friendIds: string[];
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  facebook_id TEXT UNIQUE,
  name TEXT,
  avatar_url TEXT,
  tag INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  last_used_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player_id);
CREATE TABLE IF NOT EXISTS friendships (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  PRIMARY KEY (player_id, friend_id)
);
CREATE INDEX IF NOT EXISTS friendships_friend ON friendships (friend_id);
CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  redirect TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_codes (
  code_hash TEXT PRIMARY KEY,
  payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS level_bests (
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  best_ms INTEGER NOT NULL,
  achieved_at INTEGER NOT NULL,
  solves INTEGER NOT NULL,
  PRIMARY KEY (player_id, puzzle_id)
);
CREATE INDEX IF NOT EXISTS level_bests_ranking ON level_bests (puzzle_id, best_ms, achieved_at);
CREATE TABLE IF NOT EXISTS period_puzzle_points (
  period_key TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  puzzle_id TEXT NOT NULL,
  points INTEGER NOT NULL,
  PRIMARY KEY (period_key, player_id, puzzle_id)
);
CREATE INDEX IF NOT EXISTS period_puzzle_points_player ON period_puzzle_points (player_id);
CREATE TABLE IF NOT EXISTS period_totals (
  period_key TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  points INTEGER NOT NULL,
  puzzles INTEGER NOT NULL,
  reached_at INTEGER NOT NULL,
  PRIMARY KEY (period_key, player_id)
);
CREATE INDEX IF NOT EXISTS period_totals_ranking ON period_totals (period_key, points DESC, reached_at);
CREATE INDEX IF NOT EXISTS period_totals_player ON period_totals (player_id);
CREATE TABLE IF NOT EXISTS settled_periods (
  period_key TEXT PRIMARY KEY,
  settled_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  period_key TEXT NOT NULL,
  rank INTEGER NOT NULL,
  points INTEGER NOT NULL,
  tickets INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  claimed_at INTEGER,
  UNIQUE (period_key, player_id)
);
CREATE INDEX IF NOT EXISTS rewards_player ON rewards (player_id, claimed_at);
CREATE TABLE IF NOT EXISTS deletion_requests (
  code TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL
);
`;

/** Per-puzzle points are only needed while their period is open; a week is kept for support. */
export const PUZZLE_POINTS_RETENTION_DAYS = 7;

/** Friends of the player, and the player, as a SQL condition on `column`. */
const FRIENDS_SCOPE = (column: string) =>
  `(${column} = $me OR ${column} IN (SELECT friend_id FROM friendships WHERE player_id = $me))`;

export function toPublicPlayer(row: PlayerRow): PublicPlayer {
  return {
    id: row.id,
    name: row.name,
    tag: row.tag,
    avatarUrl: row.avatar_url,
    facebook: row.facebook_id !== null,
  };
}

type JoinedPlayer = {
  player_id: string;
  facebook_id: string | null;
  name: string | null;
  avatar_url: string | null;
  tag: number;
};

function joinedPlayer(row: JoinedPlayer): PublicPlayer {
  return {
    id: row.player_id,
    name: row.name,
    tag: row.tag,
    avatarUrl: row.avatar_url,
    facebook: row.facebook_id !== null,
  };
}

export class Store {
  readonly db: DatabaseSync;
  private readonly statements = new Map<string, StatementSync>();

  constructor(path: string) {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true });
    }
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
  }

  close(): void {
    this.db.close();
  }

  /** Statements are prepared once; a query may ignore some of the values it is given. */
  private statement(sql: string): StatementSync {
    let statement = this.statements.get(sql);
    if (!statement) {
      statement = this.db.prepare(sql);
      statement.setAllowUnknownNamedParameters(true);
      this.statements.set(sql, statement);
    }
    return statement;
  }

  private get<T>(sql: string, params: Record<string, SQLInputValue> = {}): T | undefined {
    return this.statement(sql).get(params) as T | undefined;
  }

  private all<T>(sql: string, params: Record<string, SQLInputValue> = {}): T[] {
    return this.statement(sql).all(params) as T[];
  }

  private run(sql: string, params: Record<string, SQLInputValue> = {}) {
    return this.statement(sql).run(params);
  }

  transaction<T>(work: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  // Players and sessions

  findPlayer(id: string): PlayerRow | null {
    return this.get<PlayerRow>('SELECT * FROM players WHERE id = $id', { id }) ?? null;
  }

  findPlayerByFacebookId(facebookId: string): PlayerRow | null {
    return (
      this.get<PlayerRow>('SELECT * FROM players WHERE facebook_id = $facebookId', {
        facebookId,
      }) ?? null
    );
  }

  private insertPlayer(now: number, profile?: FacebookProfile): PlayerRow {
    const row: PlayerRow = {
      id: randomToken(12),
      facebook_id: profile?.id ?? null,
      name: profile?.displayName ?? null,
      avatar_url: profile?.avatarUrl ?? null,
      tag: randomTag(),
      created_at: now,
    };
    this.run(
      `INSERT INTO players (id, facebook_id, name, avatar_url, tag, created_at)
       VALUES ($id, $facebook_id, $name, $avatar_url, $tag, $created_at)`,
      row,
    );
    return row;
  }

  createGuest(now: number): PlayerRow {
    return this.insertPlayer(now);
  }

  createSession(playerId: string, now: number): string {
    const token = randomToken();
    this.run(
      `INSERT INTO sessions (token_hash, player_id, created_at, last_used_at)
       VALUES ($hash, $playerId, $now, $now)`,
      { hash: hashToken(token), playerId, now },
    );
    return token;
  }

  playerForToken(token: string, now: number): PlayerRow | null {
    const hash = hashToken(token);
    const player = this.get<PlayerRow>(
      `SELECT players.* FROM sessions JOIN players ON players.id = sessions.player_id
       WHERE sessions.token_hash = $hash`,
      { hash },
    );
    if (!player) {
      return null;
    }
    this.run('UPDATE sessions SET last_used_at = $now WHERE token_hash = $hash', { hash, now });
    return player;
  }

  deleteSession(token: string): void {
    this.run('DELETE FROM sessions WHERE token_hash = $hash', { hash: hashToken(token) });
  }

  deletePlayer(id: string): void {
    this.run('DELETE FROM players WHERE id = $id', { id });
  }

  deletePlayerByFacebookId(facebookId: string): boolean {
    return (
      Number(this.run('DELETE FROM players WHERE facebook_id = $facebookId', { facebookId }).changes) >
      0
    );
  }

  // Facebook login

  saveOAuthState(state: string, challenge: string, redirect: string, expiresAt: number): void {
    this.run(
      `INSERT INTO oauth_states (state, challenge, redirect, expires_at)
       VALUES ($state, $challenge, $redirect, $expiresAt)`,
      { state, challenge, redirect, expiresAt },
    );
  }

  /** Each state works once, before it expires. */
  takeOAuthState(state: string, now: number): { challenge: string; redirect: string } | null {
    const row = this.get<{ challenge: string; redirect: string; expires_at: number }>(
      'DELETE FROM oauth_states WHERE state = $state RETURNING challenge, redirect, expires_at',
      { state },
    );
    return row && row.expires_at > now ? { challenge: row.challenge, redirect: row.redirect } : null;
  }

  saveLoginCode(code: string, login: PendingLogin, expiresAt: number): void {
    this.run(
      'INSERT INTO login_codes (code_hash, payload, expires_at) VALUES ($hash, $payload, $expiresAt)',
      { hash: hashToken(code), payload: JSON.stringify(login), expiresAt },
    );
  }

  takeLoginCode(code: string, now: number): PendingLogin | null {
    const row = this.get<{ payload: string; expires_at: number }>(
      'DELETE FROM login_codes WHERE code_hash = $hash RETURNING payload, expires_at',
      { hash: hashToken(code) },
    );
    return row && row.expires_at > now ? (JSON.parse(row.payload) as PendingLogin) : null;
  }

  /**
   * Signs in the Facebook account. A guest connecting Facebook for the first
   * time keeps their records; an account already used elsewhere takes over.
   */
  completeFacebookLogin(
    guestId: string | null,
    profile: FacebookProfile,
    friendIds: readonly string[],
    now: number,
  ): PlayerRow {
    return this.transaction(() => {
      const existing = this.findPlayerByFacebookId(profile.id);
      const guest = guestId ? this.findPlayer(guestId) : null;
      let playerId: string;
      if (existing) {
        playerId = existing.id;
      } else if (guest && guest.facebook_id === null) {
        playerId = guest.id;
      } else {
        playerId = this.insertPlayer(now, profile).id;
      }
      this.run(
        `UPDATE players SET facebook_id = $facebookId, name = $name, avatar_url = $avatar
         WHERE id = $id`,
        {
          id: playerId,
          facebookId: profile.id,
          name: profile.displayName,
          avatar: profile.avatarUrl,
        },
      );

      // Facebook friendship goes both ways, so the latest list replaces the links.
      const ids = JSON.stringify(friendIds);
      this.run(
        `DELETE FROM friendships
         WHERE (player_id = $me AND friend_id NOT IN (
                 SELECT id FROM players WHERE facebook_id IN (SELECT value FROM json_each($ids))))
            OR (friend_id = $me AND player_id NOT IN (
                 SELECT id FROM players WHERE facebook_id IN (SELECT value FROM json_each($ids))))`,
        { me: playerId, ids },
      );
      for (const [from, to] of [
        ['$me', 'id'],
        ['id', '$me'],
      ] as const) {
        this.run(
          `INSERT OR IGNORE INTO friendships (player_id, friend_id)
           SELECT ${from}, ${to} FROM players
           WHERE facebook_id IN (SELECT value FROM json_each($ids)) AND id != $me`,
          { me: playerId, ids },
        );
      }
      return this.findPlayer(playerId)!;
    });
  }

  countFriends(playerId: string): number {
    return (
      this.get<{ count: number }>(
        'SELECT COUNT(*) AS count FROM friendships WHERE player_id = $playerId',
        { playerId },
      )?.count ?? 0
    );
  }

  // Scores

  recordScore(
    playerId: string,
    puzzleId: string,
    durationMs: number,
    points: number,
    periodKey: string,
    now: number,
  ): ScoreResult {
    return this.transaction(() => {
      const previous = this.get<{ best_ms: number }>(
        'SELECT best_ms FROM level_bests WHERE player_id = $playerId AND puzzle_id = $puzzleId',
        { playerId, puzzleId },
      );
      const isNewBest = !previous || durationMs < previous.best_ms;
      this.run(
        `INSERT INTO level_bests (player_id, puzzle_id, best_ms, achieved_at, solves)
         VALUES ($playerId, $puzzleId, $durationMs, $now, 1)
         ON CONFLICT (player_id, puzzle_id) DO UPDATE SET
           solves = solves + 1,
           achieved_at = CASE WHEN excluded.best_ms < best_ms THEN excluded.achieved_at ELSE achieved_at END,
           best_ms = MIN(best_ms, excluded.best_ms)`,
        { playerId, puzzleId, durationMs, now },
      );

      // Replaying a puzzle only counts if it beats the points it already gave this period.
      const counted = this.get<{ points: number }>(
        `SELECT points FROM period_puzzle_points
         WHERE period_key = $periodKey AND player_id = $playerId AND puzzle_id = $puzzleId`,
        { periodKey, playerId, puzzleId },
      );
      const awarded = Math.max(0, points - (counted?.points ?? 0));
      if (awarded > 0) {
        this.run(
          `INSERT INTO period_puzzle_points (period_key, player_id, puzzle_id, points)
           VALUES ($periodKey, $playerId, $puzzleId, $points)
           ON CONFLICT (period_key, player_id, puzzle_id) DO UPDATE SET points = excluded.points`,
          { periodKey, playerId, puzzleId, points },
        );
        this.run(
          `INSERT INTO period_totals (period_key, player_id, points, puzzles, reached_at)
           VALUES ($periodKey, $playerId, $awarded, 1, $now)
           ON CONFLICT (period_key, player_id) DO UPDATE SET
             points = points + excluded.points,
             puzzles = puzzles + $newPuzzle,
             reached_at = excluded.reached_at`,
          { periodKey, playerId, awarded, now, newPuzzle: counted ? 0 : 1 },
        );
      }
      const total = this.get<{ points: number }>(
        'SELECT points FROM period_totals WHERE period_key = $periodKey AND player_id = $playerId',
        { periodKey, playerId },
      );
      return {
        isNewBest,
        bestMs: previous ? Math.min(previous.best_ms, durationMs) : durationMs,
        awarded,
        periodPoints: total?.points ?? 0,
      };
    });
  }

  /** Most points first; a tie goes to whoever reached that score first. */
  periodRanking(
    periodKey: string,
    playerId: string,
    friendsOnly: boolean,
    limit: number,
  ): Ranking<PeriodEntry> {
    const scope = friendsOnly ? `AND ${FRIENDS_SCOPE('t.player_id')}` : '';
    type Row = JoinedPlayer & { points: number; puzzles: number; reached_at: number };
    const rows = this.all<Row>(
      `SELECT t.player_id, t.points, t.puzzles, t.reached_at,
              p.facebook_id, p.name, p.avatar_url, p.tag
       FROM period_totals t JOIN players p ON p.id = t.player_id
       WHERE t.period_key = $periodKey ${scope}
       ORDER BY t.points DESC, t.reached_at ASC, t.player_id ASC
       LIMIT $limit`,
      { periodKey, me: playerId, limit },
    );
    const toEntry = (row: Row, rank: number): PeriodEntry => ({
      rank,
      player: joinedPlayer(row),
      points: row.points,
      puzzles: row.puzzles,
    });
    const entries = rows.map((row, index) => toEntry(row, index + 1));
    const total =
      this.get<{ count: number }>(
        `SELECT COUNT(*) AS count FROM period_totals t WHERE t.period_key = $periodKey ${scope}`,
        { periodKey, me: playerId },
      )?.count ?? 0;

    let me = entries.find((entry) => entry.player.id === playerId) ?? null;
    if (!me) {
      const own = this.get<Row>(
        `SELECT t.player_id, t.points, t.puzzles, t.reached_at,
                p.facebook_id, p.name, p.avatar_url, p.tag
         FROM period_totals t JOIN players p ON p.id = t.player_id
         WHERE t.period_key = $periodKey AND t.player_id = $me`,
        { periodKey, me: playerId },
      );
      if (own) {
        const ahead =
          this.get<{ count: number }>(
            `SELECT COUNT(*) AS count FROM period_totals t
             WHERE t.period_key = $periodKey ${scope}
               AND (t.points > $points OR (t.points = $points AND (t.reached_at < $reachedAt
                    OR (t.reached_at = $reachedAt AND t.player_id < $me))))`,
            { periodKey, me: playerId, points: own.points, reachedAt: own.reached_at },
          )?.count ?? 0;
        me = toEntry(own, ahead + 1);
      }
    }
    return { entries, me, total };
  }

  /** Fastest time first; a tie goes to whoever set it first. */
  levelRanking(
    puzzleId: string,
    playerId: string,
    friendsOnly: boolean,
    limit: number,
  ): Ranking<LevelEntry> {
    const scope = friendsOnly ? `AND ${FRIENDS_SCOPE('b.player_id')}` : '';
    type Row = JoinedPlayer & { best_ms: number; achieved_at: number };
    const rows = this.all<Row>(
      `SELECT b.player_id, b.best_ms, b.achieved_at, p.facebook_id, p.name, p.avatar_url, p.tag
       FROM level_bests b JOIN players p ON p.id = b.player_id
       WHERE b.puzzle_id = $puzzleId ${scope}
       ORDER BY b.best_ms ASC, b.achieved_at ASC, b.player_id ASC
       LIMIT $limit`,
      { puzzleId, me: playerId, limit },
    );
    const toEntry = (row: Row, rank: number): LevelEntry => ({
      rank,
      player: joinedPlayer(row),
      bestMs: row.best_ms,
    });
    const entries = rows.map((row, index) => toEntry(row, index + 1));
    const total =
      this.get<{ count: number }>(
        `SELECT COUNT(*) AS count FROM level_bests b WHERE b.puzzle_id = $puzzleId ${scope}`,
        { puzzleId, me: playerId },
      )?.count ?? 0;

    let me = entries.find((entry) => entry.player.id === playerId) ?? null;
    if (!me) {
      const own = this.get<Row>(
        `SELECT b.player_id, b.best_ms, b.achieved_at, p.facebook_id, p.name, p.avatar_url, p.tag
         FROM level_bests b JOIN players p ON p.id = b.player_id
         WHERE b.puzzle_id = $puzzleId AND b.player_id = $me`,
        { puzzleId, me: playerId },
      );
      if (own) {
        const ahead =
          this.get<{ count: number }>(
            `SELECT COUNT(*) AS count FROM level_bests b
             WHERE b.puzzle_id = $puzzleId ${scope}
               AND (b.best_ms < $bestMs OR (b.best_ms = $bestMs AND (b.achieved_at < $achievedAt
                    OR (b.achieved_at = $achievedAt AND b.player_id < $me))))`,
            { puzzleId, me: playerId, bestMs: own.best_ms, achievedAt: own.achieved_at },
          )?.count ?? 0;
        me = toEntry(own, ahead + 1);
      }
    }
    return { entries, me, total };
  }

  /** The player's record on every puzzle they have solved, with their world rank. */
  playerBests(playerId: string): LevelBest[] {
    return this.all<{
      puzzle_id: string;
      best_ms: number;
      achieved_at: number;
      rank: number;
      players: number;
    }>(
      `SELECT b.puzzle_id, b.best_ms, b.achieved_at,
         1 + (SELECT COUNT(*) FROM level_bests o
              WHERE o.puzzle_id = b.puzzle_id
                AND (o.best_ms < b.best_ms OR (o.best_ms = b.best_ms AND (o.achieved_at < b.achieved_at
                     OR (o.achieved_at = b.achieved_at AND o.player_id < b.player_id))))) AS rank,
         (SELECT COUNT(*) FROM level_bests c WHERE c.puzzle_id = b.puzzle_id) AS players
       FROM level_bests b
       WHERE b.player_id = $playerId
       ORDER BY b.achieved_at DESC`,
      { playerId },
    ).map((row) => ({
      puzzleId: row.puzzle_id,
      bestMs: row.best_ms,
      achievedAt: row.achieved_at,
      rank: row.rank,
      players: row.players,
    }));
  }

  // Period close and rewards

  isSettled(periodKey: string): boolean {
    return Boolean(
      this.get('SELECT 1 AS settled FROM settled_periods WHERE period_key = $periodKey', {
        periodKey,
      }),
    );
  }

  /** Pays the top of every period that has ended; running it twice pays nobody twice. */
  settleDuePeriods(currentKey: string, tiers: readonly RewardTier[], now: number): string[] {
    const due = this.all<{ period_key: string }>(
      `SELECT DISTINCT period_key FROM period_totals
       WHERE period_key < $currentKey
         AND period_key NOT IN (SELECT period_key FROM settled_periods)
       ORDER BY period_key`,
      { currentKey },
    ).map(({ period_key }) => period_key);

    for (const periodKey of due) {
      this.transaction(() => {
        const winners = this.all<{ player_id: string; points: number }>(
          `SELECT player_id, points FROM period_totals WHERE period_key = $periodKey
           ORDER BY points DESC, reached_at ASC, player_id ASC LIMIT $limit`,
          { periodKey, limit: lastPaidRank(tiers) },
        );
        winners.forEach((winner, index) => {
          const tickets = ticketsForRank(index + 1, tiers);
          if (tickets > 0) {
            this.run(
              `INSERT OR IGNORE INTO rewards (id, player_id, period_key, rank, points, tickets, created_at)
               VALUES ($id, $playerId, $periodKey, $rank, $points, $tickets, $now)`,
              {
                id: randomToken(12),
                playerId: winner.player_id,
                periodKey,
                rank: index + 1,
                points: winner.points,
                tickets,
                now,
              },
            );
          }
        });
        this.run(
          'INSERT OR IGNORE INTO settled_periods (period_key, settled_at) VALUES ($periodKey, $now)',
          { periodKey, now },
        );
      });
    }
    return due;
  }

  pendingRewards(playerId: string): Reward[] {
    return this.all<{ id: string; period_key: string; rank: number; points: number; tickets: number }>(
      `SELECT id, period_key, rank, points, tickets FROM rewards
       WHERE player_id = $playerId AND claimed_at IS NULL ORDER BY period_key`,
      { playerId },
    ).map((row) => ({
      id: row.id,
      periodKey: row.period_key,
      rank: row.rank,
      points: row.points,
      tickets: row.tickets,
    }));
  }

  /** True when the reward is the player's; claiming again is harmless. */
  claimReward(playerId: string, rewardId: string, now: number): boolean {
    this.run(
      `UPDATE rewards SET claimed_at = $now
       WHERE id = $rewardId AND player_id = $playerId AND claimed_at IS NULL`,
      { rewardId, playerId, now },
    );
    return Boolean(
      this.get('SELECT 1 AS owned FROM rewards WHERE id = $rewardId AND player_id = $playerId', {
        rewardId,
        playerId,
      }),
    );
  }

  // Housekeeping

  purgeExpired(now: number, oldestKeptPeriodKey: string): void {
    this.run('DELETE FROM oauth_states WHERE expires_at <= $now', { now });
    this.run('DELETE FROM login_codes WHERE expires_at <= $now', { now });
    this.run('DELETE FROM period_puzzle_points WHERE period_key < $oldestKeptPeriodKey', {
      oldestKeptPeriodKey,
    });
  }

  recordDeletionRequest(code: string, now: number): void {
    this.run('INSERT INTO deletion_requests (code, created_at) VALUES ($code, $now)', { code, now });
  }

  hasDeletionRequest(code: string): boolean {
    return Boolean(
      this.get('SELECT 1 AS found FROM deletion_requests WHERE code = $code', { code }),
    );
  }
}
