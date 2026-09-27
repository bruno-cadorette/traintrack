/**
 * The ranking runs in back-to-back 24-hour periods named after the day they
 * start, such as "2026-09-27". Points always land in the period the server is
 * in when it receives them, so a closed period never changes.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export type RewardTier = {
  /** Last rank paid this amount; ranks above the previous tier's up to here. */
  maxRank: number;
  tickets: number;
};

export type PeriodBounds = {
  key: string;
  startsAt: number;
  endsAt: number;
};

export function periodKeyAt(nowMs: number, offsetMinutes: number): string {
  return new Date(nowMs + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

export function periodBounds(key: string, offsetMinutes: number): PeriodBounds {
  const startsAt = Date.parse(`${key}T00:00:00.000Z`) - offsetMinutes * 60_000;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || Number.isNaN(startsAt)) {
    throw new Error(`Période invalide : ${key}`);
  }
  return { key, startsAt, endsAt: startsAt + DAY_MS };
}

export function currentPeriod(nowMs: number, offsetMinutes: number): PeriodBounds {
  return periodBounds(periodKeyAt(nowMs, offsetMinutes), offsetMinutes);
}

export function previousPeriod(nowMs: number, offsetMinutes: number): PeriodBounds {
  return periodBounds(periodKeyAt(nowMs - DAY_MS, offsetMinutes), offsetMinutes);
}

/** "1:300,2:200,10:80" → paid ranks, best first. */
export function parseRewardTiers(text: string): RewardTier[] {
  const tiers = text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [rank, tickets] = part.split(':').map(Number);
      if (!Number.isInteger(rank) || !Number.isInteger(tickets) || rank! < 1 || tickets! < 1) {
        throw new Error(`Palier de récompense invalide : ${part}`);
      }
      return { maxRank: rank!, tickets: tickets! };
    })
    .sort((a, b) => a.maxRank - b.maxRank);
  if (new Set(tiers.map(({ maxRank }) => maxRank)).size !== tiers.length) {
    throw new Error('Deux paliers de récompense visent le même rang.');
  }
  return tiers;
}

export function ticketsForRank(rank: number, tiers: readonly RewardTier[]): number {
  return tiers.find(({ maxRank }) => rank <= maxRank)?.tickets ?? 0;
}

export function lastPaidRank(tiers: readonly RewardTier[]): number {
  return tiers.at(-1)?.maxRank ?? 0;
}
