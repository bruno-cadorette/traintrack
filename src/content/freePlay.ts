import { Terrain, TERRAINS, PuzzleDefinition } from '../game/types';
import type { ProgressDocument } from '../storage/progressStorage';
import {
  GeneratedPuzzle,
  generateSolvablePuzzle,
  MIN_BRIDGE_BOARD_SIZE,
  TerrainOptions,
} from './generator';
import { difficultyLabel } from './solver';

/**
 * Free play: endless boards the player sets up. Every setting and the seed
 * live in the puzzle id, `free-6x6-ts-k3f9a2`, so a board is rebuilt from its
 * id alone and nothing but the id is ever saved.
 */
export type FreePlaySettings = {
  size: number;
  terrains: readonly Terrain[];
};

export type FreePlayPuzzle = FreePlaySettings & {
  seed: string;
};

export const FREE_PLAY_SIZES = [4, 5, 6, 7, 8, 9] as const;
export const DEFAULT_FREE_PLAY_SETTINGS: FreePlaySettings = { size: 6, terrains: ['obstacle'] };

/** Small boards are over in seconds, so only boards this big or larger pay tickets. */
export const FREE_PLAY_REWARD_MIN_SIZE = 6;

const TERRAIN_FLAGS: Record<Terrain, string> = {
  obstacle: 't',
  station: 's',
  ice: 'i',
  bridge: 'b',
};
const NO_TERRAIN_FLAG = 'n';
const FREE_PUZZLE_ID = /^free-(\d)x(\d)-([a-z]+)-([a-z0-9]{1,12})$/;
const CACHE_LIMIT = 16;

const freePuzzleCache = new Map<string, PuzzleDefinition>();

export function isFreePlaySize(size: number): boolean {
  return (FREE_PLAY_SIZES as readonly number[]).includes(size);
}

export function canHaveTerrain(size: number, terrain: Terrain): boolean {
  return terrain !== 'bridge' || size >= MIN_BRIDGE_BOARD_SIZE;
}

/** Keeps the grounds the board can hold, in their fixed order. */
export function normalizeTerrains(size: number, terrains: readonly Terrain[]): Terrain[] {
  return TERRAINS.filter((terrain) => terrains.includes(terrain) && canHaveTerrain(size, terrain));
}

export function getFreePuzzleId(settings: FreePlaySettings, seed: string): string {
  if (!isFreePlaySize(settings.size)) {
    throw new RangeError(`Taille de voyage libre invalide : ${settings.size}`);
  }
  if (!/^[a-z0-9]{1,12}$/.test(seed)) {
    throw new Error(`Seed de voyage libre invalide : ${seed}`);
  }
  const flags =
    normalizeTerrains(settings.size, settings.terrains)
      .map((terrain) => TERRAIN_FLAGS[terrain])
      .join('') || NO_TERRAIN_FLAG;
  return `free-${settings.size}x${settings.size}-${flags}-${seed}`;
}

/** Settings and seed of a free play id, or undefined for any other id. */
export function parseFreePuzzleId(puzzleId: string): FreePlayPuzzle | undefined {
  const match = FREE_PUZZLE_ID.exec(puzzleId);
  if (!match) {
    return undefined;
  }
  const size = Number(match[1]);
  const flags = match[3]!;
  if (Number(match[2]) !== size || !isFreePlaySize(size)) {
    return undefined;
  }
  const terrains =
    flags === NO_TERRAIN_FLAG
      ? []
      : TERRAINS.filter((terrain) => flags.includes(TERRAIN_FLAGS[terrain]));
  // Only the one spelling getFreePuzzleId writes is accepted.
  if (flags !== NO_TERRAIN_FLAG && getFreePuzzleId({ size, terrains }, match[4]!) !== puzzleId) {
    return undefined;
  }
  return { size, terrains, seed: match[4]! };
}

export function isFreePuzzleId(puzzleId: string): boolean {
  return parseFreePuzzleId(puzzleId) !== undefined;
}

/** A fresh seed for the next board. */
export function newFreePlaySeed(random: () => number = Math.random): string {
  return Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0');
}

export function newFreePuzzleId(settings: FreePlaySettings, random?: () => number): string {
  return getFreePuzzleId(settings, newFreePlaySeed(random));
}

/** How much of each ground a free board gets, scaled like the campaign zones. */
export function freePlayTerrainOptions(size: number, terrains: readonly Terrain[]): TerrainOptions {
  const options: TerrainOptions = {};
  for (const terrain of normalizeTerrains(size, terrains)) {
    if (terrain === 'obstacle') {
      options.obstacleShare = 0.35;
    } else if (terrain === 'station') {
      options.stations = 1 + Math.floor((size * 2) / 7);
    } else if (terrain === 'ice') {
      options.ice = 2 + Math.floor(size / 4);
    } else {
      options.bridge = true;
    }
  }
  return options;
}

export function generateFreePuzzleWithRoute(puzzleId: string): GeneratedPuzzle | undefined {
  const parsed = parseFreePuzzleId(puzzleId);
  if (!parsed) {
    return undefined;
  }
  const { size, terrains } = parsed;
  const generated = generateSolvablePuzzle({
    id: puzzleId,
    rows: size,
    columns: size,
    seed: puzzleId,
    terrain: freePlayTerrainOptions(size, terrains),
  });
  const difficulty = difficultyLabel(generated.puzzle.level ?? 3);
  return { ...generated, puzzle: { ...generated.puzzle, difficulty } };
}

export function getGeneratedFreePuzzleById(puzzleId: string): PuzzleDefinition | undefined {
  const cached = freePuzzleCache.get(puzzleId);
  if (cached) {
    return cached;
  }
  const puzzle = generateFreePuzzleWithRoute(puzzleId)?.puzzle;
  if (puzzle) {
    // Endless play would otherwise keep every board ever played in memory.
    if (freePuzzleCache.size >= CACHE_LIMIT) {
      freePuzzleCache.delete(freePuzzleCache.keys().next().value!);
    }
    freePuzzleCache.set(puzzleId, puzzle);
  }
  return puzzle;
}

/**
 * The ground whose campaign zone lends a free board its look, picked from the
 * seed among the board's grounds so the scenery changes from trip to trip.
 */
export function freePlayScenery({ seed, terrains }: FreePlayPuzzle): Terrain | null {
  if (terrains.length === 0) {
    return null;
  }
  const hash = Array.from(seed).reduce((sum, character) => sum + character.charCodeAt(0), 0);
  return terrains[hash % terrains.length]!;
}

/** True once the board was solved: solving it again does not count. */
export function isFreeBoardSolved(
  progress: Pick<ProgressDocument, 'freeLastSolvedId' | 'freeSolvedIds'>,
  puzzleId: string,
): boolean {
  return progress.freeLastSolvedId === puzzleId || progress.freeSolvedIds.includes(puzzleId);
}

/** Key of the per-size solve counts kept in the progress, `6x6`. */
export function freePlaySizeKey(size: number): string {
  return `${size}x${size}`;
}

/** Solves that paid tickets: the ones on boards of the reward size or larger. */
export function countRewardedFreeSolves(freeSolves: Readonly<Record<string, number>>): number {
  return Object.entries(freeSolves).reduce((sum, [key, count]) => {
    const size = Number(key.split('x')[0]);
    return size >= FREE_PLAY_REWARD_MIN_SIZE ? sum + count : sum;
  }, 0);
}
