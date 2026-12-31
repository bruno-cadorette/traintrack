import seedrandom from 'seedrandom';

import { cellKey, isInside, move } from '../game/rules';
import {
  DeductionLevel,
  DIRECTIONS,
  Direction,
  Endpoint,
  ForcedCell,
  Position,
  PuzzleDefinition,
} from '../game/types';
import { makeSolvable } from './solver';

/** Special ground to scatter over a generated board. */
export type TerrainOptions = {
  /** Share of the cells off the route that get a tree, from 0 to 1. */
  obstacleShare?: number;
  /** Stations the route must go through. */
  stations?: number;
  /** Icy cells where the route runs straight, plus about half as many off the route. */
  ice?: number;
  /** Bridge the route crosses itself on; boards of at least 5 × 5 only. */
  bridge?: boolean;
};

export type RandomPuzzleOptions = {
  id: string;
  rows: number;
  columns: number;
  seed: string | number;
  terrain?: TerrainOptions;
};

const MAX_WALK_ATTEMPTS = 64;
/** A self-crossing walk succeeds less often, so it gets more tries. */
const MAX_BRIDGE_WALK_ATTEMPTS = 2000;
export const MIN_BRIDGE_BOARD_SIZE = 5;

/**
 * Build flag: EXPO_PUBLIC_TRACE_GENERATOR=1 prints every choice the generator
 * makes, one line of JSON each, to compare a run with specs/generator.qnt.
 * Otherwise the traces are compiled out. They never draw at random, so the
 * boards are the same with and without them.
 */
const TRACE = process.env.EXPO_PUBLIC_TRACE_GENERATOR === '1';

function trace(event: string, details?: object): void {
  console.log(`[generator] ${JSON.stringify({ event, ...details })}`);
}

function randomIndex(length: number, random: () => number): number {
  const value = random();
  if (!Number.isFinite(value) || value < 0 || value >= 1) {
    throw new RangeError('La source aléatoire doit retourner une valeur entre 0 inclus et 1 exclu.');
  }
  return Math.floor(value * length);
}

function boundaryPorts(rows: number, columns: number): Endpoint[] {
  const ports: Endpoint[] = [];

  for (let row = 0; row < rows; row += 1) {
    ports.push({ position: { row, column: 0 }, side: 'west' });
    ports.push({ position: { row, column: columns - 1 }, side: 'east' });
  }
  for (let column = 0; column < columns; column += 1) {
    ports.push({ position: { row: 0, column }, side: 'north' });
    ports.push({ position: { row: rows - 1, column }, side: 'south' });
  }

  return ports;
}

function isBoundary(position: Position, rows: number, columns: number): boolean {
  return (
    position.row === 0 ||
    position.row === rows - 1 ||
    position.column === 0 ||
    position.column === columns - 1
  );
}

function directionTo(from: Position, to: Position): Direction {
  if (to.row < from.row) {
    return 'north';
  }
  if (to.row > from.row) {
    return 'south';
  }
  return to.column > from.column ? 'east' : 'west';
}

function createRandomWalk(
  start: Position,
  rows: number,
  columns: number,
  minimumPathLength: number,
  random: () => number,
): Position[] | undefined {
  const path = [start];
  const visited = new Set([`${start.row}:${start.column}`]);
  const visitedRows = new Set([start.row]);
  const visitedColumns = new Set([start.column]);

  while (path.length < rows * columns) {
    const current = path[path.length - 1];
    if (!current) {
      return undefined;
    }

    const candidates = DIRECTIONS.map((direction) => move(current, direction)).filter(
      (position) =>
        isInside({ rows, columns }, position) &&
        !visited.has(`${position.row}:${position.column}`),
    );
    if (candidates.length === 0) {
      return undefined;
    }

    const next = candidates[randomIndex(candidates.length, random)];
    if (!next) {
      return undefined;
    }
    TRACE && trace('move', { cells: [next] });
    path.push(next);
    visited.add(`${next.row}:${next.column}`);
    visitedRows.add(next.row);
    visitedColumns.add(next.column);

    if (
      path.length >= minimumPathLength &&
      visitedRows.size === rows &&
      visitedColumns.size === columns &&
      isBoundary(next, rows, columns)
    ) {
      return path;
    }
  }

  return undefined;
}

