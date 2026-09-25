import {
  CellState,
  DIRECTIONS,
  Direction,
  Grid,
  Position,
  PuzzleDefinition,
  RailCell,
  RailConnections,
} from './types';

export type ClueStatus = 'under' | 'match' | 'over';

export type ClueCount = {
  actual: number;
  target: number;
  status: ClueStatus;
};

export type RuleViolationCode =
  | 'malformed-rail'
  | 'forced-cell-changed'
  | 'forbidden-exit'
  | 'missing-endpoint'
  | 'broken-connection'
  | 'wrong-clue'
  | 'loop'
  | 'disconnected-path'
  | 'wrong-endpoint';

export type RuleViolation = {
  code: RuleViolationCode;
  message: string;
  position?: Position;
  definite: boolean;
};

export type GridStatus = 'incomplete' | 'invalid' | 'solved';

export type GridAnalysis = {
  status: GridStatus;
  isSolved: boolean;
  isComplete: boolean;
  rowCounts: ClueCount[];
  columnCounts: ClueCount[];
  violations: RuleViolation[];
  railCount: number;
  pendingConnections: boolean;
  pathConnected: boolean;
};

export type PuzzleValidation = {
  valid: boolean;
  errors: string[];
};

const DELTAS: Record<Direction, Position> = {
  north: { row: -1, column: 0 },
  east: { row: 0, column: 1 },
  south: { row: 1, column: 0 },
  west: { row: 0, column: -1 },
};

const OPPOSITE: Record<Direction, Direction> = {
  north: 'south',
  east: 'west',
  south: 'north',
  west: 'east',
};

export function cellKey(position: Position): string {
  return `${position.row}:${position.column}`;
}

export function indexForPosition(
  puzzle: Pick<PuzzleDefinition, 'columns'>,
  position: Position,
): number {
  return position.row * puzzle.columns + position.column;
}

export function positionForIndex(
  puzzle: Pick<PuzzleDefinition, 'columns'>,
  index: number,
): Position {
  return {
    row: Math.floor(index / puzzle.columns),
    column: index % puzzle.columns,
  };
}

export function isInside(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
  position: Position,
): boolean {
  return (
    position.row >= 0 &&
    position.row < puzzle.rows &&
    position.column >= 0 &&
    position.column < puzzle.columns
  );
}

export function move(position: Position, direction: Direction): Position {
  const delta = DELTAS[direction];
  return {
    row: position.row + delta.row,
    column: position.column + delta.column,
  };
}

export function oppositeDirection(direction: Direction): Direction {
  return OPPOSITE[direction];
}

export function isDirection(value: unknown): value is Direction {
  return typeof value === 'string' && DIRECTIONS.includes(value as Direction);
}

export function hasConnection(
  cell: CellState | undefined,
  direction: Direction,
): boolean {
  return cell?.kind === 'rail' && cell.connections.includes(direction);
}

export function isRailCell(cell: CellState | undefined): cell is RailCell {
  return cell?.kind === 'rail';
}

export function isUndecidedCell(cell: CellState | undefined): boolean {
  return (
    cell?.kind === 'unknown' ||
    cell?.kind === 'uncertain' ||
    cell?.kind === 'placeholder'
  );
}

export function isValidConnections(value: unknown): value is RailConnections {
  if (!Array.isArray(value) || value.length !== 2) {
    return false;
  }

  const [first, second] = value;
  return (
    typeof first === 'string' &&
    typeof second === 'string' &&
    DIRECTIONS.includes(first as Direction) &&
    DIRECTIONS.includes(second as Direction) &&
    first !== second
  );
}

export function normalizeConnections(value: unknown): RailConnections | null {
  return isValidConnections(value)
    ? ([value[0], value[1]] as RailConnections)
    : null;
}

export function sameConnections(
  first: RailConnections | undefined,
  second: RailConnections | undefined,
): boolean {
  if (!first || !second) {
    return false;
  }

  return (
    first.length === second.length &&
    first.every((direction) => second.includes(direction))
  );
}

