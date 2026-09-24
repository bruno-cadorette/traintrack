import { isInside, move } from '../game/rules';
import {
  DIRECTIONS,
  Direction,
  Endpoint,
  Position,
  PuzzleDefinition,
} from '../game/types';

export type RandomPuzzleOptions = {
  id: string;
  rows: number;
  columns: number;
  forcedCheckpointCount?: number;
  random?: () => number;
};

const MAX_WALK_ATTEMPTS = 64;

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

export function generateRandomPuzzle({
  id,
  rows,
  columns,
  forcedCheckpointCount = 0,
  random = Math.random,
}: RandomPuzzleOptions): PuzzleDefinition {
  if (!Number.isInteger(rows) || rows <= 0 || !Number.isInteger(columns) || columns <= 0) {
    throw new RangeError('Les dimensions de la grille doivent être des entiers positifs.');
  }
  if (rows * columns < 2) {
    throw new RangeError('La grille doit contenir au moins deux cases pour relier entrée et sortie.');
  }
  if (!id.trim()) {
    throw new Error('Le puzzle doit avoir un identifiant.');
  }
  if (!Number.isInteger(forcedCheckpointCount) || forcedCheckpointCount < 0) {
    throw new RangeError('Le nombre de points de contrôle doit être un entier positif ou nul.');
  }

  const ports = boundaryPorts(rows, columns);
  const minimumPathLength = Math.min(
    rows * columns,
    Math.max(3, Math.ceil((rows + columns) / 2)),
  );
  let entry: Endpoint | undefined;
  let path: Position[] | undefined;

  for (let attempt = 0; attempt < MAX_WALK_ATTEMPTS; attempt += 1) {
    entry = ports[randomIndex(ports.length, random)];
    if (!entry) {
      continue;
    }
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
  }

  const exitPosition = path[path.length - 1];
  const firstStep = path[1];
  const previousToExit = path[path.length - 2];
  if (!exitPosition || !firstStep || !previousToExit) {
    throw new Error('La marche aléatoire n’a produit aucun chemin.');
  }
  const exit = randomPortAt(ports, exitPosition, random);

  const rowClues = Array.from({ length: rows }, () => 0);
  const columnClues = Array.from({ length: columns }, () => 0);
  for (const position of path) {
    rowClues[position.row] += 1;
    columnClues[position.column] += 1;
  }

  const forcedCells = [
    {
      position: entry.position,
      connections: [entry.side, directionTo(entry.position, firstStep)] as const,
    },
    {
      position: exitPosition,
      connections: [directionTo(exitPosition, previousToExit), exit.side] as const,
    },
  ];
  const checkpointCount = Math.min(forcedCheckpointCount, path.length - 2);
  for (let checkpoint = 1; checkpoint <= checkpointCount; checkpoint += 1) {
    const pathIndex = Math.round(
      (checkpoint * (path.length - 1)) / (checkpointCount + 1),
    );
    const position = path[pathIndex];
    const previous = path[pathIndex - 1];
    const next = path[pathIndex + 1];
    if (!position || !previous || !next) {
      continue;
    }

    forcedCells.push({
      position,
      connections: [directionTo(position, previous), directionTo(position, next)],
    });
  }

  return {
    id,
    rows,
    columns,
    rowClues,
    columnClues,
    entry,
    exit,
    forcedCells,
  };
}
