import {
  analyzeGrid,
  connectionsOf,
  countsTowardClue,
  getTerrain,
  getTerrainMap,
  hasConnection,
  indexForPosition,
  isInside,
  isTrackCell,
  move,
  oppositeDirection,
  positionForIndex,
  RuleViolationCode,
} from '../game/rules';
import { AppLanguage, DEFAULT_LANGUAGE } from '../app/locale';
import {
  DIRECTIONS,
  Direction,
  Grid,
  Position,
  PuzzleDefinition,
} from '../game/types';
import { findPuzzleSolutions, PuzzlePathStep } from './solutionValidator';

export type PuzzleHint = {
  title: string;
  explanation: string;
  position?: Position;
  /** What the hinted cell is sure to hold, when the hint says so. */
  cell?: 'rail' | 'empty';
};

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
  station: 240,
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
          cell: kind,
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
              cell: 'rail',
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
        cell: 'rail',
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
        cell: 'rail',
      },
      priority: HINT_PRIORITIES.station,
    };
  }
  return undefined;
}

function getCorrectionHint(
  analysis: ReturnType<typeof analyzeGrid>,
  language: AppLanguage,
): PuzzleHint | undefined {
  const exceededRow = analysis.rowCounts.find((count) => count.status === 'over');
  if (exceededRow) {
    const row = analysis.rowCounts.indexOf(exceededRow);
    return {
      title:
        language === 'fr'
          ? 'Un indice de ligne est dépassé'
          : 'A row clue has been exceeded',
      explanation:
        language === 'fr'
          ? `La ligne ${row + 1} contient ${railCountLabel(exceededRow.actual, language)}, alors que son indice en demande ${railCountLabel(exceededRow.target, language)}. Il y a trop de rails dans cette ligne : corrige-la avant de continuer.`
          : `Row ${row + 1} contains ${railCountLabel(exceededRow.actual, language)}, but its clue calls for ${railCountLabel(exceededRow.target, language)}. There are too many track pieces in this row; adjust it before continuing.`,
    };
  }

  const exceededColumn = analysis.columnCounts.find(
    (count) => count.status === 'over',
  );
  if (exceededColumn) {
    const column = analysis.columnCounts.indexOf(exceededColumn);
    return {
      title:
        language === 'fr'
          ? 'Un indice de colonne est dépassé'
          : 'A column clue has been exceeded',
      explanation:
        language === 'fr'
          ? `La colonne ${column + 1} contient ${railCountLabel(exceededColumn.actual, language)}, alors que son indice en demande ${railCountLabel(exceededColumn.target, language)}. Il y a trop de rails dans cette colonne : corrige-la avant de continuer.`
          : `Column ${column + 1} contains ${railCountLabel(exceededColumn.actual, language)}, but its clue calls for ${railCountLabel(exceededColumn.target, language)}. There are too many track pieces in this column; adjust it before continuing.`,
    };
  }

  const violation = analysis.violations.find((item) => item.definite);
  if (!violation) {
    return undefined;
  }

  const position = violation.position;
  const location = position
    ? language === 'fr'
      ? ` Vérifie la case ${locationLabel(position, language)}.`
      : ` Check cell ${locationLabel(position, language)}.`
    : '';
  return {
    title:
      language === 'fr'
        ? 'Une connexion est à corriger'
        : 'A connection needs to be fixed',
    explanation: `${language === 'fr' ? violation.message : englishViolationMessage(violation.code)}${location}`,
    ...(position ? { position } : {}),
  };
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
      ...(nextStep ? { cell: 'rail' as const } : {}),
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
    cell: 'rail',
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

  const correction = getCorrectionHint(analysis, language);
  if (correction) {
    return correction;
  }

  const directCandidates = [
    ...getLineHintCandidates(puzzle, grid, language),
    getRailConnectionHint(puzzle, grid, language),
    getPlaceholderHint(puzzle, grid, language),
    getStationHint(puzzle, grid, language),
  ].filter((candidate): candidate is HintCandidate => candidate !== undefined);
  directCandidates.sort((first, second) => second.priority - first.priority);
  const directHint = directCandidates[0]?.hint;

  // The solver can't follow a route over a bridge, and larger boards take too long.
  if (puzzle.rows * puzzle.columns > 16 || (puzzle.bridges?.length ?? 0) > 0) {
    return directHint ?? {
      title: language === 'fr' ? 'Compare les contraintes' : 'Compare the constraints',
      explanation:
        language === 'fr'
          ? 'Compare les cases encore possibles de chaque ligne et colonne avec son indice pour réduire les choix et poursuivre le trajet.'
          : 'Compare the undecided cells in each row and column with its clue to narrow the choices and continue the route.',
    };
  }

  const solutions = findPuzzleSolutions(puzzle, grid, 2);
  if (solutions.length === 0) {
    return getUnsatisfiableHint(language);
  }

  if (directHint) {
    return directHint;
  }

  if (solutions.length === 1) {
    return getUniquePathHint(puzzle, grid, solutions[0] ?? [], language) ?? {
      title:
        language === 'fr'
          ? 'Le trajet est presque terminé'
          : 'The path is nearly complete',
      explanation:
        language === 'fr'
          ? 'Les rails posés respectent les indices. Suis leurs connexions pour rejoindre la sortie sans créer de détour ni de branche.'
          : 'The placed track pieces satisfy the clues. Follow their connections to reach the exit without creating a detour or branch.',
    };
  }

  return {
    title: language === 'fr' ? 'Compare les contraintes' : 'Compare the constraints',
    explanation:
      language === 'fr'
        ? 'Plusieurs trajets restent possibles. Repère la ligne ou la colonne qui a le moins de cases indéterminées, puis vérifie combien de rails son indice réclame encore.'
        : 'Several routes are still possible. Find the row or column with the fewest undecided cells, then check how many more track pieces its clue requires.',
  };
}
