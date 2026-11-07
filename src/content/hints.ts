import {
  analyzeGrid,
  connectionsOf,
  countsTowardClue,
  createInitialGrid,
  getTerrain,
  getTerrainMap,
  hasConnection,
  indexForPosition,
  isFixedCell,
  isInside,
  isTrackCell,
  lineIndices,
  move,
  oppositeDirection,
  positionForIndex,
  RuleViolationCode,
  sameCell,
  sameConnections,
} from '../game/rules';
import { AppLanguage, DEFAULT_LANGUAGE } from '../app/locale';
import {
  CellState,
  DIRECTIONS,
  Direction,
  Grid,
  Position,
  PuzzleDefinition,
  RailConnections,
} from '../game/types';
import { findPuzzleSolutions, PuzzlePathStep } from './solutionValidator';

export type PuzzleHint = {
  title: string;
  explanation: string;
  position?: Position;
  /**
   * What the hint puts on its cell: an "undecided" mark where track is sure
   * to go, an X where the cell must stay empty, a rail once its way is known,
   * or an empty cell to take a wrong mark back.
   */
  mark?: CellState;
};

const UNDECIDED: CellState = { kind: 'uncertain' };
const CROSSED: CellState = { kind: 'empty' };
const CLEARED: CellState = { kind: 'unknown' };

/** The change a hint makes on the board, if it still changes anything. */
export function getHintAction(
  puzzle: PuzzleDefinition,
  grid: Grid,
  hint: PuzzleHint,
): { index: number; cell: CellState } | undefined {
  if (!hint.position || !hint.mark || !isInside(puzzle, hint.position)) {
    return undefined;
  }
  const index = indexForPosition(puzzle, hint.position);
  if (isFixedCell(puzzle, index) || sameCell(grid[index], hint.mark)) {
    return undefined;
  }
  return { index, cell: hint.mark };
}

type HintCandidate = {
  hint: PuzzleHint;
  priority: number;
};

type ClueLine = {
  axis: 'row' | 'column';
  index: number;
  target: number;
  cellIndices: number[];
};

const HINT_PRIORITIES = {
  lineDeduction: 200,
  deadEnd: 230,
  station: 240,
  forcedNeighbors: 245,
  pathContinuation: 250,
  extremeClue: 300,
  singleUnknown: 400,
} as const;

const FRENCH_DIRECTION_LABELS: Record<Direction, string> = {
  north: 'le haut',
  east: 'la droite',
  south: 'le bas',
  west: 'la gauche',
};

const ENGLISH_DIRECTION_LABELS: Record<Direction, string> = {
  north: 'up',
  east: 'right',
  south: 'down',
  west: 'left',
};

function directionLabel(direction: Direction, language: AppLanguage): string {
  return language === 'fr'
    ? FRENCH_DIRECTION_LABELS[direction]
    : ENGLISH_DIRECTION_LABELS[direction];
}

function axisLabel(axis: ClueLine['axis'], language: AppLanguage): string {
  if (language === 'fr') {
    return axis === 'row' ? 'ligne' : 'colonne';
  }
  return axis;
}

/** Counts toward the clues, as on the board: "undecided" marks included. */
function isCountedTrack(cell: Grid[number] | undefined): boolean {
  return countsTowardClue(cell);
}

/**
 * A cell nothing is said about yet. A cell marked "undecided" already holds
 * the player's (or a previous hint's) bet on a rail, so hints look past it.
 */
function isUndecided(cell: Grid[number] | undefined): boolean {
  return cell?.kind === 'unknown';
}

function locationLabel(
  position: Position,
  language: AppLanguage = DEFAULT_LANGUAGE,
): string {
  return language === 'fr'
    ? `ligne ${position.row + 1}, colonne ${position.column + 1}`
    : `row ${position.row + 1}, column ${position.column + 1}`;
}

function railCountLabel(
  count: number,
  language: AppLanguage = DEFAULT_LANGUAGE,
): string {
  const unit = language === 'fr' ? 'rail' : 'track piece';
  return `${count} ${unit}${count === 1 ? '' : 's'}`;
}

function getClueLines(puzzle: PuzzleDefinition): ClueLine[] {
  const rows = puzzle.rowClues.map((target, row) => ({
    axis: 'row' as const,
    index: row,
    target,
    cellIndices: Array.from(
      { length: puzzle.columns },
      (_, column) => row * puzzle.columns + column,
    ),
  }));
  const columns = puzzle.columnClues.map((target, column) => ({
    axis: 'column' as const,
    index: column,
    target,
    cellIndices: Array.from(
      { length: puzzle.rows },
      (_, row) => row * puzzle.columns + column,
    ),
  }));

  return [...rows, ...columns];
}

