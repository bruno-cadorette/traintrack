export type CampaignLevel = {
  id: string;
  rows: number;
  columns: number;
  difficulty: 'Facile' | 'Moyen' | 'Difficile';
  seed: number;
};

export const CAMPAIGN_ZONE_COUNT = 5;
export const CAMPAIGN_LEVELS_PER_ZONE = 50;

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

// Each zone ramps its grid size up by two steps, then the next zone restarts one
// step above where the previous one started (3→5, 4→6, … 7→9).
export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = Array.from(
  { length: CAMPAIGN_ZONE_COUNT * CAMPAIGN_LEVELS_PER_ZONE },
  (_, index) => {
    const zone = Math.floor(index / CAMPAIGN_LEVELS_PER_ZONE);
    const step = index % CAMPAIGN_LEVELS_PER_ZONE;
    const size = Math.min(
      9,
      3 + zone + Math.floor((step * 3) / CAMPAIGN_LEVELS_PER_ZONE),
    );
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
