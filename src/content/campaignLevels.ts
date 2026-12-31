import type { DeductionLevel, Terrain } from '../game/types';
import type { TerrainOptions } from './generator';

export type CampaignLevel = {
  id: string;
  rows: number;
  columns: number;
  difficulty: 'Facile' | 'Moyen' | 'Difficile';
  seed: number | string;
  terrain?: TerrainOptions;
  /** The zone's last stop: a larger, hand-picked board mixing every ground met so far. */
  finale?: boolean;
  /**
   * Hardest reasoning the level may ask for: imposed rails are added until it
   * is solved without more. Each zone starts easy and ends hard.
   */
  maxLevel: DeductionLevel;
  /** Reasoning the level really needs once those rails are laid (CAMPAIGN_RATINGS). */
  level: DeductionLevel;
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

/** The special ground each zone brings, in map order: the meadow keeps the plain rules. */
export const ZONE_TERRAINS: readonly (Terrain | null)[] = [
  null,
  'obstacle',
  'station',
  'ice',
  'bridge',
];

function terrainForZone(zone: number, rows: number, columns: number): TerrainOptions | undefined {
  const size = Math.max(rows, columns);
  switch (ZONE_TERRAINS[zone]) {
    case 'obstacle':
      return { obstacleShare: 0.4 };
    case 'station':
      return { stations: 1 + Math.floor((rows + columns) / 7) };
    case 'ice':
      return { ice: 2 + Math.floor(size / 4) };
    case 'bridge':
      return { bridge: true };
    default:
      return undefined;
  }
}

/**
 * One finale per zone, in map order. Seeds were picked for long, winding
 * routes, and for a single solution wherever the solver can check it (up to 7 × 7).
 */
const ZONE_FINALES: readonly { size: number; seed: string; terrain: TerrainOptions }[] = [
  { size: 6, seed: 'boss-0-8', terrain: {} },
  { size: 7, seed: 'boss-1-20', terrain: { obstacleShare: 0.4 } },
  { size: 7, seed: 'boss-2-17', terrain: { obstacleShare: 0.3, stations: 2 } },
  { size: 8, seed: 'boss-3-20', terrain: { obstacleShare: 0.25, stations: 2, ice: 3 } },
  {
    size: 9,
    seed: 'boss-4-10',
    terrain: { obstacleShare: 0.2, stations: 2, ice: 2, bridge: true },
  },
];

/**
 * The level of reasoning each campaign level needs, in order, as computed by
 * the solver (see tests/content/campaignRatings.test.ts, which checks it and
 * prints the new value when the campaign changes). Kept here so the map can
 * show every level's difficulty without generating the boards.
 */
export const CAMPAIGN_RATINGS =
  '11111111111111111111212111111121113211311112232122' +
  '11111111111111111222222122221212121222212313111221' +
  '11111111111111111212112222111211221121123123222332' +
  '11111111111111111111121121122111113333313213333122' +
  '11111111111111111222222211221212133233333333331132';

/** First third of a zone: easy; second third: up to medium; then up to hard. */
export function campaignMaxLevel(step: number, finale: boolean): DeductionLevel {
  if (finale) {
    return 3;
  }
  const third = Math.floor((step * 3) / (CAMPAIGN_LEVELS_PER_ZONE - 1));
  return Math.min(3, 1 + third) as DeductionLevel;
}

function ratedLevel(index: number, maxLevel: DeductionLevel): DeductionLevel {
  const rating = Number(CAMPAIGN_RATINGS[index]);
  return rating >= 1 && rating <= maxLevel ? (rating as DeductionLevel) : maxLevel;
}

export function difficultyForLevel(level: DeductionLevel): CampaignLevel['difficulty'] {
  return level === 1 ? 'Facile' : level === 2 ? 'Moyen' : 'Difficile';
}

// Bump this base to regenerate the campaign with a new deterministic route set.
const CAMPAIGN_SEED_BASE = 0x54520200;

// Each zone ramps its grid size up by two steps, then the next zone restarts one
// step above where the previous one started (3→5, 4→6, … 7→9).
export const CAMPAIGN_LEVELS: readonly CampaignLevel[] = Array.from(
  { length: CAMPAIGN_ZONE_COUNT * CAMPAIGN_LEVELS_PER_ZONE },
  (_, index) => {
    const zone = Math.floor(index / CAMPAIGN_LEVELS_PER_ZONE);
    const step = index % CAMPAIGN_LEVELS_PER_ZONE;
    const finale = ZONE_FINALES[zone];
    if (step === CAMPAIGN_LEVELS_PER_ZONE - 1 && finale) {
      const maxLevel = campaignMaxLevel(step, true);
      const level = ratedLevel(index, maxLevel);
      return {
        id: `campaign-${String(index + 1).padStart(2, '0')}`,
        rows: finale.size,
        columns: finale.size,
        difficulty: difficultyForLevel(level),
        seed: finale.seed,
        terrain: finale.terrain,
        finale: true,
        maxLevel,
        level,
      };
    }
    const size = Math.min(
      9,
      3 + zone + Math.floor((step * 3) / CAMPAIGN_LEVELS_PER_ZONE),
    );
    const variation = SIZE_VARIATIONS[index % SIZE_VARIATIONS.length]!;
    const rows = Math.min(9, size + variation[0]);
    const columns = Math.min(9, size + variation[1]);
    const terrain = terrainForZone(zone, rows, columns);
    const maxLevel = campaignMaxLevel(step, false);
    const level = ratedLevel(index, maxLevel);

    return {
      id: `campaign-${String(index + 1).padStart(2, '0')}`,
      rows,
      columns,
      difficulty: difficultyForLevel(level),
      seed: CAMPAIGN_SEED_BASE + index,
      ...(terrain ? { terrain } : {}),
      maxLevel,
      level,
    };
  },
);