function getLineHintCandidates(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage,
): HintCandidate[] {
  return getClueLines(puzzle).flatMap((line) => {
    const trackCount = line.cellIndices.filter((index) =>
      isCountedTrack(grid[index]),
    ).length;
    const undecidedIndices = line.cellIndices.filter((index) =>
      isUndecided(grid[index]),
    );
    if (undecidedIndices.length === 0) {
      return [];
    }

    const remaining = line.target - trackCount;
    const kind =
      remaining === 0
        ? 'empty'
        : remaining === undecidedIndices.length
          ? 'rail'
          : undefined;
    if (!kind) {
      return [];
    }

    const index = undecidedIndices[0];
    if (index === undefined) {
      return [];
    }

    const position = positionForIndex(puzzle, index);
    const localizedAxis = axisLabel(line.axis, language);
    const lineName = `${localizedAxis} ${line.index + 1}`;
    const englishLineName = `${localizedAxis.charAt(0).toUpperCase()}${localizedAxis.slice(1)} ${line.index + 1}`;
    const cellName = locationLabel(position, language);
    const lineLength = line.cellIndices.length;
    let explanation: string;

    if (line.target === 0) {
      explanation =
        language === 'fr'
          ? `L’indice de la ${localizedAxis} ${line.index + 1} est 0 : aucun rail ne peut s’y trouver. La case ${cellName} doit donc rester vide.`
          : `The clue for ${localizedAxis} ${line.index + 1} is 0, so no track can go there. Cell ${cellName} must stay empty.`;
    } else if (line.target === lineLength) {
      explanation =
        language === 'fr'
          ? `La ${lineName} demande ${railCountLabel(line.target, language)} pour ${lineLength} cases. Elle doit donc être entièrement parcourue : place un rail en ${cellName}.`
          : `${englishLineName} calls for ${railCountLabel(line.target, language)} across ${lineLength} cells. Every cell must be part of the route: place a track piece at ${cellName}.`;
    } else if (kind === 'empty') {
      const placedTracks =
        language === 'fr'
          ? trackCount === 1
            ? 'le rail déjà posé'
            : `${trackCount} rails déjà posés`
          : trackCount === 1
            ? 'the track piece already placed'
            : `${trackCount} track pieces already placed`;
      explanation =
        language === 'fr'
          ? `La ${lineName} demande ${railCountLabel(line.target, language)}. Son quota est déjà atteint par ${placedTracks} : la case ${cellName} doit rester vide.`
          : `${englishLineName} calls for ${railCountLabel(line.target, language)}. Its quota is already met by ${placedTracks}, so cell ${cellName} must stay empty.`;
    } else {
      explanation =
        language === 'fr'
          ? `La ${lineName} demande ${railCountLabel(line.target, language)}. Il en manque ${remaining}, et il reste précisément ${undecidedIndices.length} cases indéterminées. Elles doivent donc toutes contenir un rail, notamment en ${cellName}.`
          : `${englishLineName} calls for ${railCountLabel(line.target, language)}. ${remaining} more are needed, and exactly ${undecidedIndices.length} cells remain undecided. Each must contain a track piece, including ${cellName}.`;
    }

    const isSingleChoice = undecidedIndices.length === 1;
    const isExtremeClue = line.target === 0 || line.target === lineLength;
    return [
      {
        hint: {
          title:
            language === 'fr'
              ? kind === 'rail'
                ? 'Un rail est obligatoire ici'
                : 'Cette case doit rester vide'
              : kind === 'rail'
                ? 'A track piece is required here'
                : 'This cell must stay empty',
          explanation,
          position,
          mark: kind === 'rail' ? UNDECIDED : CROSSED,
        },
        priority:
          (isSingleChoice ? HINT_PRIORITIES.singleUnknown : 0) +
          (isExtremeClue ? HINT_PRIORITIES.extremeClue : 0) +
          HINT_PRIORITIES.lineDeduction,
      },
    ];
  });
}

function getRailConnectionHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage,
): HintCandidate | undefined {
  const startIndices = [
    indexForPosition(puzzle, puzzle.entry.position),
    indexForPosition(puzzle, puzzle.exit.position),
    ...(puzzle.forcedCells ?? []).map(({ position }) =>
      indexForPosition(puzzle, position),
    ),
    ...grid.flatMap((cell, index) => (isTrackCell(cell) ? [index] : [])),
  ];
  const visited = new Set<number>();

  for (const startIndex of startIndices) {
    if (!isTrackCell(grid[startIndex]) || visited.has(startIndex)) {
      continue;
    }

    const queue = [startIndex];
    while (queue.length > 0) {
      const index = queue.shift();
      if (index === undefined) {
        continue;
      }
      const cell = grid[index];
      if (!isTrackCell(cell) || visited.has(index)) {
        continue;
      }
      visited.add(index);
      const position = positionForIndex(puzzle, index);

      for (const direction of connectionsOf(cell)) {
        const nextPosition = move(position, direction);
        if (!isInside(puzzle, nextPosition)) {
          continue;
        }

        const nextIndex = indexForPosition(puzzle, nextPosition);
        const nextCell = grid[nextIndex];
        if (isUndecided(nextCell)) {
          const currentLocation = locationLabel(position, language);
          const nextLocation = locationLabel(nextPosition, language);
          const localizedDirection = directionLabel(direction, language);
          return {
            hint: {
              title:
                language === 'fr'
                  ? 'Le trajet doit continuer'
                  : 'The path must continue',
              explanation:
                language === 'fr'
                  ? `Le rail en ${currentLocation} est orienté vers ${localizedDirection}. Pour garder un chemin continu, la case ${nextLocation} doit aussi contenir un rail raccordé.`
                  : `The track at ${currentLocation} points ${localizedDirection}. To keep the path continuous, cell ${nextLocation} must also contain a connected track piece.`,
              position: nextPosition,
              mark: UNDECIDED,
            },
            priority: HINT_PRIORITIES.pathContinuation,
          };
        }

        if (
          isTrackCell(nextCell) &&
          hasConnection(nextCell, oppositeDirection(direction)) &&
          !visited.has(nextIndex)
        ) {
          queue.push(nextIndex);
        }
      }
    }
  }

  return undefined;
}

function getPlaceholderHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage,
): HintCandidate | undefined {
  for (const [index, cell] of grid.entries()) {
    if (cell.kind !== 'placeholder') {
      continue;
    }

    const position = positionForIndex(puzzle, index);
    const onIce = getTerrain(puzzle, index) === 'ice';
    const possibleNextCells = DIRECTIONS.flatMap((direction) => {
      if (
        direction === cell.incoming ||
        (onIce && direction !== oppositeDirection(cell.incoming))
      ) {
        return [];
      }
      const nextPosition = move(position, direction);
      if (!isInside(puzzle, nextPosition)) {
        return [];
      }

      const nextIndex = indexForPosition(puzzle, nextPosition);
      const nextCell = grid[nextIndex];
      if (
        isUndecided(nextCell) ||
        nextCell?.kind === 'uncertain' ||
        (nextCell?.kind === 'placeholder' &&
          nextCell.incoming === oppositeDirection(direction)) ||
        (isTrackCell(nextCell) &&
          hasConnection(nextCell, oppositeDirection(direction)))
      ) {
        return [{ nextCell, nextPosition }];
      }
      return [];
    });

    if (possibleNextCells.length !== 1) {
      continue;
    }

    const next = possibleNextCells[0];
    if (!next || !isUndecided(next.nextCell)) {
      continue;
    }

    return {
      hint: {
        title:
          language === 'fr'
            ? 'Prolonge le chemin provisoire'
            : 'Extend the temporary path',
        explanation:
          language === 'fr'
            ? `Le rail provisoire en ${locationLabel(position, language)} arrive depuis ${directionLabel(cell.incoming, language)}. Il ne peut pas revenir sur ses pas et la seule case libre pour continuer est ${locationLabel(next.nextPosition, language)}.`
            : `The temporary track at ${locationLabel(position, language)} enters from ${directionLabel(cell.incoming, language)}. It cannot double back, and the only free cell to continue through is ${locationLabel(next.nextPosition, language)}.`,
        position: next.nextPosition,
        mark: UNDECIDED,
      },
      priority: HINT_PRIORITIES.pathContinuation,
    };
  }

  return undefined;
}

function getStationHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage,
): HintCandidate | undefined {
  for (const [index, terrain] of getTerrainMap(puzzle)) {
    if (terrain !== 'station' || !isUndecided(grid[index])) {
      continue;
    }
    const position = positionForIndex(puzzle, index);
    return {
      hint: {
        title: language === 'fr' ? 'Le train dessert cette gare' : 'The train stops at this station',
        explanation:
          language === 'fr'
            ? `Le trajet doit passer par chaque gare. La case ${locationLabel(position, language)} contient donc forcément un rail.`
            : `The route must go through every station, so cell ${locationLabel(position, language)} is sure to hold a track piece.`,
        position,
        mark: UNDECIDED,
      },
      priority: HINT_PRIORITIES.station,
    };
  }
  return undefined;
}

