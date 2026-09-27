import {
  analyzeGrid,
  cellKey,
  createInitialGrid,
  getTerrain,
  indexForPosition,
  isInside,
  move,
  oppositeDirection,
  sameConnections,
} from '../game/rules';
import {
  DIRECTIONS,
  Direction,
  Grid,
  PuzzleDefinition,
  RailConnections,
} from '../game/types';

export type PuzzlePathStep = {
  position: { row: number; column: number };
  incoming?: Direction;
  outgoing?: Direction;
};

type PathStep = PuzzlePathStep;

function connectionsForPath(
  puzzle: PuzzleDefinition,
  path: readonly PathStep[],
): Grid {
  const grid = createInitialGrid(puzzle);
  path.forEach((step, index) => {
    const isStart = index === 0;
    const isEnd = index === path.length - 1;
    const connections = (isStart
      ? [puzzle.entry.side, step.outgoing as Direction]
      : isEnd
        ? [step.incoming as Direction, puzzle.exit.side]
        : [step.incoming as Direction, step.outgoing as Direction]) as RailConnections;
    const cellIndex = indexForPosition(puzzle, step.position);
    grid[cellIndex] = { kind: 'rail', connections };
  });
  return grid;
}

function matchesForcedCells(puzzle: PuzzleDefinition, grid: Grid): boolean {
  return (puzzle.forcedCells ?? []).every((forcedCell) => {
    const cell = grid[indexForPosition(puzzle, forcedCell.position)];
    return cell?.kind === 'rail' && sameConnections(cell.connections, forcedCell.connections);
  });
}

function pathWithinClues(puzzle: PuzzleDefinition, path: readonly PathStep[]): boolean {
  const rowCounts = Array.from({ length: puzzle.rows }, () => 0);
  const columnCounts = Array.from({ length: puzzle.columns }, () => 0);
  for (const step of path) {
    rowCounts[step.position.row] += 1;
    columnCounts[step.position.column] += 1;
  }

  return (
    rowCounts.every((count, index) => count <= (puzzle.rowClues[index] ?? 0)) &&
    columnCounts.every((count, index) => count <= (puzzle.columnClues[index] ?? 0))
  );
}

function pathMatchesForcedCells(
  puzzle: PuzzleDefinition,
  path: readonly PathStep[],
): boolean {
  const exitKey = cellKey(puzzle.exit.position);
  return path.every((step, index) => {
    const forcedCell = puzzle.forcedCells?.find(
      (candidate) => cellKey(candidate.position) === cellKey(step.position),
    );
    if (!forcedCell) {
      return true;
    }

    const connectedDirections: Direction[] = [];
    if (index === 0) {
      connectedDirections.push(puzzle.entry.side);
    } else if (step.incoming) {
      connectedDirections.push(step.incoming);
    }
    if (step.outgoing) {
      connectedDirections.push(step.outgoing);
    }
    if (cellKey(step.position) === exitKey && step.incoming) {
      connectedDirections.push(puzzle.exit.side);
    }

    if (!connectedDirections.every((direction) => forcedCell.connections.includes(direction))) {
      return false;
    }
    return connectedDirections.length < 2
      ? true
      : sameConnections(
          [connectedDirections[0], connectedDirections[1]],
          forcedCell.connections,
        );
  });
}

function pathMatchesGrid(
  puzzle: PuzzleDefinition,
  path: readonly PathStep[],
  grid: Grid,
  complete: boolean,
): boolean {
  const pathIndices = new Set<number>();

  for (const [index, step] of path.entries()) {
    const cellIndex = indexForPosition(puzzle, step.position);
    const cell = grid[cellIndex];
    const isStart = index === 0;
    const isEnd = cellKey(step.position) === cellKey(puzzle.exit.position);
    const incoming = isStart ? puzzle.entry.side : step.incoming;
    const outgoing = isEnd ? puzzle.exit.side : step.outgoing;
    pathIndices.add(cellIndex);

    if (!cell || cell.kind === 'empty') {
      return false;
    }
    if (cell.kind === 'placeholder' && incoming && cell.incoming !== incoming) {
      return false;
    }
    if (cell.kind === 'rail') {
      if (
        (incoming && !cell.connections.includes(incoming)) ||
        (outgoing && !cell.connections.includes(outgoing)) ||
        (incoming && outgoing && !sameConnections(cell.connections, [incoming, outgoing]))
      ) {
        return false;
      }
    }
  }

  if (
    complete &&
    grid.some(
      (cell, index) =>
        (cell.kind === 'rail' || cell.kind === 'placeholder') &&
        !pathIndices.has(index),
    )
  ) {
    return false;
  }

  return true;
}

