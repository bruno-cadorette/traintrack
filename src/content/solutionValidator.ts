import {
  analyzeGrid,
  cellKey,
  createInitialGrid,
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

type PathStep = {
  position: { row: number; column: number };
  incoming?: Direction;
  outgoing?: Direction;
};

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

export function countPuzzleSolutions(
  puzzle: PuzzleDefinition,
  limit = 2,
): number {
  const targetLength = puzzle.rowClues.reduce((sum, clue) => sum + clue, 0);
  const start = puzzle.entry.position;
  const exitKey = cellKey(puzzle.exit.position);
  let solutions = 0;

  const visit = (
    path: PathStep[],
  ) => {
    if (solutions >= limit) {
      return;
    }
    const current = path[path.length - 1];
    if (!current) {
      return;
    }
    if (!pathWithinClues(puzzle, path) || !pathMatchesForcedCells(puzzle, path)) {
      return;
    }

    if (cellKey(current.position) === exitKey) {
      if (path.length !== targetLength) {
        return;
      }
      const grid = connectionsForPath(puzzle, path);
      if (matchesForcedCells(puzzle, grid) && analyzeGrid(puzzle, grid).isSolved) {
        solutions += 1;
      }
      return;
    }
    if (path.length >= targetLength) {
      return;
    }

    const visited = new Set(path.map((step) => cellKey(step.position)));
    for (const direction of DIRECTIONS) {
      if (path.length === 1 && direction === puzzle.entry.side) {
        continue;
      }
      const next = move(current.position, direction);
      if (!isInside(puzzle, next) || visited.has(cellKey(next))) {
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
      if (!pathWithinClues(puzzle, nextPath) || !pathMatchesForcedCells(puzzle, nextPath)) {
        continue;
      }
      visit(nextPath);
    }
  };

  visit([{ position: start }]);
  return solutions;
}