/** Whether the cell can still hold track that reaches its neighbor on that side. */
function canReach(
  puzzle: PuzzleDefinition,
  grid: Grid,
  position: Position,
  direction: Direction,
): boolean {
  const next = move(position, direction);
  if (!isInside(puzzle, next)) {
    return [puzzle.entry, puzzle.exit].some(
      (endpoint) =>
        endpoint.side === direction &&
        endpoint.position.row === position.row &&
        endpoint.position.column === position.column,
    );
  }
  const neighbor = grid[indexForPosition(puzzle, next)];
  if (!neighbor || neighbor.kind === 'empty') {
    return false;
  }
  if (neighbor.kind === 'rail') {
    return hasConnection(neighbor, oppositeDirection(direction));
  }
  if (neighbor.kind === 'placeholder') {
    // Its one open end may still turn this way, unless ice keeps it straight.
    return getTerrain(puzzle, indexForPosition(puzzle, next)) === 'ice'
      ? neighbor.incoming === direction
      : true;
  }
  return true;
}

/** The sides the track of a cell can leave through, ice keeping it straight. */
function possibleSides(
  puzzle: PuzzleDefinition,
  grid: Grid,
  index: number,
): Direction[] {
  const position = positionForIndex(puzzle, index);
  const sides = DIRECTIONS.filter((direction) =>
    canReach(puzzle, grid, position, direction),
  );
  if (getTerrain(puzzle, index) === 'ice') {
    return sides.filter((direction) => sides.includes(oppositeDirection(direction)));
  }
  return sides;
}

/**
 * Track goes in and out of every cell it crosses. A cell sure to hold track
 * with only two ways out forces both neighbors; a cell with fewer than two
 * ways out can't hold any.
 */
function getNeighborHintCandidates(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage,
): HintCandidate[] {
  const candidates: HintCandidate[] = [];
  for (const [index, cell] of grid.entries()) {
    const position = positionForIndex(puzzle, index);
    if (cell.kind === 'unknown') {
      if (possibleSides(puzzle, grid, index).length < 2) {
        candidates.push({
          hint: {
            title:
              language === 'fr' ? 'Cette case est une impasse' : 'This cell is a dead end',
            explanation:
              language === 'fr'
                ? `Un rail doit entrer et sortir de sa case. La case ${locationLabel(position, language)} n’a pas deux voisins par où le trajet pourrait passer : elle reste vide.`
                : `Track has to enter and leave its cell. Cell ${locationLabel(position, language)} doesn’t have two neighbors the route could use, so it stays empty.`,
            position,
            mark: CROSSED,
          },
          priority: HINT_PRIORITIES.deadEnd,
        });
      }
      continue;
    }
    if (cell.kind !== 'uncertain' && cell.kind !== 'crossing') {
      continue;
    }
    const sides =
      cell.kind === 'crossing' ? [...DIRECTIONS] : possibleSides(puzzle, grid, index);
    if (cell.kind === 'uncertain' && sides.length !== 2) {
      continue;
    }
    for (const direction of sides) {
      const next = move(position, direction);
      if (!isInside(puzzle, next) || !isUndecided(grid[indexForPosition(puzzle, next)])) {
        continue;
      }
      const others = sides
        .filter((side) => side !== direction)
        .map((side) => directionLabel(side, language));
      candidates.push({
        hint: {
          title: language === 'fr' ? 'Le trajet doit continuer' : 'The path must continue',
          explanation:
            cell.kind === 'crossing'
              ? language === 'fr'
                ? `Le trajet passe deux fois sur le pont en ${locationLabel(position, language)}, une fois dans chaque sens : ses quatre voisins portent un rail, dont la case ${locationLabel(next, language)}.`
                : `The route goes over the bridge at ${locationLabel(position, language)} twice, once each way, so all four neighbors hold track, including cell ${locationLabel(next, language)}.`
              : language === 'fr'
                ? `La case ${locationLabel(position, language)} est marquée « À définir » : le trajet y passe. Elle ne peut s’ouvrir que vers ${directionLabel(direction, language)} et ${others[0]}, donc la case ${locationLabel(next, language)} porte aussi un rail.`
                : `Cell ${locationLabel(position, language)} is marked “Undecided”, so the route goes through it. It can only open ${directionLabel(direction, language)} and ${others[0]}, so cell ${locationLabel(next, language)} holds track too.`,
          position: next,
          mark: UNDECIDED,
        },
        priority: HINT_PRIORITIES.forcedNeighbors,
      });
    }
  }
  return candidates;
}

const referenceRoutes = new WeakMap<PuzzleDefinition, readonly Position[] | null>();

/**
 * The route hints measure the board against: the one the generator drew, or
 * for a small handmade board, the solver's. None for anything else.
 */