/**
 * Every route that solves the puzzle from the given grid, up to `limit`.
 * Routes never cross themselves here, so puzzles with bridges are not supported.
 */
export function findPuzzleSolutions(
  puzzle: PuzzleDefinition,
  candidateGrid: Grid = createInitialGrid(puzzle),
  limit = 2,
): PuzzlePathStep[][] {
  if ((puzzle.bridges?.length ?? 0) > 0) {
    throw new Error('Le solveur ne gère pas les ponts.');
  }
  const targetLength = puzzle.rowClues.reduce((sum, clue) => sum + clue, 0);
  const stationKeys = (puzzle.stations ?? []).map(cellKey);
  const isIce = (position: { row: number; column: number }) =>
    getTerrain(puzzle, indexForPosition(puzzle, position)) === 'ice';
  const start = puzzle.entry.position;
  const exitKey = cellKey(puzzle.exit.position);
  const solutions: PuzzlePathStep[][] = [];

  const visit = (
    path: PathStep[],
  ) => {
    if (solutions.length >= limit) {
      return;
    }
    const current = path[path.length - 1];
    if (!current) {
      return;
    }
    const visited = new Set(path.map((step) => cellKey(step.position)));
    const currentKey = cellKey(current.position);
    // A path cannot revisit a required neighbor after it has been passed.
    for (const forcedCell of puzzle.forcedCells ?? []) {
      if (visited.has(cellKey(forcedCell.position))) {
        continue;
      }
      if (
        forcedCell.connections.some((direction) => {
          const neighborKey = cellKey(move(forcedCell.position, direction));
          return neighborKey !== currentKey && visited.has(neighborKey);
        })
      ) {
        return;
      }
    }
    if (
      !pathWithinClues(puzzle, path) ||
      !pathMatchesForcedCells(puzzle, path) ||
      !pathMatchesGrid(puzzle, path, candidateGrid, false)
    ) {
      return;
    }

    if (cellKey(current.position) === exitKey) {
      if (
        path.length !== targetLength ||
        (isIce(current.position) &&
          (current.incoming ?? puzzle.entry.side) !== oppositeDirection(puzzle.exit.side)) ||
        stationKeys.some((key) => !visited.has(key)) ||
        !pathMatchesGrid(puzzle, path, candidateGrid, true)
      ) {
        return;
      }
      const grid = connectionsForPath(puzzle, path);
      if (matchesForcedCells(puzzle, grid) && analyzeGrid(puzzle, grid).isSolved) {
        solutions.push(path.map((step) => ({ ...step, position: { ...step.position } })));
      }
      return;
    }
    if (path.length >= targetLength) {
      return;
    }

    const arrivedFrom = current.incoming ?? puzzle.entry.side;
    for (const direction of DIRECTIONS) {
      if (path.length === 1 && direction === puzzle.entry.side) {
        continue;
      }
      if (isIce(current.position) && direction !== oppositeDirection(arrivedFrom)) {
        continue;
      }
      const next = move(current.position, direction);
      if (!isInside(puzzle, next) || visited.has(cellKey(next))) {
        continue;
      }
      if (candidateGrid[indexForPosition(puzzle, next)]?.kind === 'empty') {
        continue;
      }

      const nextPath: PathStep[] = [
        ...path.map((step) => ({ ...step })),
        { position: next, incoming: oppositeDirection(direction) },
      ];
      const previous = nextPath[nextPath.length - 2];
      if (!previous) {
        continue;
      }
      nextPath[nextPath.length - 2] = {
        ...previous,
        outgoing: direction,
      };
      if (
        !pathWithinClues(puzzle, nextPath) ||
        !pathMatchesForcedCells(puzzle, nextPath) ||
        !pathMatchesGrid(puzzle, nextPath, candidateGrid, false)
      ) {
        continue;
      }
      visit(nextPath);
    }
  };

  visit([{ position: start }]);
  return solutions;
}

export function countPuzzleSolutions(
  puzzle: PuzzleDefinition,
  limit = 2,
): number {
  return findPuzzleSolutions(puzzle, createInitialGrid(puzzle), limit).length;
}