type BridgeWalk = { path: Position[]; bridge: Position };

/**
 * A walk that goes over one interior cell twice, straight across each time,
 * once north–south and once east–west. The bridge cell appears twice in the path.
 */
function createBridgeWalk(
  start: Position,
  rows: number,
  columns: number,
  minimumPathLength: number,
  random: () => number,
): BridgeWalk | undefined {
  const bridge = {
    row: 1 + randomIndex(rows - 2, random),
    column: 1 + randomIndex(columns - 2, random),
  };
  const bridgeKey = cellKey(bridge);
  TRACE && trace('bridge', { position: bridge });
  if (cellKey(start) === bridgeKey) {
    return undefined;
  }
  const path = [start];
  const visited = new Set([cellKey(start)]);
  const visitedRows = new Set([start.row]);
  const visitedColumns = new Set([start.column]);
  const crossedAxes = new Set<'h' | 'v'>();

  while (path.length < rows * columns * 2) {
    const current = path[path.length - 1];
    if (!current) {
      return undefined;
    }

    const steps: { cells: Position[]; axis?: 'h' | 'v' }[] = [];
    for (const direction of DIRECTIONS) {
      const next = move(current, direction);
      if (!isInside({ rows, columns }, next)) {
        continue;
      }
      if (cellKey(next) === bridgeKey) {
        const axis = direction === 'north' || direction === 'south' ? 'v' : 'h';
        const beyond = move(next, direction);
        if (!crossedAxes.has(axis) && !visited.has(cellKey(beyond))) {
          steps.push({ cells: [next, beyond], axis });
        }
      } else if (!visited.has(cellKey(next))) {
        steps.push({ cells: [next] });
      }
    }
    if (steps.length === 0) {
      return undefined;
    }

    // Taking the bridge whenever it is at hand makes the double crossing far likelier.
    const crossings = steps.filter((step) => step.axis);
    const pool = crossings.length > 0 && random() < 0.75 ? crossings : steps;
    const step = pool[randomIndex(pool.length, random)];
    if (!step) {
      return undefined;
    }
    TRACE && trace('move', step);
    if (step.axis) {
      crossedAxes.add(step.axis);
    }
    for (const cell of step.cells) {
      path.push(cell);
      visited.add(cellKey(cell));
      visitedRows.add(cell.row);
      visitedColumns.add(cell.column);
    }

    const last = step.cells[step.cells.length - 1]!;
    if (
      crossedAxes.size === 2 &&
      path.length >= minimumPathLength &&
      visitedRows.size === rows &&
      visitedColumns.size === columns &&
      isBoundary(last, rows, columns)
    ) {
      return { path, bridge };
    }
  }

  return undefined;
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = randomIndex(index + 1, random);
    [result[index], result[swap]] = [result[swap]!, result[index]!];
  }
  return result;
}

/**
 * Scatters trees, stations and ice around a finished route. It draws from its
 * own random stream, so adding ground to a level never changes its route.
 */
function placeTerrain(
  rows: number,
  columns: number,
  path: readonly Position[],
  options: TerrainOptions,
  seed: string | number,
): Pick<PuzzleDefinition, 'obstacles' | 'stations' | 'ice'> {
  const random = seedrandom(`${String(seed)}:terrain`);
  const onRoute = new Set(path.map(cellKey));
  const taken = new Set<string>();
  const endpoints = new Set([cellKey(path[0]!), cellKey(path[path.length - 1]!)]);
  // Cells the route passes more than once are bridges, already special.
  const passes = new Map<string, number>();
  for (const position of path) {
    passes.set(cellKey(position), (passes.get(cellKey(position)) ?? 0) + 1);
  }
  const inner = path.filter(
    (position, index) =>
      !endpoints.has(cellKey(position)) &&
      passes.get(cellKey(position)) === 1 &&
      path.findIndex((other) => cellKey(other) === cellKey(position)) === index,
  );
  const offRoute: Position[] = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (!onRoute.has(cellKey({ row, column }))) {
        offRoute.push({ row, column });
      }
    }
  }
  const take = (ground: string, candidates: readonly Position[], count: number): Position[] => {
    const picked = shuffled(
      candidates.filter((position) => !taken.has(cellKey(position))),
      random,
    ).slice(0, Math.max(0, count));
    TRACE && trace('ground', { ground, cells: picked });
    picked.forEach((position) => taken.add(cellKey(position)));
    return picked.sort((first, second) => first.row - second.row || first.column - second.column);
  };

  const result: Pick<PuzzleDefinition, 'obstacles' | 'stations' | 'ice'> = {};
  if (options.stations) {
    result.stations = take('stations', inner, options.stations);
  }
  if (options.ice) {
    const straight = inner.filter((position) => {
      const index = path.findIndex((other) => cellKey(other) === cellKey(position));
      const before = path[index - 1];
      const after = path[index + 1];
      return (
        before !== undefined &&
        after !== undefined &&
        (before.row === after.row || before.column === after.column)
      );
    });
    result.ice = [
      ...take('routeIce', straight, options.ice),
      ...take('groundIce', offRoute, Math.ceil(options.ice / 2)),
    ].sort((first, second) => first.row - second.row || first.column - second.column);
  }
  if (options.obstacleShare) {
    result.obstacles = take(
      'obstacles',
      offRoute,
      Math.round(offRoute.length * options.obstacleShare),
    );
  }
  return Object.fromEntries(
    Object.entries(result).filter(([, positions]) => positions.length > 0),
  );
}