function getReferenceRoute(puzzle: PuzzleDefinition): readonly Position[] | undefined {
  if (puzzle.solution) {
    return puzzle.solution;
  }
  if (!referenceRoutes.has(puzzle)) {
    let route: readonly Position[] | null = null;
    if (puzzle.rows * puzzle.columns <= 25 && (puzzle.bridges?.length ?? 0) === 0) {
      const [path] = findPuzzleSolutions(puzzle, createInitialGrid(puzzle), 1);
      route = path ? path.map((step) => step.position) : null;
    }
    referenceRoutes.set(puzzle, route);
  }
  return referenceRoutes.get(puzzle) ?? undefined;
}

function sideToward(from: Position, to: Position): Direction | undefined {
  return DIRECTIONS.find((direction) => {
    const next = move(from, direction);
    return next.row === to.row && next.column === to.column;
  });
}

/** Cell index → what the reference route lays there. */
function getRouteCells(
  puzzle: PuzzleDefinition,
  route: readonly Position[],
): Map<number, CellState> {
  const cells = new Map<number, CellState>();
  route.forEach((position, step) => {
    const index = indexForPosition(puzzle, position);
    if (cells.has(index) || getTerrain(puzzle, index) === 'bridge') {
      cells.set(index, { kind: 'crossing' });
      return;
    }
    const previous = route[step - 1];
    const next = route[step + 1];
    const incoming = previous ? sideToward(position, previous) : puzzle.entry.side;
    const outgoing = next ? sideToward(position, next) : puzzle.exit.side;
    if (incoming && outgoing) {
      cells.set(index, { kind: 'rail', connections: [incoming, outgoing] });
    }
  });
  return cells;
}

/** Whether what the player put on a cell can't be part of the reference route. */
function contradictsRoute(cell: CellState, expected: CellState | undefined): boolean {
  if (!expected) {
    return cell.kind === 'rail' || cell.kind === 'placeholder' || cell.kind === 'uncertain';
  }
  if (expected.kind !== 'rail') {
    return false;
  }
  if (cell.kind === 'empty') {
    return true;
  }
  if (cell.kind === 'rail') {
    return !sameConnections(cell.connections, expected.connections);
  }
  if (cell.kind === 'placeholder') {
    return !expected.connections.includes(cell.incoming);
  }
  return false;
}

function findContradiction(
  puzzle: PuzzleDefinition,
  grid: Grid,
  routeCells: Map<number, CellState>,
  indices: readonly number[] = grid.map((_, index) => index),
): number | undefined {
  return indices.find((index) => {
    const cell = grid[index];
    return (
      cell !== undefined &&
      !isFixedCell(puzzle, index) &&
      contradictsRoute(cell, routeCells.get(index))
    );
  });
}

function getContradictionHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  routeCells: Map<number, CellState>,
  language: AppLanguage,
): PuzzleHint | undefined {
  const index = findContradiction(puzzle, grid, routeCells);
  if (index === undefined) {
    return undefined;
  }
  const position = positionForIndex(puzzle, index);
  const cell = grid[index];
  const crossedOut = cell?.kind === 'empty';
  return {
    title: language === 'fr' ? 'Cette case est à revoir' : 'This cell needs another look',
    explanation: crossedOut
      ? language === 'fr'
        ? `La case ${locationLabel(position, language)} est barrée, mais le trajet doit y passer. La croix est retirée.`
        : `Cell ${locationLabel(position, language)} is crossed out, but the route has to go through it. The X is removed.`
      : language === 'fr'
        ? `Ce qui est posé en ${locationLabel(position, language)} ne mène pas à la solution : le trajet n’y passe pas de cette façon. La case est effacée.`
        : `What is on cell ${locationLabel(position, language)} doesn’t lead to the solution: the route doesn’t go through it that way. The cell is cleared.`,
    position,
    mark: CLEARED,
  };
}

