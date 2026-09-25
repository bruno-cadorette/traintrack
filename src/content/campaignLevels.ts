export type CampaignLevel = {
  id: string;
  rows: number;
  columns: number;
  difficulty: 'Facile' | 'Moyen' | 'Difficile';
  seed: number;
};

const SIZE_VARIATIONS = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [0, 1],
  [1, 0],
  [1, 1],
] as const;

// Bump this base to regenerate the campaign with a new deterministic route set.
const CAMPAIGN_SEED_BASE = 0x54520200;

export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = Array.from(
  { length: 50 },
  (_, index) => {
    const size = Math.min(9, 3 + Math.floor(index / 7));
    const variation = SIZE_VARIATIONS[index % SIZE_VARIATIONS.length]!;
    const rows = Math.min(9, size + variation[0]);
    const columns = Math.min(9, size + variation[1]);
    const maxDimension = Math.max(rows, columns);

    return {
      id: `campaign-${String(index + 1).padStart(2, '0')}`,
      rows,
      columns,
      difficulty:
        maxDimension <= 4 ? 'Facile' : maxDimension <= 6 ? 'Moyen' : 'Difficile',
      seed: CAMPAIGN_SEED_BASE + index,
    };
  },
);
