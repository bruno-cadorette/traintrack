import { createInitialGrid } from '../src/game/rules';
import { Direction, Grid, Position, PuzzleDefinition, railCell } from '../src/game/types';

/** Lays the generator's own route on the board: it must solve the puzzle. */
export function solutionGrid(puzzle: PuzzleDefinition, route: readonly Position[]): Grid {
  const grid = createInitialGrid(puzzle);
  const towards = (from: Position, to: Position): Direction =>
    to.row < from.row ? 'north' : to.row > from.row ? 'south' : to.column > from.column ? 'east' : 'west';
  route.forEach((position, index) => {
    const cellIndex = position.row * puzzle.columns + position.column;
    if (grid[cellIndex]?.kind === 'crossing') {
      return;
    }
    const previous = route[index - 1];
    const next = route[index + 1];
    grid[cellIndex] = railCell([
      previous ? towards(position, previous) : puzzle.entry.side,
      next ? towards(position, next) : puzzle.exit.side,
    ]);
  });
  return grid;
}