/** When no deduction is left, the reference route gives the next step away. */
function getRouteHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  route: readonly Position[],
  routeCells: Map<number, CellState>,
  language: AppLanguage,
): PuzzleHint | undefined {
  const onRoute = route.find((position) =>
    isUndecided(grid[indexForPosition(puzzle, position)]),
  );
  if (onRoute) {
    return {
      title: language === 'fr' ? 'Le trajet passe par ici' : 'The route goes through here',
      explanation:
        language === 'fr'
          ? `Plus aucune déduction simple ne se présente. Pour débloquer la partie : le trajet passe par la case ${locationLabel(onRoute, language)}. Elle est marquée « À définir ».`
          : `No simple deduction is left. To get you going: the route goes through cell ${locationLabel(onRoute, language)}. It is marked “Undecided”.`,
      position: onRoute,
      mark: UNDECIDED,
    };
  }

  const offRoute = grid.findIndex(
    (cell, index) => isUndecided(cell) && !routeCells.has(index),
  );
  if (offRoute >= 0) {
    const position = positionForIndex(puzzle, offRoute);
    return {
      title: language === 'fr' ? 'Cette case doit rester vide' : 'This cell must stay empty',
      explanation:
        language === 'fr'
          ? `Toutes les cases du trajet sont trouvées : la case ${locationLabel(position, language)} n’en fait pas partie et reste vide.`
          : `Every cell of the route has been found: cell ${locationLabel(position, language)} isn’t one of them, so it stays empty.`,
      position,
      mark: CROSSED,
    };
  }

  for (const position of route) {
    const index = indexForPosition(puzzle, position);
    const expected = routeCells.get(index);
    if (
      expected?.kind !== 'rail' ||
      isFixedCell(puzzle, index) ||
      sameCell(grid[index], expected)
    ) {
      continue;
    }
    const [first, second] = expected.connections as RailConnections;
    return {
      title: language === 'fr' ? 'Pose le rail' : 'Lay the track',
      explanation:
        language === 'fr'
          ? `Toutes les cases du trajet sont trouvées. En ${locationLabel(position, language)}, le rail relie ${directionLabel(first, language)} et ${directionLabel(second, language)} : il est posé.`
          : `Every cell of the route has been found. At ${locationLabel(position, language)}, the track links ${directionLabel(first, language)} and ${directionLabel(second, language)}: it is laid for you.`,
      position,
      mark: expected,
    };
  }
  return undefined;
}

/** Takes back the cell a correction points to, saying so in the explanation. */
function withClearedCell(
  puzzle: PuzzleDefinition,
  hint: PuzzleHint,
  index: number | undefined,
  language: AppLanguage,
): PuzzleHint {
  if (index === undefined) {
    return hint;
  }
  const position = positionForIndex(puzzle, index);
  return {
    ...hint,
    explanation: `${hint.explanation} ${
      language === 'fr'
        ? `La case ${locationLabel(position, language)} est effacée.`
        : `Cell ${locationLabel(position, language)} is cleared.`
    }`,
    position,
    mark: CLEARED,
  };
}

/** A cell of the line that can be taken back: a wrong one if the route says so. */
function clearableInLine(
  puzzle: PuzzleDefinition,
  grid: Grid,
  indices: readonly number[],
  routeCells: Map<number, CellState> | undefined,
): number | undefined {
  if (routeCells) {
    return findContradiction(puzzle, grid, routeCells, indices);
  }
  const clearable = indices.filter(
    (index) => !isFixedCell(puzzle, index) && isCountedTrack(grid[index]),
  );
  return (
    clearable.find((index) => grid[index]?.kind === 'uncertain') ?? clearable[0]
  );
}

function getCorrectionHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  analysis: ReturnType<typeof analyzeGrid>,
  routeCells: Map<number, CellState> | undefined,
  language: AppLanguage,
): PuzzleHint | undefined {
  const exceededRow = analysis.rowCounts.find((count) => count.status === 'over');
  if (exceededRow) {
    const row = analysis.rowCounts.indexOf(exceededRow);
    return withClearedCell(
      puzzle,
      {
        title:
          language === 'fr'
            ? 'Un indice de ligne est dépassé'
            : 'A row clue has been exceeded',
        explanation:
          language === 'fr'
            ? `La ligne ${row + 1} contient ${railCountLabel(exceededRow.actual, language)}, alors que son indice en demande ${railCountLabel(exceededRow.target, language)}. Il y a trop de rails dans cette ligne.`
            : `Row ${row + 1} contains ${railCountLabel(exceededRow.actual, language)}, but its clue calls for ${railCountLabel(exceededRow.target, language)}. There are too many track pieces in this row.`,
      },
      clearableInLine(puzzle, grid, lineIndices(puzzle, 'row', row), routeCells),
      language,
    );
  }

  const exceededColumn = analysis.columnCounts.find(
    (count) => count.status === 'over',
  );
  if (exceededColumn) {
    const column = analysis.columnCounts.indexOf(exceededColumn);
    return withClearedCell(
      puzzle,
      {
        title:
          language === 'fr'
            ? 'Un indice de colonne est dépassé'
            : 'A column clue has been exceeded',
        explanation:
          language === 'fr'
            ? `La colonne ${column + 1} contient ${railCountLabel(exceededColumn.actual, language)}, alors que son indice en demande ${railCountLabel(exceededColumn.target, language)}. Il y a trop de rails dans cette colonne.`
            : `Column ${column + 1} contains ${railCountLabel(exceededColumn.actual, language)}, but its clue calls for ${railCountLabel(exceededColumn.target, language)}. There are too many track pieces in this column.`,
      },
      clearableInLine(puzzle, grid, lineIndices(puzzle, 'column', column), routeCells),
      language,
    );
  }

  const violation = analysis.violations.find((item) => item.definite);
  if (!violation) {
    return undefined;
  }

  const position = violation.position;
  const hint: PuzzleHint = {
    title:
      language === 'fr'
        ? 'Une connexion est à corriger'
        : 'A connection needs to be fixed',
    explanation: language === 'fr' ? violation.message : englishViolationMessage(violation.code),
  };
  // The cell at fault: a wrong one around the reported spot, or that spot itself.
  let index: number | undefined;
  if (position) {
    const around = [position, ...DIRECTIONS.map((direction) => move(position, direction))]
      .filter((candidate) => isInside(puzzle, candidate))
      .map((candidate) => indexForPosition(puzzle, candidate));
    index = routeCells
      ? findContradiction(puzzle, grid, routeCells, around)
      : around.find((candidate, order) => order === 0 && !isFixedCell(puzzle, candidate));
  }
  if (index === undefined && routeCells) {
    index = findContradiction(puzzle, grid, routeCells);
  }
  return withClearedCell(puzzle, hint, index, language);
}