export function sameCell(
  first: CellState | undefined,
  second: CellState | undefined,
): boolean {
  if (!first || !second || first.kind !== second.kind) {
    return first === second;
  }
  if (first.kind === 'placeholder') {
    return second.kind === 'placeholder' && first.incoming === second.incoming;
  }
  if (first.kind === 'rail') {
    return second.kind === 'rail' && sameConnections(first.connections, second.connections);
  }
  return true;
}

export function getForcedCell(
  puzzle: PuzzleDefinition,
  position: Position,
) {
  return puzzle.forcedCells?.find(
    (forcedCell) => cellKey(forcedCell.position) === cellKey(position),
  );
}

export function isFixedCell(puzzle: PuzzleDefinition, index: number): boolean {
  return Boolean(getForcedCell(puzzle, positionForIndex(puzzle, index)));
}

export function isRailPlacementInvalid(
  puzzle: PuzzleDefinition,
  grid: Grid,
  index: number,
): boolean {
  const cell = grid[index];
  if (!isRailCell(cell)) {
    return false;
  }
  if (!isValidConnections(cell.connections)) {
    return true;
  }

  const position = positionForIndex(puzzle, index);
  const forcedCell = getForcedCell(puzzle, position);
  if (forcedCell && !sameConnections(cell.connections, forcedCell.connections)) {
    return true;
  }

  for (const direction of cell.connections) {
    const next = move(position, direction);
    if (!isInside(puzzle, next)) {
      const isExpectedEndpoint =
        (cellKey(position) === cellKey(puzzle.entry.position) &&
          direction === puzzle.entry.side) ||
        (cellKey(position) === cellKey(puzzle.exit.position) &&
          direction === puzzle.exit.side);
      if (!isExpectedEndpoint) {
        return true;
      }
      continue;
    }

    const nextCell = grid[indexForPosition(puzzle, next)];
    if (nextCell?.kind === 'empty') {
      return true;
    }
    if (isRailCell(nextCell) && !hasConnection(nextCell, oppositeDirection(direction))) {
      return true;
    }
  }

  for (const direction of DIRECTIONS) {
    const next = move(position, direction);
    if (!isInside(puzzle, next)) {
      continue;
    }

    const nextCell = grid[indexForPosition(puzzle, next)];
    if (
      isRailCell(nextCell) &&
      hasConnection(nextCell, oppositeDirection(direction)) &&
      !cell.connections.includes(direction)
    ) {
      return true;
    }
  }

  for (const endpoint of [puzzle.entry, puzzle.exit]) {
    if (
      cellKey(position) === cellKey(endpoint.position) &&
      !hasConnection(cell, endpoint.side)
    ) {
      return true;
    }
  }

  return false;
}

export function createInitialGrid(puzzle: PuzzleDefinition): Grid {
  const grid: Grid = Array.from({ length: puzzle.rows * puzzle.columns }, () => ({
    kind: 'unknown' as const,
  }));

  for (const forcedCell of puzzle.forcedCells ?? []) {
    const index = indexForPosition(puzzle, forcedCell.position);
    if (index >= 0 && index < grid.length) {
      grid[index] = {
        kind: 'rail',
        connections: forcedCell.connections,
      };
    }
  }

  return grid;
}

export function normalizeGrid(
  puzzle: PuzzleDefinition,
  candidate: unknown,
): Grid {
  const initial = createInitialGrid(puzzle);
  if (!Array.isArray(candidate) || candidate.length !== initial.length) {
    return initial;
  }

  const grid: Grid = candidate.map((cell, index) => {
    const fallback = initial[index] ?? { kind: 'unknown' as const };
    if (!cell || typeof cell !== 'object') {
      return fallback;
    }

    const value = cell as {
      kind?: unknown;
      connections?: unknown;
      incoming?: unknown;
    };
    if (value.kind === 'unknown') {
      return { kind: 'unknown' as const };
    }
    if (value.kind === 'empty') {
      return { kind: 'empty' as const };
    }
    if (value.kind === 'uncertain') {
      return { kind: 'uncertain' as const };
    }
    if (value.kind === 'placeholder') {
      return isDirection(value.incoming)
        ? { kind: 'placeholder' as const, incoming: value.incoming }
        : fallback;
    }
    const connections = normalizeConnections(value.connections);
    return connections
      ? { kind: 'rail' as const, connections }
      : fallback;
  });

  for (const forcedCell of puzzle.forcedCells ?? []) {
    const index = indexForPosition(puzzle, forcedCell.position);
    if (index >= 0 && index < grid.length) {
      grid[index] = {
        kind: 'rail',
        connections: forcedCell.connections,
      };
    }
  }

  return grid;
}

