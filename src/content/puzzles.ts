import type { PuzzleDefinition } from '../game/types';
import { validatePuzzleDefinition } from '../game/rules';
import { CAMPAIGN_LEVELS } from './campaignLevels';
import { getGeneratedDailyPuzzleById } from './daily';
import { getGeneratedWeeklyPuzzleById } from './weekly';
import { getGeneratedFreePuzzleById } from './freePlay';
import { getGeneratedHellPuzzleById } from './hell';
import { generateRandomPuzzle } from './generator';
import { difficultyLabel, makeSolvable } from './solver';

// Fixed seeds keep generated campaign boards stable across launches. Boards are
// generated on first use so opening the app (or the campaign map) stays instant.
const campaignLevelById = new Map(CAMPAIGN_LEVELS.map((level) => [level.id, level]));
const generatedCampaignPuzzles = new Map<string, PuzzleDefinition>();

function getCampaignPuzzle(id: string): PuzzleDefinition | undefined {
  const cached = generatedCampaignPuzzles.get(id);
  if (cached) {
    return cached;
  }
  const level = campaignLevelById.get(id);
  if (!level) {
    return undefined;
  }
  // The route stays the seed's own; imposed rails keep the level within its
  // zone's difficulty and leave it a single solution.
  const solvable = makeSolvable(
    generateRandomPuzzle({
      id,
      rows: level.rows,
      columns: level.columns,
      seed: level.seed,
      ...(level.terrain ? { terrain: level.terrain } : {}),
    }),
    { maxLevel: level.maxLevel, seed: level.seed },
  );
  const puzzle = { ...solvable, difficulty: difficultyLabel(solvable.level) };
  generatedCampaignPuzzles.set(id, puzzle);
  return puzzle;
}

export function getCampaignPuzzles(): PuzzleDefinition[] {
  return CAMPAIGN_LEVELS.flatMap(({ id }) => {
    const puzzle = getCampaignPuzzle(id);
    return puzzle ? [puzzle] : [];
  });
}

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return (
    getCampaignPuzzle(id) ??
    getGeneratedDailyPuzzleById(id) ??
    getGeneratedWeeklyPuzzleById(id) ??
    getGeneratedFreePuzzleById(id) ??
    getGeneratedHellPuzzleById(id)
  );
}

export function validatePuzzleCatalog(
  puzzles: readonly PuzzleDefinition[] = getCampaignPuzzles(),
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (puzzles.length === 0) {
    errors.push('Le catalogue de puzzles est vide.');
  }
  const ids = new Set<string>();
  for (const puzzle of puzzles) {
    if (ids.has(puzzle.id)) {
      errors.push(`Identifiant de puzzle dupliqué : ${puzzle.id}`);
    }
    ids.add(puzzle.id);
    errors.push(...validatePuzzleDefinition(puzzle).errors);
  }
  return { valid: errors.length === 0, errors };
}

