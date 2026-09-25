import { CAMPAIGN_PUZZLE_IDS } from './campaign';
import {
  DAILY_PUZZLE_VALIDATION_DATES,
  getDailyPuzzle,
} from './daily';
import {
  getPuzzleById,
  LEGACY_DAILY_PUZZLE_IDS,
  validatePuzzleCatalog,
} from './puzzles';
import { countPuzzleSolutions } from './solutionValidator';

export function validateContentCatalog(): { valid: boolean; errors: string[] } {
  const errors = [...validatePuzzleCatalog().errors];
  const campaignIds = new Set<string>();
  for (const id of CAMPAIGN_PUZZLE_IDS) {
    if (campaignIds.has(id)) {
      errors.push(`Identifiant de campagne dupliqué : ${id}`);
    }
    campaignIds.add(id);
    const puzzle = getPuzzleById(id);
    if (!puzzle) {
      errors.push(`Puzzle de campagne inconnu : ${id}`);
    } else {
      const forcedCells = puzzle.forcedCells ?? [];
      const endpointCellsMatch = [puzzle.entry, puzzle.exit].every((endpoint) =>
        forcedCells.some(
          (forcedCell) =>
            forcedCell.position.row === endpoint.position.row &&
            forcedCell.position.column === endpoint.position.column &&
            forcedCell.connections.includes(endpoint.side),
        ),
      );
      if (forcedCells.length !== 2 || !endpointCellsMatch) {
        errors.push(
          `Le puzzle de campagne ${id} doit imposer uniquement son entrée et sa sortie.`,
        );
      }
    }
  }

  const dailyIds = new Set<string>();
  for (const id of LEGACY_DAILY_PUZZLE_IDS) {
    if (dailyIds.has(id)) {
      errors.push(`Identifiant quotidien dupliqué : ${id}`);
    }
    dailyIds.add(id);
    const puzzle = getPuzzleById(id);
    if (!puzzle) {
      errors.push(`Puzzle quotidien inconnu : ${id}`);
    } else if (countPuzzleSolutions(puzzle) !== 1) {
      errors.push(`Le puzzle ${id} n’a pas une solution unique.`);
    }
  }

  const dailyValidationIds = new Set<string>();
  for (const date of DAILY_PUZZLE_VALIDATION_DATES) {
    const puzzle = getDailyPuzzle(date);
    if (dailyValidationIds.has(puzzle.id)) {
      errors.push(`Identifiant quotidien dupliqué : ${puzzle.id}`);
    }
    dailyValidationIds.add(puzzle.id);
    if (countPuzzleSolutions(puzzle) !== 1) {
      errors.push(`Le puzzle ${puzzle.id} n’a pas une solution unique.`);
    }
  }

  if (CAMPAIGN_PUZZLE_IDS.length === 0) {
    errors.push('La campagne ne contient aucun puzzle.');
  }

  return { valid: errors.length === 0, errors };
}

export const CONTENT_VALIDATION = validateContentCatalog();
