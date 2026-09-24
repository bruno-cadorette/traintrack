import {
  Direction,
  ForcedCell,
  PuzzleDefinition,
  RailConnections,
} from '../game/types';
import { validatePuzzleDefinition } from '../game/rules';
import { CAMPAIGN_LEVELS } from './campaignLevels';
import { generateRandomPuzzle } from './generator';

const rail = (...connections: [Direction, Direction]): RailConnections =>
  connections;

const DAILY_PUZZLES: readonly PuzzleDefinition[] = [
  {
    id: 'yard-01',
    difficulty: 'Facile',
    rows: 3,
    columns: 3,
    rowClues: [3, 0, 0],
    columnClues: [1, 1, 1],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 0, column: 2 }, side: 'east' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'switch-02',
    difficulty: 'Facile',
    rows: 3,
    columns: 4,
    rowClues: [1, 3, 1],
    columnClues: [2, 1, 2, 0],
    entry: { position: { row: 0, column: 0 }, side: 'north' },
    exit: { position: { row: 2, column: 2 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('north', 'south') },
      { position: { row: 2, column: 2 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'bridge-03',
    difficulty: 'Moyen',
    rows: 4,
    columns: 4,
    rowClues: [2, 2, 2, 1],
    columnClues: [1, 2, 2, 2],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 3, column: 3 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('west', 'east') },
    ],
  },
];

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

// Fixed seeds keep generated campaign boards stable across launches.
const GENERATED_CAMPAIGN_PUZZLES = CAMPAIGN_LEVELS.map(
  ({ id, rows, columns, difficulty, forcedCheckpointCount, seed }) => ({
    ...generateRandomPuzzle({
      id,
      rows,
      columns,
      forcedCheckpointCount,
      random: seededRandom(seed),
    }),
    difficulty,
  }),
);

export const PUZZLES: readonly PuzzleDefinition[] = [
  ...DAILY_PUZZLES,
  ...GENERATED_CAMPAIGN_PUZZLES,
];

const puzzleById = new Map(PUZZLES.map((puzzle) => [puzzle.id, puzzle]));

export function getPuzzleById(id: string): PuzzleDefinition | undefined {
  return puzzleById.get(id);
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

export function getForcedCells(puzzle: PuzzleDefinition): readonly ForcedCell[] {
  return puzzle.forcedCells ?? [];
}
