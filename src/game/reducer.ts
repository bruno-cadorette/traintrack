import {
  CellState,
  GameAction,
  GameState,
  Grid,
  Direction,
  PuzzleDefinition,
  RAIL_SHAPES,
  RailConnections,
  RailShape,
} from './types';
import {
  countsTowardClue,
  createInitialGrid,
  getTerrain,
  hasConnection,
  indexForPosition,
  isRailCell,
  isFixedCell,
  lineIndices,
  normalizeGrid,
  oppositeDirection,
  positionForIndex,
  sameCell,
  sameConnections,
} from './rules';

export const SHAPE_CONNECTIONS: Record<RailShape, RailConnections> = {
  horizontal: ['west', 'east'],
  vertical: ['north', 'south'],
  'north-east': ['north', 'east'],
  'east-south': ['east', 'south'],
  'south-west': ['south', 'west'],
  'west-north': ['west', 'north'],
};

function cloneGrid(grid: Grid): Grid {
  return grid.map((cell) => {
    if (cell.kind === 'rail') {
      return {
        kind: 'rail' as const,
        connections: [...cell.connections] as RailConnections,
      };
    }
    if (cell.kind === 'placeholder') {
      return { kind: 'placeholder' as const, incoming: cell.incoming };
    }
    return { kind: cell.kind };
  });
}

function gridsEqual(first: Grid, second: Grid): boolean {
  if (first.length !== second.length) {
    return false;
  }

  return first.every((cell, index) => sameCell(cell, second[index]));
}

function applyGrid(state: GameState, nextGrid: Grid): GameState {
  if (gridsEqual(state.grid, nextGrid)) {
    return state;
  }

  return {
    ...state,
    grid: nextGrid,
    past: [...state.past, cloneGrid(state.grid)],
    future: [],
  };
}

function paintCell(
  state: GameState,
  puzzle: PuzzleDefinition,
  index: number,
): GameState {
  if (index < 0 || index >= state.grid.length || isFixedCell(puzzle, index)) {
    return state;
  }

  const current = state.grid[index];
  let nextCell: CellState = current;
  if (state.selectedTool === 'rail') {
    nextCell = {
      kind: 'rail',
      connections: SHAPE_CONNECTIONS[state.railShape],
    };
  } else if (state.selectedTool === 'empty') {
    nextCell = { kind: 'empty' };
  } else if (state.selectedTool === 'uncertain') {
    nextCell = { kind: 'uncertain' };
  } else if (state.selectedTool === 'erase') {
    nextCell = { kind: 'unknown' };
  }

  const nextGrid = cloneGrid(state.grid);
  nextGrid[index] = nextCell;
  return applyGrid(state, nextGrid);
}

function directionBetween(
  puzzle: PuzzleDefinition,
  fromIndex: number,
  toIndex: number,
): Direction | null {
  const from = positionForIndex(puzzle, fromIndex);
  const to = positionForIndex(puzzle, toIndex);
  if (from.row === to.row && to.column === from.column + 1) {
    return 'east';
  }
  if (from.row === to.row && to.column === from.column - 1) {
    return 'west';
  }
  if (from.column === to.column && to.row === from.row + 1) {
    return 'south';
  }
  if (from.column === to.column && to.row === from.row - 1) {
    return 'north';
  }
  return null;
}

/** Whether the cell's track, finished or half laid, leaves through that side. */
function reachesSide(cell: CellState | undefined, direction: Direction): boolean {
  return (
    hasConnection(cell, direction) ||
    (cell?.kind === 'placeholder' && cell.incoming === direction)
  );
}

/** The cell with its track cut on one side; imposed rails and bridges stay. */
function withoutSide(cell: CellState, direction: Direction): CellState {
  if (cell.kind === 'rail' && cell.connections.includes(direction)) {
    const other = cell.connections.find((side) => side !== direction) as Direction;
    return { kind: 'placeholder', incoming: other };
  }
  if (cell.kind === 'placeholder' && cell.incoming === direction) {
    return { kind: 'unknown' };
  }
  return cell;
}

/**
 * A stroke that follows track already laid takes it up, link by link, as far
 * as it keeps following the track. Cells passed through are cleared, and the
 * cell where the stroke stops keeps its other end. Returns null when the
 * stroke does not start along laid track, so it draws as usual.
 */
