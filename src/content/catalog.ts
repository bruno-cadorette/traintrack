import { CAMPAIGN_PUZZLE_IDS } from './campaign';
import { DAILY_PUZZLE_IDS } from './daily';
import { getPuzzleById, validatePuzzleCatalog } from './puzzles';
import { countPuzzleSolutions } from './solutionValidator';

export function validateContentCatalog(): { valid: boolean; errors: string[] } {
  const errors = [...validatePuzzleCatalog().errors];
  for (const puzzleId of new Set([...CAMPAIGN_PUZZLE_IDS, ...DAILY_PUZZLE_IDS])) {
    const puzzle = getPuzzleById(puzzleId);
    if (puzzle && countPuzzleSolutions(puzzle) !== 1) {
      errors.push(`Le puzzle ${puzzleId} n’a pas une solution unique.`);
    }
  }
  const campaignIds = new Set<string>();
  for (const id of CAMPAIGN_PUZZLE_IDS) {
    if (campaignIds.has(id)) {
      errors.push(`Identifiant de campagne dupliqué : ${id}`);
    }
    campaignIds.add(id);
    if (!getPuzzleById(id)) {
      errors.push(`Puzzle de campagne inconnu : ${id}`);
    }
  }

  const dailyIds = new Set<string>();
  for (const id of DAILY_PUZZLE_IDS) {
    if (dailyIds.has(id)) {
      errors.push(`Identifiant quotidien dupliqué : ${id}`);
    }
    dailyIds.add(id);
    if (!getPuzzleById(id)) {
      errors.push(`Puzzle quotidien inconnu : ${id}`);
    }
  }

  if ((CAMPAIGN_PUZZLE_IDS as readonly string[]).length === 0) {
    errors.push('La campagne ne contient aucun puzzle.');
  }
  if ((DAILY_PUZZLE_IDS as readonly string[]).length === 0) {
    errors.push('Le cycle quotidien ne contient aucun puzzle.');
  }

  return { valid: errors.length === 0, errors };
}

export const CONTENT_VALIDATION = validateContentCatalog();
