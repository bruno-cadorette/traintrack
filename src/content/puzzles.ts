import type { PuzzleDefinition } from '../game/types';
import { validatePuzzleDefinition } from '../game/rules';
import { CAMPAIGN_LEVELS } from './campaignLevels';
import { getGeneratedDailyPuzzleById } from './daily';
import { generateRandomPuzzle } from './generator';

// Fixed seeds keep generated campaign boards stable across launches.
const GENERATED_CAMPAIGN_PUZZLES = CAMPAIGN_LEVELS.map(
  ({ id, rows, columns, difficulty, seed }) => ({
    ...generateRandomPuzzle({
      id,
      rows,
      columns,
      seed,
    }),
    difficulty,
  }),
);

export const PUZZLES: readonly PuzzleDefinition[] = GENERATED_CAMPAIGN_PUZZLES;

const puzzleById = new Map(PUZZLES.map((puzzle) => [puzzle.id, puzzle]));

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return puzzleById.get(id) ?? getGeneratedDailyPuzzleById(id);
}

export function validatePuzzleCatalog(
  puzzles: readonly PuzzleDefinition[] = PUZZLES,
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

export const CATALOG_VALIDATION = validatePuzzleCatalog();