export function erasePathGrid(
  puzzle: PuzzleDefinition,
  grid: Grid,
  indices: readonly number[],
): Grid | null {
  const nextGrid = cloneGrid(grid);
  let erased = false;
  for (let step = 1; step < indices.length; step += 1) {
    const fromIndex = indices[step - 1] as number;
    const toIndex = indices[step] as number;
    const direction = directionBetween(puzzle, fromIndex, toIndex);
    if (
      !direction ||
      !reachesSide(grid[fromIndex], direction) ||
      !reachesSide(grid[toIndex], oppositeDirection(direction))
    ) {
      break;
    }
    erased = true;
    for (const [index, side] of [
      [fromIndex, direction],
      [toIndex, oppositeDirection(direction)],
    ] as const) {
      const cell = nextGrid[index];
      if (cell && !isFixedCell(puzzle, index)) {
        nextGrid[index] = withoutSide(cell, side);
      }
    }
  }
  if (!erased) {
    return null;
  }
  return gridsEqual(grid, nextGrid) ? grid : nextGrid;
}

export function drawPathGrid(
  puzzle: PuzzleDefinition,
  grid: Grid,
  indices: readonly number[],
  reverseErases = false,
): Grid {
  if (reverseErases) {
    const erasedGrid = erasePathGrid(puzzle, grid, indices);
    if (erasedGrid) {
      return erasedGrid;
    }
  }
  // Only a bridge may be passed twice in one stroke, once each way.
  const passes = new Map<number, number>();
  for (const index of indices) {
    passes.set(index, (passes.get(index) ?? 0) + 1);
  }
  if (
    indices.length < 2 ||
    indices.some((index) => !Number.isInteger(index) || index < 0 || index >= grid.length) ||
    Array.from(passes).some(
      ([index, count]) =>
        count > (getTerrain(puzzle, index) === 'bridge' ? 2 : 1),
    )
  ) {
    return grid;
  }

  const directions: Direction[] = [];
  for (let index = 1; index < indices.length; index += 1) {
    const direction = directionBetween(
      puzzle,
      indices[index - 1] as number,
      indices[index] as number,
    );
    if (!direction) {
      return grid;
    }
    directions.push(direction);
  }

  const firstIndex = indices[0] as number;
  const firstCell = grid[firstIndex];
  const firstDirection = directions[0] as Direction;
  const nextGrid = cloneGrid(grid);
  if (isFixedCell(puzzle, firstIndex)) {
    if (!hasConnection(firstCell, firstDirection)) {
      return grid;
    }
  } else if (firstCell?.kind === 'placeholder') {
    if (firstCell.incoming === firstDirection) {
      return grid;
    }
    nextGrid[firstIndex] = {
      kind: 'rail',
      connections: [firstCell.incoming, firstDirection],
    };
  } else if (
    firstCell?.kind === 'unknown' ||
    firstCell?.kind === 'uncertain'
  ) {
    nextGrid[firstIndex] = {
      kind: 'placeholder',
      incoming: firstDirection,
    };
  } else if (
    firstCell?.kind !== 'rail' ||
    !hasConnection(firstCell, firstDirection)
  ) {
    nextGrid[firstIndex] = {
      kind: 'rail',
      connections: [oppositeDirection(firstDirection), firstDirection],
    };
  }

  for (let index = 1; index < indices.length - 1; index += 1) {
    const cellIndex = indices[index] as number;
    const incoming = oppositeDirection(directions[index - 1] as Direction);
    const outgoing = directions[index] as Direction;
    if (incoming === outgoing) {
      return grid;
    }

    const expected: RailConnections = [incoming, outgoing];
    const cell = grid[cellIndex];
    if (cell?.kind === 'crossing') {
      // The route goes straight over a bridge.
      if (incoming !== oppositeDirection(outgoing)) {
        return grid;
      }
    } else if (isFixedCell(puzzle, cellIndex)) {
      if (!isRailCell(cell) || !sameConnections(cell.connections, expected)) {
        return grid;
      }
    } else {
      nextGrid[cellIndex] = { kind: 'rail', connections: expected };
    }
  }

  const lastIndex = indices[indices.length - 1] as number;
  const lastCell = grid[lastIndex];
  const incoming = oppositeDirection(directions[directions.length - 1] as Direction);
  if (isFixedCell(puzzle, lastIndex)) {
    if (!hasConnection(lastCell, incoming)) {
      return grid;
    }
  } else if (lastCell?.kind === 'placeholder') {
    if (lastCell.incoming !== incoming) {
      nextGrid[lastIndex] = {
        kind: 'rail',
        connections: [lastCell.incoming, incoming],
      };
    }
  } else if (
    lastCell?.kind !== 'rail' ||
    !hasConnection(lastCell, incoming)
  ) {
    nextGrid[lastIndex] = { kind: 'placeholder', incoming };
  }

  return gridsEqual(grid, nextGrid) ? grid : nextGrid;
}