function clueCount(actual: number, target: number): ClueCount {
  return {
    actual,
    target,
    status: actual === target ? 'match' : actual > target ? 'over' : 'under',
  };
}

export function countRails(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
  grid: Grid,
): { rows: number[]; columns: number[]; total: number } {
  const rows = Array.from({ length: puzzle.rows }, () => 0);
  const columns = Array.from({ length: puzzle.columns }, () => 0);

  grid.forEach((cell, index) => {
    if (cell.kind !== 'rail' && cell.kind !== 'placeholder') {
      return;
    }
    const position = positionForIndex(puzzle, index);
    rows[position.row] += 1;
    columns[position.column] += 1;
  });

  return {
    rows,
    columns,
    total: rows.reduce((sum, count) => sum + count, 0),
  };
}

function violation(
  code: RuleViolationCode,
  message: string,
  definite: boolean,
  position?: Position,
): RuleViolation {
  return { code, message, definite, ...(position ? { position } : {}) };
}

type GraphEdge =
  | { kind: 'cell'; index: number }
  | { kind: 'entry' }
  | { kind: 'exit' };

function graphEdges(
  puzzle: PuzzleDefinition,
  grid: Grid,
  index: number,
): GraphEdge[] {
  const cell = grid[index];
  if (!isRailCell(cell)) {
    return [];
  }

  const position = positionForIndex(puzzle, index);
  return cell.connections.flatMap((direction): GraphEdge[] => {
    const next = move(position, direction);
    if (!isInside(puzzle, next)) {
      if (
        cellKey(position) === cellKey(puzzle.entry.position) &&
        direction === puzzle.entry.side
      ) {
        return [{ kind: 'entry' as const }];
      }
      if (
        cellKey(position) === cellKey(puzzle.exit.position) &&
        direction === puzzle.exit.side
      ) {
        return [{ kind: 'exit' as const }];
      }
      return [];
    }

    const nextIndex = indexForPosition(puzzle, next);
    const nextCell = grid[nextIndex];
    return hasConnection(nextCell, oppositeDirection(direction))
      ? [{ kind: 'cell' as const, index: nextIndex }]
      : [];
  });
}

function checkPath(
  puzzle: PuzzleDefinition,
  grid: Grid,
  railCount: number,
): { connected: boolean; violations: RuleViolation[] } {
  const violations: RuleViolation[] = [];
  const start = indexForPosition(puzzle, puzzle.entry.position);
  const startCell = grid[start];
  if (!isRailCell(startCell) || !hasConnection(startCell, puzzle.entry.side)) {
    return { connected: false, violations };
  }

  const visited = new Set<number>();
  let current = start;
  let incoming: GraphEdge | undefined = { kind: 'entry' };
  let reachedExit = false;

  while (true) {
    if (visited.has(current)) {
      violations.push(
        violation(
          'loop',
          'Le chemin contient une boucle.',
          true,
          positionForIndex(puzzle, current),
        ),
      );
      break;
    }

    visited.add(current);
    const edges = graphEdges(puzzle, grid, current).filter((edge) => {
      if (incoming?.kind === 'entry' && edge.kind === 'entry') {
        return false;
      }
      if (incoming?.kind === 'cell' && edge.kind === 'cell') {
        return edge.index !== incoming.index;
      }
      return true;
    });

    if (edges.length !== 1) {
      violations.push(
        violation(
          'broken-connection',
          'Le chemin ne peut pas être suivi sans interruption.',
          true,
          positionForIndex(puzzle, current),
        ),
      );
      break;
    }

    const [next] = edges;
    if (!next) {
      break;
    }
    if (next.kind === 'exit') {
      reachedExit = true;
      break;
    }
    if (next.kind === 'entry') {
      violations.push(
        violation(
          'wrong-endpoint',
          'Le chemin revient à son entrée.',
          true,
          positionForIndex(puzzle, current),
        ),
      );
      break;
    }

    incoming = { kind: 'cell', index: current };
    current = next.index;
  }

  if (reachedExit && visited.size !== railCount) {
    violations.push(
      violation(
        'disconnected-path',
        'Tous les rails doivent appartenir au même chemin.',
        true,
      ),
    );
  }

  return {
    connected: reachedExit && visited.size === railCount,
    violations,
  };
}