function englishViolationMessage(code: RuleViolationCode): string {
  switch (code) {
    case 'malformed-rail':
      return 'This track piece is not oriented correctly.';
    case 'forced-cell-changed':
      return 'This fixed cell cannot be changed.';
    case 'forbidden-exit':
      return 'A track piece leaves the board through an invalid side.';
    case 'missing-endpoint':
      return 'The entrance and exit must both connect to the track.';
    case 'broken-connection':
      return 'A track connection is broken.';
    case 'wrong-clue':
      return 'A row or column contains too many track pieces.';
    case 'loop':
      return 'The path contains a loop.';
    case 'disconnected-path':
      return 'All track pieces must belong to the same path.';
    case 'wrong-endpoint':
      return 'The path does not connect to the correct side of the board.';
    case 'ice-turn':
      return 'A track piece cannot turn on ice.';
    case 'missed-station':
      return 'The train must stop at every station.';
  }
}

function getUnsatisfiableHint(language: AppLanguage): PuzzleHint {
  return {
    title: language === 'fr' ? 'Le trajet est bloqué' : 'The path is blocked',
    explanation:
      language === 'fr'
        ? 'Les cases déjà marquées ne laissent plus de chemin complet qui respecte tous les indices. Annule ou efface une des dernières modifications, puis demande un nouvel indice.'
        : 'The cells already marked leave no complete route that satisfies all clues. Undo or erase one of your latest changes, then ask for another hint.',
  };
}

function getUniquePathHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  path: readonly PuzzlePathStep[],
  language: AppLanguage,
): PuzzleHint | undefined {
  const placeholderIndex = path.findIndex(
    (step) =>
      grid[indexForPosition(puzzle, step.position)]?.kind === 'placeholder',
  );
  if (placeholderIndex >= 0) {
    const step = path[placeholderIndex];
    const cell = step ? grid[indexForPosition(puzzle, step.position)] : undefined;
    if (!step || cell?.kind !== 'placeholder') {
      return undefined;
    }

    const nextStep = path[placeholderIndex + 1];
    const direction = nextStep ? step.outgoing : puzzle.exit.side;
    if (!direction) {
      return undefined;
    }

    return {
      title:
        language === 'fr'
          ? 'Prolonge le chemin provisoire'
          : 'Extend the temporary path',
      explanation: nextStep
        ? language === 'fr'
          ? `Le rail provisoire en ${locationLabel(step.position, language)} arrive depuis ${directionLabel(cell.incoming, language)}. Les indices et l’unique trajet complet imposent de repartir vers ${directionLabel(direction, language)} jusqu’à la case ${locationLabel(nextStep.position, language)}.`
          : `The temporary track at ${locationLabel(step.position, language)} enters from ${directionLabel(cell.incoming, language)}. The clues and the only complete route require continuing ${directionLabel(direction, language)} to ${locationLabel(nextStep.position, language)}.`
        : language === 'fr'
          ? `Le rail provisoire en ${locationLabel(step.position, language)} arrive depuis ${directionLabel(cell.incoming, language)}. Comme cette case est la sortie, son autre connexion doit rejoindre l’extérieur du plateau vers ${directionLabel(direction, language)}.`
          : `The temporary track at ${locationLabel(step.position, language)} enters from ${directionLabel(cell.incoming, language)}. Since this cell is the exit, its other connection must lead off the board ${directionLabel(direction, language)}.`,
      position: nextStep?.position ?? step.position,
      ...(nextStep ? { mark: UNDECIDED } : {}),
    };
  }

  const index = path.findIndex((step) =>
    isUndecided(grid[indexForPosition(puzzle, step.position)]),
  );
  const step = path[index];
  if (index < 0 || !step) {
    return undefined;
  }

  const rowTrackCount = Array.from({ length: puzzle.columns }, (_, column) =>
    grid[step.position.row * puzzle.columns + column],
  ).filter(isCountedTrack).length;
  const columnTrackCount = Array.from({ length: puzzle.rows }, (_, row) =>
    grid[row * puzzle.columns + step.position.column],
  ).filter(isCountedTrack).length;
  const rowRemaining = (puzzle.rowClues[step.position.row] ?? 0) - rowTrackCount;
  const columnRemaining =
    (puzzle.columnClues[step.position.column] ?? 0) - columnTrackCount;

  return {
    title:
      language === 'fr'
        ? 'Par élimination, ce passage est nécessaire'
        : 'This route is required by elimination',
    explanation:
      language === 'fr'
        ? `La ligne ${step.position.row + 1} a encore besoin de ${railCountLabel(rowRemaining, language)}, et la colonne ${step.position.column + 1} de ${railCountLabel(columnRemaining, language)}. Les indices et la continuité du trajet ne laissent qu’un seul chemin complet : si la case ${locationLabel(step.position, language)} restait vide, l’entrée ne pourrait plus rejoindre la sortie.`
        : `Row ${step.position.row + 1} still needs ${railCountLabel(rowRemaining, language)}, and column ${step.position.column + 1} needs ${railCountLabel(columnRemaining, language)}. The clues and path continuity leave only one complete route: if cell ${locationLabel(step.position, language)} stayed empty, the entrance could not reach the exit.`,
    position: step.position,
    mark: UNDECIDED,
  };
}