/**
 * Marks empty every untouched cell of a row or column whose clue is already
 * met. A line still short of, or over, its clue is left as it is.
 */
export function fillLineGrid(
  puzzle: PuzzleDefinition,
  grid: Grid,
  axis: 'row' | 'column',
  line: number,
): Grid {
  const clues = axis === 'row' ? puzzle.rowClues : puzzle.columnClues;
  const clue = clues[line];
  if (clue === undefined) {
    return grid;
  }
  const indices = lineIndices(puzzle, axis, line);
  if (indices.filter((index) => countsTowardClue(grid[index])).length !== clue) {
    return grid;
  }
  const nextGrid = cloneGrid(grid);
  for (const index of indices) {
    if (nextGrid[index]?.kind === 'unknown' && !isFixedCell(puzzle, index)) {
      nextGrid[index] = { kind: 'empty' };
    }
  }
  return gridsEqual(grid, nextGrid) ? grid : nextGrid;
}

export function createGameState(
  puzzle: PuzzleDefinition,
  savedGrid?: unknown,
): GameState {
  const initialGrid = createInitialGrid(puzzle);
  const grid = savedGrid === undefined ? initialGrid : normalizeGrid(puzzle, savedGrid);
  return {
    puzzleId: puzzle.id,
    grid,
    initialGrid,
    past: [],
    future: [],
    selectedTool: 'rail',
    railShape: 'horizontal',
  };
}

export function gameReducer(
  state: GameState,
  action: GameAction,
  puzzle: PuzzleDefinition,
): GameState {
  switch (action.type) {
    case 'selectTool':
      return state.selectedTool === action.tool
        ? state
        : { ...state, selectedTool: action.tool };
    case 'cycleRailShape': {
      const currentIndex = RAIL_SHAPES.indexOf(state.railShape);
      const nextShape = RAIL_SHAPES[(currentIndex + 1) % RAIL_SHAPES.length];
      return { ...state, railShape: nextShape, selectedTool: 'rail' };
    }
    case 'paintCell':
      return paintCell(state, puzzle, action.index);
    case 'drawPath':
      return state.selectedTool === 'rail'
        ? applyGrid(
            state,
            drawPathGrid(puzzle, state.grid, action.indices, action.reverseErases),
          )
        : state;
    case 'setCell': {
      if (
        action.index < 0 ||
        action.index >= state.grid.length ||
        isFixedCell(puzzle, action.index)
      ) {
        return state;
      }
      const nextGrid = cloneGrid(state.grid);
      nextGrid[action.index] = action.cell;
      return applyGrid(state, nextGrid);
    }
    case 'fillLine':
      return applyGrid(state, fillLineGrid(puzzle, state.grid, action.axis, action.index));
    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (!previous) {
        return state;
      }
      return {
        ...state,
        grid: cloneGrid(previous),
        past: state.past.slice(0, -1),
        future: [cloneGrid(state.grid), ...state.future],
      };
    }
    case 'redo': {
      const next = state.future[0];
      if (!next) {
        return state;
      }
      return {
        ...state,
        grid: cloneGrid(next),
        past: [...state.past, cloneGrid(state.grid)],
        future: state.future.slice(1),
      };
    }
    case 'restart': {
      return {
        ...state,
        grid: cloneGrid(state.initialGrid),
        past: [],
        future: [],
      };
    }
    case 'hydrate': {
      const grid = normalizeGrid(puzzle, action.grid);
      return {
        ...state,
        puzzleId: puzzle.id,
        grid,
        initialGrid: createInitialGrid(puzzle),
        past: [],
        future: [],
      };
    }
    default:
      return state;
  }
}

export function indexToPosition(
  puzzle: Pick<PuzzleDefinition, 'columns'>,
  index: number,
) {
  return positionForIndex(puzzle, index);
}

export function positionToIndex(
  puzzle: Pick<PuzzleDefinition, 'columns'>,
  position: { row: number; column: number },
) {
  return indexForPosition(puzzle, position);
}