function createFallbackPath(
  rows: number,
  columns: number,
  random: () => number,
): Position[] {
  const corners = [
    { row: 0, column: 0 },
    { row: 0, column: columns - 1 },
    { row: rows - 1, column: 0 },
    { row: rows - 1, column: columns - 1 },
  ];
  const start = corners[randomIndex(corners.length, random)];
  if (!start) {
    throw new Error('Impossible de choisir une entrée pour cette grille.');
  }

  const endRow = rows - 1 - start.row;
  const endColumn = columns - 1 - start.column;
  const columnStep = endColumn >= start.column ? 1 : -1;
  const rowStep = endRow >= start.row ? 1 : -1;
  const path: Position[] = [];

  for (let column = start.column; ; column += columnStep) {
    path.push({ row: start.row, column });
    if (column === endColumn) {
      break;
    }
  }
  for (let row = start.row + rowStep; rowStep > 0 ? row <= endRow : row >= endRow; row += rowStep) {
    path.push({ row, column: endColumn });
  }

  return path;
}

function randomPortAt(
  ports: readonly Endpoint[],
  position: Position,
  random: () => number,
): Endpoint {
  const matchingPorts = ports.filter(
    (port) =>
      port.position.row === position.row && port.position.column === position.column,
  );
  const port = matchingPorts[randomIndex(matchingPorts.length, random)];

  if (!port) {
    throw new Error('La case de sortie doit être sur le bord de la grille.');
  }

  return port;
}

export type GeneratedPuzzle = {
  puzzle: PuzzleDefinition;
  /** The route the clues were counted from, entry first; a bridge appears twice. */
  route: Position[];
};

export function generateRandomPuzzle(options: RandomPuzzleOptions): PuzzleDefinition {
  return generatePuzzleWithRoute(options).puzzle;
}