export function getMostObviousHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  language: AppLanguage = DEFAULT_LANGUAGE,
): PuzzleHint {
  const analysis = analyzeGrid(puzzle, grid);
  if (analysis.isSolved) {
    return {
      title: language === 'fr' ? 'Le puzzle est résolu' : 'The puzzle is solved',
      explanation:
        language === 'fr'
          ? 'Tous les rails forment un trajet continu entre l’entrée et la sortie, et les indices de lignes et de colonnes sont respectés.'
          : 'All track pieces form a continuous route between the entrance and exit, and every row and column clue is satisfied.',
    };
  }

  // A hint always acts on the board: the first one that still changes a cell wins.
  const acts = (hint: PuzzleHint | undefined): hint is PuzzleHint =>
    hint !== undefined && getHintAction(puzzle, grid, hint) !== undefined;
  const route = getReferenceRoute(puzzle);
  const routeCells = route ? getRouteCells(puzzle, route) : undefined;

  const correction = getCorrectionHint(puzzle, grid, analysis, routeCells, language);
  if (acts(correction)) {
    return correction;
  }
  // Deductions drawn from a wrong mark would be wrong too, so it goes first.
  const contradiction = routeCells
    ? getContradictionHint(puzzle, grid, routeCells, language)
    : undefined;
  if (acts(contradiction)) {
    return contradiction;
  }

  const directCandidates = [
    ...getLineHintCandidates(puzzle, grid, language),
    ...getNeighborHintCandidates(puzzle, grid, language),
    getRailConnectionHint(puzzle, grid, language),
    getPlaceholderHint(puzzle, grid, language),
    getStationHint(puzzle, grid, language),
  ].filter(
    (candidate): candidate is HintCandidate =>
      candidate !== undefined && acts(candidate.hint),
  );
  directCandidates.sort((first, second) => second.priority - first.priority);
  const directHint = directCandidates[0]?.hint;
  if (directHint) {
    return directHint;
  }

  // Small boards without bridges: the solver can tell which cell is forced, and why.
  if (puzzle.rows * puzzle.columns <= 16 && (puzzle.bridges?.length ?? 0) === 0) {
    const solutions = findPuzzleSolutions(puzzle, grid, 2);
    if (solutions.length === 0 && !routeCells) {
      return getUnsatisfiableHint(language);
    }
    if (solutions.length === 1) {
      const unique = getUniquePathHint(puzzle, grid, solutions[0] ?? [], language);
      if (acts(unique)) {
        return unique;
      }
    }
  }

  const routeHint = route && routeCells
    ? getRouteHint(puzzle, grid, route, routeCells, language)
    : undefined;
  if (acts(routeHint)) {
    return routeHint;
  }

  return correction ?? {
    title: language === 'fr' ? 'Compare les contraintes' : 'Compare the constraints',
    explanation:
      language === 'fr'
        ? 'Repère la ligne ou la colonne qui a le moins de cases indéterminées, puis vérifie combien de rails son indice réclame encore.'
        : 'Find the row or column with the fewest undecided cells, then check how many more track pieces its clue requires.',
  };
}
