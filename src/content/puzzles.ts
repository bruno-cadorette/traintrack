import {
  Direction,
  ForcedCell,
  PuzzleDefinition,
  RailConnections,
} from '../game/types';
import { validatePuzzleDefinition } from '../game/rules';

const rail = (...connections: [Direction, Direction]): RailConnections =>
  connections;

export const PUZZLES: readonly PuzzleDefinition[] = [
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
  {
    id: 'station-04',
    difficulty: 'Facile',
    rows: 4,
    columns: 3,
    rowClues: [1, 1, 1, 1],
    columnClues: [0, 4, 0],
    entry: { position: { row: 0, column: 1 }, side: 'north' },
    exit: { position: { row: 3, column: 1 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 1 }, connections: rail('north', 'south') },
      { position: { row: 3, column: 1 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'yard-05',
    difficulty: 'Facile',
    rows: 5,
    columns: 5,
    rowClues: [0, 5, 0, 0, 0],
    columnClues: [1, 1, 1, 1, 1],
    entry: { position: { row: 1, column: 0 }, side: 'west' },
    exit: { position: { row: 1, column: 4 }, side: 'east' },
    forcedCells: [
      { position: { row: 1, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'yard-06',
    difficulty: 'Facile',
    rows: 5,
    columns: 6,
    rowClues: [0, 0, 6, 0, 0],
    columnClues: [1, 1, 1, 1, 1, 1],
    entry: { position: { row: 2, column: 0 }, side: 'west' },
    exit: { position: { row: 2, column: 5 }, side: 'east' },
    forcedCells: [
      { position: { row: 2, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'yard-07',
    difficulty: 'Facile',
    rows: 6,
    columns: 7,
    rowClues: [0, 0, 0, 0, 7, 0],
    columnClues: [1, 1, 1, 1, 1, 1, 1],
    entry: { position: { row: 4, column: 0 }, side: 'west' },
    exit: { position: { row: 4, column: 6 }, side: 'east' },
    forcedCells: [
      { position: { row: 4, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'yard-08',
    difficulty: 'Facile',
    rows: 7,
    columns: 5,
    rowClues: [0, 0, 0, 0, 0, 5, 0],
    columnClues: [1, 1, 1, 1, 1],
    entry: { position: { row: 5, column: 0 }, side: 'west' },
    exit: { position: { row: 5, column: 4 }, side: 'east' },
    forcedCells: [
      { position: { row: 5, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'yard-09',
    difficulty: 'Facile',
    rows: 7,
    columns: 7,
    rowClues: [0, 7, 0, 0, 0, 0, 0],
    columnClues: [1, 1, 1, 1, 1, 1, 1],
    entry: { position: { row: 1, column: 0 }, side: 'west' },
    exit: { position: { row: 1, column: 6 }, side: 'east' },
    forcedCells: [
      { position: { row: 1, column: 0 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'station-05',
    difficulty: 'Facile',
    rows: 5,
    columns: 5,
    rowClues: [1, 1, 1, 1, 1],
    columnClues: [0, 0, 5, 0, 0],
    entry: { position: { row: 0, column: 2 }, side: 'north' },
    exit: { position: { row: 4, column: 2 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 2 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'station-06',
    difficulty: 'Facile',
    rows: 6,
    columns: 6,
    rowClues: [1, 1, 1, 1, 1, 1],
    columnClues: [0, 6, 0, 0, 0, 0],
    entry: { position: { row: 0, column: 1 }, side: 'north' },
    exit: { position: { row: 5, column: 1 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 1 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'station-07',
    difficulty: 'Facile',
    rows: 7,
    columns: 7,
    rowClues: [1, 1, 1, 1, 1, 1, 1],
    columnClues: [0, 0, 0, 0, 0, 7, 0],
    entry: { position: { row: 0, column: 5 }, side: 'north' },
    exit: { position: { row: 6, column: 5 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 5 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'station-08',
    difficulty: 'Facile',
    rows: 5,
    columns: 7,
    rowClues: [1, 1, 1, 1, 1],
    columnClues: [0, 0, 0, 5, 0, 0, 0],
    entry: { position: { row: 0, column: 3 }, side: 'north' },
    exit: { position: { row: 4, column: 3 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 3 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'station-09',
    difficulty: 'Facile',
    rows: 7,
    columns: 6,
    rowClues: [1, 1, 1, 1, 1, 1, 1],
    columnClues: [0, 0, 7, 0, 0, 0],
    entry: { position: { row: 0, column: 2 }, side: 'north' },
    exit: { position: { row: 6, column: 2 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 2 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'switch-05',
    difficulty: 'Moyen',
    rows: 5,
    columns: 5,
    rowClues: [3, 1, 2, 1, 1],
    columnClues: [1, 1, 3, 3, 0],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 4, column: 3 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('west', 'east') },
      { position: { row: 0, column: 2 }, connections: rail('west', 'south') },
      { position: { row: 2, column: 2 }, connections: rail('north', 'east') },
      { position: { row: 2, column: 3 }, connections: rail('west', 'south') },
      { position: { row: 4, column: 3 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'switch-06',
    difficulty: 'Moyen',
    rows: 6,
    columns: 6,
    rowClues: [4, 1, 3, 1, 1, 1],
    columnClues: [1, 1, 1, 3, 1, 4],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 5, column: 5 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('west', 'east') },
      { position: { row: 0, column: 3 }, connections: rail('west', 'south') },
      { position: { row: 2, column: 3 }, connections: rail('north', 'east') },
      { position: { row: 2, column: 5 }, connections: rail('west', 'south') },
      { position: { row: 5, column: 5 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'bridge-05',
    difficulty: 'Moyen',
    rows: 6,
    columns: 6,
    rowClues: [1, 1, 4, 1, 3, 1],
    columnClues: [0, 3, 3, 2, 3, 0],
    entry: { position: { row: 0, column: 1 }, side: 'north' },
    exit: { position: { row: 5, column: 2 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 1 }, connections: rail('north', 'south') },
      { position: { row: 2, column: 1 }, connections: rail('north', 'east') },
      { position: { row: 2, column: 4 }, connections: rail('west', 'south') },
      { position: { row: 4, column: 4 }, connections: rail('north', 'west') },
      { position: { row: 4, column: 2 }, connections: rail('east', 'south') },
      { position: { row: 5, column: 2 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'bridge-06',
    difficulty: 'Moyen',
    rows: 7,
    columns: 7,
    rowClues: [5, 1, 3, 1, 1, 1, 1],
    columnClues: [1, 1, 1, 1, 3, 1, 5],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 6, column: 6 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('west', 'east') },
      { position: { row: 0, column: 4 }, connections: rail('west', 'south') },
      { position: { row: 2, column: 4 }, connections: rail('north', 'east') },
      { position: { row: 2, column: 6 }, connections: rail('west', 'south') },
      { position: { row: 6, column: 6 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'junction-01',
    difficulty: 'Difficile',
    rows: 6,
    columns: 7,
    rowClues: [1, 3, 1, 1, 6, 2],
    columnClues: [4, 2, 3, 1, 1, 2, 1],
    entry: { position: { row: 0, column: 2 }, side: 'north' },
    exit: { position: { row: 5, column: 6 }, side: 'east' },
    forcedCells: [
      { position: { row: 0, column: 2 }, connections: rail('north', 'south') },
      { position: { row: 1, column: 2 }, connections: rail('north', 'west') },
      { position: { row: 1, column: 0 }, connections: rail('east', 'south') },
      { position: { row: 4, column: 0 }, connections: rail('north', 'east') },
      { position: { row: 4, column: 5 }, connections: rail('west', 'south') },
      { position: { row: 5, column: 5 }, connections: rail('north', 'east') },
      { position: { row: 5, column: 6 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'junction-02',
    difficulty: 'Difficile',
    rows: 7,
    columns: 7,
    rowClues: [0, 4, 2, 4, 1, 3, 1],
    columnClues: [1, 1, 3, 3, 2, 5, 0],
    entry: { position: { row: 3, column: 0 }, side: 'west' },
    exit: { position: { row: 6, column: 3 }, side: 'south' },
    forcedCells: [
      { position: { row: 3, column: 0 }, connections: rail('west', 'east') },
      { position: { row: 3, column: 2 }, connections: rail('west', 'north') },
      { position: { row: 1, column: 2 }, connections: rail('south', 'east') },
      { position: { row: 1, column: 5 }, connections: rail('west', 'south') },
      { position: { row: 5, column: 5 }, connections: rail('north', 'west') },
      { position: { row: 5, column: 3 }, connections: rail('east', 'south') },
      { position: { row: 6, column: 3 }, connections: rail('north', 'south') },
    ],
  },
  // Generated with seeded random walks, then kept static to preserve campaign progress.
  {
    id: 'walk-01',
    difficulty: 'Moyen',
    rows: 5,
    columns: 5,
    rowClues: [3, 1, 1, 3, 1],
    columnClues: [2, 1, 4, 1, 1],
    entry: { position: { row: 4, column: 0 }, side: 'west' },
    exit: { position: { row: 0, column: 4 }, side: 'east' },
    forcedCells: [
      { position: { row: 4, column: 0 }, connections: rail('west', 'north') },
      { position: { row: 0, column: 4 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'walk-02',
    difficulty: 'Moyen',
    rows: 4,
    columns: 4,
    rowClues: [1, 1, 4, 2],
    columnClues: [2, 2, 1, 3],
    entry: { position: { row: 3, column: 1 }, side: 'south' },
    exit: { position: { row: 0, column: 3 }, side: 'east' },
    forcedCells: [
      { position: { row: 3, column: 1 }, connections: rail('south', 'west') },
      { position: { row: 0, column: 3 }, connections: rail('south', 'east') },
    ],
  },
  {
    id: 'walk-03',
    difficulty: 'Moyen',
    rows: 4,
    columns: 4,
    rowClues: [1, 2, 4, 2],
    columnClues: [4, 2, 1, 2],
    entry: { position: { row: 1, column: 3 }, side: 'east' },
    exit: { position: { row: 0, column: 0 }, side: 'north' },
    forcedCells: [
      { position: { row: 1, column: 3 }, connections: rail('east', 'south') },
      { position: { row: 0, column: 0 }, connections: rail('south', 'north') },
    ],
  },
  {
    id: 'walk-04',
    difficulty: 'Moyen',
    rows: 4,
    columns: 4,
    rowClues: [2, 2, 2, 2],
    columnClues: [1, 2, 3, 2],
    entry: { position: { row: 2, column: 3 }, side: 'east' },
    exit: { position: { row: 0, column: 0 }, side: 'west' },
    forcedCells: [
      { position: { row: 2, column: 3 }, connections: rail('east', 'south') },
      { position: { row: 0, column: 0 }, connections: rail('east', 'west') },
    ],
  },
  {
    id: 'walk-05',
    difficulty: 'Moyen',
    rows: 5,
    columns: 5,
    rowClues: [5, 4, 4, 3, 3],
    columnClues: [5, 5, 5, 3, 1],
    entry: { position: { row: 2, column: 0 }, side: 'west' },
    exit: { position: { row: 0, column: 4 }, side: 'east' },
    forcedCells: [
      { position: { row: 2, column: 0 }, connections: rail('west', 'east') },
      { position: { row: 0, column: 4 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'walk-06',
    difficulty: 'Moyen',
    rows: 5,
    columns: 5,
    rowClues: [3, 4, 3, 4, 1],
    columnClues: [2, 4, 2, 3, 4],
    entry: { position: { row: 0, column: 4 }, side: 'north' },
    exit: { position: { row: 4, column: 0 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 4 }, connections: rail('north', 'south') },
      { position: { row: 4, column: 0 }, connections: rail('north', 'south') },
    ],
  },
  {
    id: 'walk-07',
    difficulty: 'Difficile',
    rows: 5,
    columns: 5,
    rowClues: [5, 3, 1, 3, 2],
    columnClues: [1, 1, 4, 4, 4],
    entry: { position: { row: 3, column: 4 }, side: 'east' },
    exit: { position: { row: 0, column: 0 }, side: 'west' },
    forcedCells: [
      { position: { row: 3, column: 4 }, connections: rail('east', 'south') },
      { position: { row: 0, column: 0 }, connections: rail('east', 'west') },
    ],
  },
  {
    id: 'walk-08',
    difficulty: 'Difficile',
    rows: 5,
    columns: 5,
    rowClues: [5, 2, 4, 4, 2],
    columnClues: [4, 4, 4, 4, 1],
    entry: { position: { row: 0, column: 0 }, side: 'north' },
    exit: { position: { row: 0, column: 4 }, side: 'east' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: rail('north', 'south') },
      { position: { row: 0, column: 4 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'walk-09',
    difficulty: 'Difficile',
    rows: 5,
    columns: 6,
    rowClues: [5, 6, 4, 4, 1],
    columnClues: [5, 2, 1, 4, 4, 4],
    entry: { position: { row: 2, column: 5 }, side: 'east' },
    exit: { position: { row: 4, column: 0 }, side: 'west' },
    forcedCells: [
      { position: { row: 2, column: 5 }, connections: rail('east', 'south') },
      { position: { row: 4, column: 0 }, connections: rail('north', 'west') },
    ],
  },
  {
    id: 'walk-10',
    difficulty: 'Difficile',
    rows: 5,
    columns: 6,
    rowClues: [3, 4, 2, 4, 4],
    columnClues: [2, 2, 5, 5, 2, 1],
    entry: { position: { row: 0, column: 2 }, side: 'north' },
    exit: { position: { row: 1, column: 5 }, side: 'east' },
    forcedCells: [
      { position: { row: 0, column: 2 }, connections: rail('north', 'south') },
      { position: { row: 1, column: 5 }, connections: rail('west', 'east') },
    ],
  },
  {
    id: 'walk-11',
    difficulty: 'Difficile',
    rows: 5,
    columns: 6,
    rowClues: [6, 2, 2, 2, 2],
    columnClues: [1, 1, 1, 1, 5, 5],
    entry: { position: { row: 0, column: 5 }, side: 'north' },
    exit: { position: { row: 0, column: 0 }, side: 'north' },
    forcedCells: [
      { position: { row: 0, column: 5 }, connections: rail('north', 'south') },
      { position: { row: 0, column: 0 }, connections: rail('east', 'north') },
    ],
  },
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
