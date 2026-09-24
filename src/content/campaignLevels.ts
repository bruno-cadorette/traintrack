export type CampaignLevel = {
  id: string;
  rows: number;
  columns: number;
  difficulty: 'Facile' | 'Moyen' | 'Difficile';
  forcedCheckpointCount: number;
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

export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = Array.from(
  { length: 50 },
  (_, index) => {
    const size = Math.min(9, 3 + Math.floor(index / 7));
    const variation = SIZE_VARIATIONS[index % SIZE_VARIATIONS.length]!;
    const rows = Math.min(9, size + variation[0]);
    const columns = Math.min(9, size + variation[1]);
    const maxDimension = Math.max(rows, columns);
    // The extra checkpoint keeps the largest generated boards uniquely solvable.
    const forcedCheckpointCount = Math.max(
      0,
      2 * (maxDimension - 3) + (maxDimension === 9 ? 1 : 0),
    );

    return {
      id: `campaign-${String(index + 1).padStart(2, '0')}`,
      rows,
      columns,
      difficulty:
        maxDimension <= 4 ? 'Facile' : maxDimension <= 6 ? 'Moyen' : 'Difficile',
      forcedCheckpointCount,
      seed: 0x54520000 + index,
    };
  },
);
