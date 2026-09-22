import {
  CellState,
  GameAction,
  GameState,
  Grid,
  PuzzleDefinition,
  RailConnections,
  RailShape,
} from './types';
import {
  createInitialGrid,
  indexForPosition,
  isFixedCell,
  normalizeGrid,
  positionForIndex,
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
  return grid.map((cell) =>
    cell.kind === 'rail'
      ? { kind: 'rail' as const, connections: [...cell.connections] as RailConnections }
      : { kind: cell.kind },
  );
}

function gridsEqual(first: Grid, second: Grid): boolean {
  if (first.length !== second.length) {
    return false;
  }

  return first.every((cell, index) => {
    const other = second[index];
    if (!other || cell.kind !== other.kind) {
      return false;
    }
    return cell.kind !== 'rail' ||
      (other.kind === 'rail' &&
        cell.connections.length === other.connections.length &&
        cell.connections.every((direction) => other.connections.includes(direction)));
  });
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
    case 'selectRailShape':
      return state.railShape === action.shape && state.selectedTool === 'rail'
        ? state
        : { ...state, railShape: action.shape, selectedTool: 'rail' };
    case 'paintCell':
      return paintCell(state, puzzle, action.index);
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

export function hasPlayerChanges(state: GameState): boolean {
  return state.grid.some((cell, index) => {
    const initial = state.initialGrid[index];
    if (!initial || cell.kind !== initial.kind) {
      return true;
    }
    return (
      cell.kind === 'rail' &&
      initial.kind === 'rail' &&
      !cell.connections.every((direction) => initial.connections.includes(direction))
    );
  });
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
