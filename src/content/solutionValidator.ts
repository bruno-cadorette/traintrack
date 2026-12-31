import { createInitialGrid } from '../game/rules';
import { Direction, Grid, PuzzleDefinition } from '../game/types';
import { solvePuzzle } from './solver';

export type PuzzlePathStep = {
  position: { row: number; column: number };
  incoming?: Direction;
  outgoing?: Direction;
};

/**
 * Every route that solves the puzzle from the given grid, up to `limit`.
 * A bridge appears twice in a route, once per crossing.
 */
export function findPuzzleSolutions(
  puzzle: PuzzleDefinition,
  candidateGrid: Grid = createInitialGrid(puzzle),
  limit = 2,
): PuzzlePathStep[][] {
  return solvePuzzle(puzzle, { limit, grid: candidateGrid });
}

export function countPuzzleSolutions(
  puzzle: PuzzleDefinition,
  limit = 2,
): number {
  return findPuzzleSolutions(puzzle, createInitialGrid(puzzle), limit).length;
}