export function analyzeGrid(
  puzzle: PuzzleDefinition,
  grid: Grid,
): GridAnalysis {
  const counts = countRails(puzzle, grid);
  const rowCounts = counts.rows.map((actual, index) =>
    clueCount(actual, puzzle.rowClues[index] ?? 0),
  );
  const columnCounts = counts.columns.map((actual, index) =>
    clueCount(actual, puzzle.columnClues[index] ?? 0),
  );
  const violations: RuleViolation[] = [];
  let pendingConnections = false;

  for (const [index, cell] of grid.entries()) {
    if (cell.kind === 'placeholder') {
      pendingConnections = true;
      continue;
    }
    if (cell.kind !== 'rail') {
      continue;
    }

    const position = positionForIndex(puzzle, index);
    if (!isValidConnections(cell.connections)) {
      violations.push(
        violation('malformed-rail', 'Ce rail est mal orienté.', true, position),
      );
      continue;
    }

    const forcedCell = getForcedCell(puzzle, position);
    if (!forcedCell || !sameConnections(cell.connections, forcedCell.connections)) {
      if (forcedCell) {
        violations.push(
          violation(
            'forced-cell-changed',
            'Cette case imposée ne peut pas être modifiée.',
            true,
            position,
          ),
        );
      }
    }

    for (const direction of cell.connections) {
      const next = move(position, direction);
      if (!isInside(puzzle, next)) {
        const isExpectedEndpoint =
          (cellKey(position) === cellKey(puzzle.entry.position) &&
            direction === puzzle.entry.side) ||
          (cellKey(position) === cellKey(puzzle.exit.position) &&
            direction === puzzle.exit.side);
        if (!isExpectedEndpoint) {
          violations.push(
            violation(
              'forbidden-exit',
              'Un rail sort par un côté non prévu.',
              true,
              position,
            ),
          );
        }
        continue;
      }

      const nextIndex = indexForPosition(puzzle, next);
      const nextCell = grid[nextIndex];
      if (!isRailCell(nextCell)) {
        if (isUndecidedCell(nextCell)) {
          pendingConnections = true;
        } else {
          violations.push(
            violation(
              'broken-connection',
              'Un rail rejoint une case marquée vide.',
              true,
              position,
            ),
          );
        }
      } else if (!hasConnection(nextCell, oppositeDirection(direction))) {
        violations.push(
          violation(
            'broken-connection',
            'Les connexions de deux cases voisines ne correspondent pas.',
            true,
            position,
          ),
        );
      }
    }
  }

  for (const endpoint of [puzzle.entry, puzzle.exit]) {
    const index = indexForPosition(puzzle, endpoint.position);
    const cell = grid[index];
    if (!isRailCell(cell)) {
      if (isUndecidedCell(cell)) {
        pendingConnections = true;
      } else {
        violations.push(
          violation(
            'missing-endpoint',
            'L’entrée et la sortie doivent être reliées.',
            true,
            endpoint.position,
          ),
        );
      }
    } else if (!hasConnection(cell, endpoint.side)) {
      violations.push(
        violation(
          'wrong-endpoint',
          'Le rail ne rejoint pas le bon côté de la grille.',
          true,
          endpoint.position,
        ),
      );
    }
  }

  rowCounts.forEach((count, index) => {
    if (count.status === 'over') {
      violations.push(
        violation(
          'wrong-clue',
          `La ligne ${index + 1} dépasse son indice.`,
          true,
        ),
      );
    }
  });
  columnCounts.forEach((count, index) => {
    if (count.status === 'over') {
      violations.push(
        violation(
          'wrong-clue',
          `La colonne ${index + 1} dépasse son indice.`,
          true,
        ),
      );
    }
  });

  const hasDefiniteViolation = violations.some((item) => item.definite);
  const allCountsMatch =
    rowCounts.every((count) => count.status === 'match') &&
    columnCounts.every((count) => count.status === 'match');
  const path =
    pendingConnections || hasDefiniteViolation
      ? { connected: false, violations: [] as RuleViolation[] }
      : checkPath(puzzle, grid, counts.total);
  violations.push(...path.violations);

  const isSolved =
    !pendingConnections &&
    !violations.some((item) => item.definite) &&
    allCountsMatch &&
    path.connected;
  const isComplete = !pendingConnections && allCountsMatch && path.connected;
  const status: GridStatus = isSolved
    ? 'solved'
    : violations.some((item) => item.definite)
      ? 'invalid'
      : 'incomplete';

  return {
    status,
    isSolved,
    isComplete,
    rowCounts,
    columnCounts,
    violations,
    railCount: counts.total,
    pendingConnections,
    pathConnected: path.connected,
  };
}