export function generatePuzzleWithRoute({
  id,
  rows,
  columns,
  seed,
  terrain = {},
}: RandomPuzzleOptions): GeneratedPuzzle {
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(columns) || columns <= 0) {
    throw new RangeError('Les dimensions de la grille doivent être des entiers positifs.');
  }
  if (rows * columns < 2) {
    throw new RangeError('La grille doit contenir au moins deux cases pour relier entrée et sortie.');
  }
  if (!id.trim()) {
    throw new Error('Le puzzle doit avoir un identifiant.');
  }
  if (typeof seed === 'number' && !Number.isFinite(seed)) {
    throw new RangeError('Le seed numérique doit être fini.');
  }

  TRACE && trace('seed', { id, rows, columns, seed, terrain });
  const random = seedrandom(String(seed));
  const ports = boundaryPorts(rows, columns);
  const minimumPathLength = Math.min(
    rows * columns,
    Math.max(3, Math.ceil((rows + columns) / 2)),
  );
  let entry: Endpoint | undefined;
  let path: Position[] | undefined;
  let bridge: Position | undefined;
  const wantsBridge =
    terrain.bridge === true &&
    rows >= MIN_BRIDGE_BOARD_SIZE &&
    columns >= MIN_BRIDGE_BOARD_SIZE;

  for (let attempt = 0; wantsBridge && attempt < MAX_BRIDGE_WALK_ATTEMPTS; attempt += 1) {
    entry = ports[randomIndex(ports.length, random)];
    if (!entry) {
      continue;
    }
    TRACE && trace('entry', entry);
    const walk = createBridgeWalk(entry.position, rows, columns, minimumPathLength, random);
    if (walk) {
      ({ path, bridge } = walk);
      break;
    }
    TRACE && trace('giveUp');
  }

  for (let attempt = 0; !path && attempt < MAX_WALK_ATTEMPTS; attempt += 1) {
    entry = ports[randomIndex(ports.length, random)];
    if (!entry) {
      continue;
    }
    TRACE && trace('entry', entry);
    path = createRandomWalk(
      entry.position,
      rows,
      columns,
      minimumPathLength,
      random,
    );
    if (path) {
      break;
    }
    TRACE && trace('giveUp');
  }

  if (!entry) {
    throw new Error('Impossible de choisir une entrée pour cette grille.');
  }
  if (!path) {
    path = createFallbackPath(rows, columns, random);
    const startPosition = path[0];
    if (!startPosition) {
      throw new Error('La marche aléatoire n’a produit aucun chemin.');
    }
    entry = randomPortAt(ports, startPosition, random);
    TRACE && trace('fallback', entry);
  }

  const exitPosition = path[path.length - 1];
  const firstStep = path[1];
  const previousToExit = path[path.length - 2];
  if (!exitPosition || !firstStep || !previousToExit) {
    throw new Error('La marche aléatoire n’a produit aucun chemin.');
  }
  const exit = randomPortAt(ports, exitPosition, random);
  TRACE && trace('exit', exit);

  const rowClues = Array.from({ length: rows }, () => 0);
  const columnClues = Array.from({ length: columns }, () => 0);
  // A bridge holds track once, however many times the route goes over it.
  for (const key of new Set(path.map(cellKey))) {
    const [row, column] = key.split(':').map(Number) as [number, number];
    rowClues[row] += 1;
    columnClues[column] += 1;
  }

  const forcedCells: ForcedCell[] = [
    {
      position: entry.position,
      connections: [entry.side, directionTo(entry.position, firstStep)],
    },
    {
      position: exitPosition,
      connections: [directionTo(exitPosition, previousToExit), exit.side],
    },
  ];

  return {
    puzzle: {
      id,
      rows,
      columns,
      rowClues,
      columnClues,
      entry,
      exit,
      forcedCells,
      ...placeTerrain(rows, columns, path, terrain, seed),
      ...(bridge ? { bridges: [bridge] } : {}),
      solution: path,
    },
    route: path,
  };
}

/** A self-crossing route is sometimes out of reach; the next seeds get their turn. */
const BRIDGE_SEED_TRIES = 8;

/**
 * Like generatePuzzleWithRoute, but a board asked for a bridge keeps trying
 * derived seeds (`seed#1`, `seed#2`…) until its route really crosses itself.
 * Still deterministic: the same options always give the same board.
 */
export function generatePuzzleWithGround(options: RandomPuzzleOptions): GeneratedPuzzle {
  const wantsBridge =
    options.terrain?.bridge === true &&
    options.rows >= MIN_BRIDGE_BOARD_SIZE &&
    options.columns >= MIN_BRIDGE_BOARD_SIZE;
  let generated = generatePuzzleWithRoute(options);
  for (let attempt = 1; wantsBridge && !generated.puzzle.bridges?.length && attempt < BRIDGE_SEED_TRIES; attempt += 1) {
    generated = generatePuzzleWithRoute({ ...options, seed: `${String(options.seed)}#${attempt}` });
  }
  return generated;
}

/**
 * generatePuzzleWithGround, then rails from its own route imposed until
 * reasoning up to `maxLevel` solves it: a single solution, found without
 * guessing. The route and clues are the seed's, whatever rails get added.
 */
export function generateSolvablePuzzle(
  options: RandomPuzzleOptions,
  maxLevel: DeductionLevel = 3,
): GeneratedPuzzle {
  const generated = generatePuzzleWithGround(options);
  return {
    ...generated,
    puzzle: makeSolvable(generated.puzzle, { maxLevel, seed: options.seed }),
  };
}
