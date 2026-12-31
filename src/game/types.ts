export const DIRECTIONS = ['north', 'east', 'south', 'west'] as const;

export type Direction = (typeof DIRECTIONS)[number];

export type Position = {
  row: number;
  column: number;
};

export type Endpoint = {
  position: Position;
  side: Direction;
};

export type RailConnections = readonly [Direction, Direction];

export const RAIL_SHAPES = [
  'horizontal',
  'vertical',
  'north-east',
  'east-south',
  'south-west',
  'west-north',
] as const;

export type RailShape = (typeof RAIL_SHAPES)[number];

export type UnknownCell = {
  kind: 'unknown';
};

export type EmptyCell = {
  kind: 'empty';
};

export type UncertainCell = {
  kind: 'uncertain';
};

export type PathPlaceholderCell = {
  kind: 'placeholder';
  incoming: Direction;
};

export type RailCell = {
  kind: 'rail';
  connections: RailConnections;
};

/** A bridge: two straight tracks crossing, which the route takes once each way. */
export type CrossingCell = {
  kind: 'crossing';
};

export type CellState =
  | UnknownCell
  | EmptyCell
  | UncertainCell
  | PathPlaceholderCell
  | RailCell
  | CrossingCell;

export type Grid = CellState[];

export type ForcedCell = {
  position: Position;
  connections: RailConnections;
};

/**
 * Special ground a cell can stand on, each zone of the campaign adding one:
 * - obstacle: a tree or rock, where no track can go;
 * - station: the route must stop there;
 * - ice: a track laid there cannot turn;
 * - bridge: the route crosses itself there, once each way.
 */
export const TERRAINS = ['obstacle', 'station', 'ice', 'bridge'] as const;

export type Terrain = (typeof TERRAINS)[number];

/**
 * How much reasoning a puzzle asks for (see content/solver.ts), from the easiest:
 * 1. each cell and each line on its own;
 * 2. the shape of the route too: no loops, the entry meets the exit last;
 * 3. trying one border and watching the board break a few moves later.
 */
export type DeductionLevel = 1 | 2 | 3;

export type PuzzleDefinition = {
  id: string;
  difficulty?: string;
  /** Hardest reasoning the puzzle needs; generated puzzles always set it. */
  level?: DeductionLevel;
  rows: number;
  columns: number;
  rowClues: readonly number[];
  columnClues: readonly number[];
  entry: Endpoint;
  exit: Endpoint;
  forcedCells?: readonly ForcedCell[];
  obstacles?: readonly Position[];
  stations?: readonly Position[];
  ice?: readonly Position[];
  bridges?: readonly Position[];
  /**
   * The route the clues were counted from, entry first (a bridge appears
   * twice). Hints fall back on it when no deduction is left.
   */
  solution?: readonly Position[];
};

/** Rail: a tap marks the cell "undecided", a stroke lays track. */
export type GameTool = 'rail' | 'empty' | 'erase';

export type GameState = {
  puzzleId: string;
  grid: Grid;
  initialGrid: Grid;
  past: Grid[];
  future: Grid[];
  selectedTool: GameTool;
};

export type GameAction =
  | { type: 'selectTool'; tool: GameTool }
  | { type: 'paintCell'; index: number }
  | {
      type: 'drawPath';
      indices: readonly number[];
      /** Setting: a stroke that retraces laid track takes it up. */
      reverseErases?: boolean;
    }
  | { type: 'setCell'; index: number; cell: CellState }
  /** A row or column whose clue is met: its untouched cells are marked empty. */
  | { type: 'fillLine'; axis: 'row' | 'column'; index: number }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'restart' }
  | { type: 'hydrate'; grid: Grid };

export const unknownCell = (): UnknownCell => ({ kind: 'unknown' });

export const emptyCell = (): EmptyCell => ({ kind: 'empty' });

export const uncertainCell = (): UncertainCell => ({ kind: 'uncertain' });

export const railCell = (connections: RailConnections): RailCell => ({
  kind: 'rail',
  connections,
});