export function validateGrid(
  puzzle: PuzzleDefinition,
  grid: Grid,
): GridAnalysis {
  return analyzeGrid(puzzle, grid);
}

export function validatePuzzleDefinition(
  puzzle: PuzzleDefinition,
): PuzzleValidation {
  const errors: string[] = [];
  if (!puzzle.id) {
    errors.push('Le puzzle doit avoir un identifiant.');
  }
  if (!Number.isInteger(puzzle.rows) || puzzle.rows <= 0) {
    errors.push('Le nombre de lignes est invalide.');
  }
  if (!Number.isInteger(puzzle.columns) || puzzle.columns <= 0) {
    errors.push('Le nombre de colonnes est invalide.');
  }
  if (puzzle.rowClues.length !== puzzle.rows) {
    errors.push('Le nombre d’indices de lignes est incorrect.');
  }
  if (puzzle.columnClues.length !== puzzle.columns) {
    errors.push('Le nombre d’indices de colonnes est incorrect.');
  }

  puzzle.rowClues.forEach((clue, index) => {
    if (!Number.isInteger(clue) || clue < 0 || clue > puzzle.columns) {
      errors.push(`L’indice de la ligne ${index + 1} est invalide.`);
    }
  });
  puzzle.columnClues.forEach((clue, index) => {
    if (!Number.isInteger(clue) || clue < 0 || clue > puzzle.rows) {
      errors.push(`L’indice de la colonne ${index + 1} est invalide.`);
    }
  });

  const rowSum = puzzle.rowClues.reduce((sum, clue) => sum + clue, 0);
  const columnSum = puzzle.columnClues.reduce((sum, clue) => sum + clue, 0);
  if (rowSum !== columnSum) {
    errors.push('Les sommes des indices ne correspondent pas.');
  }

  for (const endpoint of [puzzle.entry, puzzle.exit]) {
    if (!isInside(puzzle, endpoint.position)) {
      errors.push('Une entrée ou une sortie est hors de la grille.');
    } else if (isInside(puzzle, move(endpoint.position, endpoint.side))) {
      errors.push('Une entrée ou une sortie doit ouvrir vers l’extérieur.');
    }
  }
  if (cellKey(puzzle.entry.position) === cellKey(puzzle.exit.position)) {
    errors.push('L’entrée et la sortie doivent être sur deux cases différentes.');
  }

  const forcedKeys = new Set<string>();
  for (const forcedCell of puzzle.forcedCells ?? []) {
    const key = cellKey(forcedCell.position);
    if (forcedKeys.has(key)) {
      errors.push(`La case imposée ${key} est dupliquée.`);
    }
    forcedKeys.add(key);
    if (!isInside(puzzle, forcedCell.position)) {
      errors.push(`La case imposée ${key} est hors de la grille.`);
    }
    if (!isValidConnections(forcedCell.connections)) {
      errors.push(`La case imposée ${key} contient un rail invalide.`);
    }
  }

  return { valid: errors.length === 0, errors };
}
