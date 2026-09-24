import {
  analyzeGrid,
  hasConnection,
  indexForPosition,
  isInside,
  isRailCell,
  move,
  oppositeDirection,
  positionForIndex,
} from '../game/rules';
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
};

type HintCandidate = {
  hint: PuzzleHint;
  priority: number;
};

type ClueLine = {
  axis: 'ligne' | 'colonne';
  index: number;
  target: number;
  cellIndices: number[];
};

const HINT_PRIORITIES = {
  lineDeduction: 200,
  pathContinuation: 250,
  extremeClue: 300,
  singleUnknown: 400,
} as const;

const DIRECTION_LABELS: Record<Direction, string> = {
  north: 'le haut',
  east: 'la droite',
  south: 'le bas',
  west: 'la gauche',
};

function isCountedTrack(cell: Grid[number] | undefined): boolean {
  return cell?.kind === 'rail' || cell?.kind === 'placeholder';
}

function isUndecided(cell: Grid[number] | undefined): boolean {
  return cell?.kind === 'unknown' || cell?.kind === 'uncertain';
}

function locationLabel(position: Position): string {
  return `ligne ${position.row + 1}, colonne ${position.column + 1}`;
}

function railCountLabel(count: number): string {
  return `${count} rail${count === 1 ? '' : 's'}`;
}

function getClueLines(puzzle: PuzzleDefinition): ClueLine[] {
  const rows = puzzle.rowClues.map((target, row) => ({
    axis: 'ligne' as const,
    index: row,
    target,
    cellIndices: Array.from(
      { length: puzzle.columns },
      (_, column) => row * puzzle.columns + column,
    ),
  }));
  const columns = puzzle.columnClues.map((target, column) => ({
    axis: 'colonne' as const,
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
    const lineName = `${line.axis} ${line.index + 1}`;
    const cellName = locationLabel(position);
    const lineLength = line.cellIndices.length;
    let explanation: string;

    if (line.target === 0) {
      explanation = `L’indice de la ${line.axis} ${line.index + 1} est 0 : aucun rail ne peut s’y trouver. La case ${cellName} doit donc rester vide.`;
    } else if (line.target === lineLength) {
      explanation = `La ${lineName} demande ${railCountLabel(line.target)} pour ${lineLength} cases. Elle doit donc être entièrement parcourue : place un rail en ${cellName}.`;
    } else if (kind === 'empty') {
      const placedTracks =
        trackCount === 1 ? 'le rail déjà posé' : `${trackCount} rails déjà posés`;
      explanation = `La ${lineName} demande ${railCountLabel(line.target)}. Son quota est déjà atteint par ${placedTracks} : la case ${cellName} doit rester vide.`;
    } else {
      explanation = `La ${lineName} demande ${railCountLabel(line.target)}. Il en manque ${remaining}, et il reste précisément ${undecidedIndices.length} cases indéterminées. Elles doivent donc toutes contenir un rail, notamment en ${cellName}.`;
    }

    const isSingleChoice = undecidedIndices.length === 1;
    const isExtremeClue = line.target === 0 || line.target === lineLength;
    return [
      {
        hint: {
          title:
            kind === 'rail'
              ? 'Un rail est obligatoire ici'
              : 'Cette case doit rester vide',
          explanation,
          position,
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
): HintCandidate | undefined {
  const startIndices = [
    indexForPosition(puzzle, puzzle.entry.position),
    indexForPosition(puzzle, puzzle.exit.position),
    ...(puzzle.forcedCells ?? []).map(({ position }) =>
      indexForPosition(puzzle, position),
    ),
    ...grid.flatMap((cell, index) => (cell.kind === 'rail' ? [index] : [])),
  ];
  const visited = new Set<number>();

  for (const startIndex of startIndices) {
    if (!isRailCell(grid[startIndex]) || visited.has(startIndex)) {
      continue;
    }

    const queue = [startIndex];
    while (queue.length > 0) {
      const index = queue.shift();
      if (index === undefined) {
        continue;
      }
      const cell = grid[index];
      if (!isRailCell(cell) || visited.has(index)) {
        continue;
      }
      visited.add(index);
      const position = positionForIndex(puzzle, index);

      for (const direction of cell.connections) {
        const nextPosition = move(position, direction);
        if (!isInside(puzzle, nextPosition)) {
          continue;
        }

        const nextIndex = indexForPosition(puzzle, nextPosition);
        const nextCell = grid[nextIndex];
        if (isUndecided(nextCell)) {
          return {
            hint: {
              title: 'Le trajet doit continuer',
              explanation: `Le rail en ${locationLabel(position)} est orienté vers ${DIRECTION_LABELS[direction]}. Pour garder un chemin continu, la case ${locationLabel(nextPosition)} doit aussi contenir un rail raccordé.`,
              position: nextPosition,
            },
            priority: HINT_PRIORITIES.pathContinuation,
          };
        }

        if (
          isRailCell(nextCell) &&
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
): HintCandidate | undefined {
  for (const [index, cell] of grid.entries()) {
    if (cell.kind !== 'placeholder') {
      continue;
    }

    const position = positionForIndex(puzzle, index);
    const possibleNextCells = DIRECTIONS.flatMap((direction) => {
      if (direction === cell.incoming) {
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
        (nextCell?.kind === 'placeholder' &&
          nextCell.incoming === oppositeDirection(direction)) ||
        (isRailCell(nextCell) &&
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
        title: 'Prolonge le chemin provisoire',
        explanation: `Le rail provisoire en ${locationLabel(position)} arrive depuis ${DIRECTION_LABELS[cell.incoming]}. Il ne peut pas revenir sur ses pas et la seule case libre pour continuer est ${locationLabel(next.nextPosition)}.`,
        position: next.nextPosition,
      },
      priority: HINT_PRIORITIES.pathContinuation,
    };
  }

  return undefined;
}

function getCorrectionHint(
  analysis: ReturnType<typeof analyzeGrid>,
): PuzzleHint | undefined {
  const exceededRow = analysis.rowCounts.find((count) => count.status === 'over');
  if (exceededRow) {
    const row = analysis.rowCounts.indexOf(exceededRow);
    return {
      title: 'Un indice de ligne est dépassé',
      explanation: `La ligne ${row + 1} contient ${railCountLabel(exceededRow.actual)}, alors que son indice en demande ${railCountLabel(exceededRow.target)}. Il y a trop de rails dans cette ligne : corrige-la avant de continuer.`,
    };
  }

  const exceededColumn = analysis.columnCounts.find(
    (count) => count.status === 'over',
  );
  if (exceededColumn) {
    const column = analysis.columnCounts.indexOf(exceededColumn);
    return {
      title: 'Un indice de colonne est dépassé',
      explanation: `La colonne ${column + 1} contient ${railCountLabel(exceededColumn.actual)}, alors que son indice en demande ${railCountLabel(exceededColumn.target)}. Il y a trop de rails dans cette colonne : corrige-la avant de continuer.`,
    };
  }

  const violation = analysis.violations.find((item) => item.definite);
  if (!violation) {
    return undefined;
  }

  const position = violation.position;
  const location = position ? ` Vérifie la case ${locationLabel(position)}.` : '';
  return {
    title: 'Une connexion est à corriger',
    explanation: `${violation.message}${location}`,
    ...(position ? { position } : {}),
  };
}

function getUnsatisfiableHint(): PuzzleHint {
  return {
    title: 'Le trajet est bloqué',
    explanation:
      'Les cases déjà marquées ne laissent plus de chemin complet qui respecte tous les indices. Annule ou efface une des dernières modifications, puis demande un nouvel indice.',
  };
}

function getUniquePathHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
  path: readonly PuzzlePathStep[],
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
      title: 'Prolonge le chemin provisoire',
      explanation: nextStep
        ? `Le rail provisoire en ${locationLabel(step.position)} arrive depuis ${DIRECTION_LABELS[cell.incoming]}. Les indices et l’unique trajet complet imposent de repartir vers ${DIRECTION_LABELS[direction]} jusqu’à la case ${locationLabel(nextStep.position)}.`
        : `Le rail provisoire en ${locationLabel(step.position)} arrive depuis ${DIRECTION_LABELS[cell.incoming]}. Comme cette case est la sortie, son autre connexion doit rejoindre l’extérieur du plateau vers ${DIRECTION_LABELS[direction]}.`,
      position: nextStep?.position ?? step.position,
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
    title: 'Par élimination, ce passage est nécessaire',
    explanation: `La ligne ${step.position.row + 1} a encore besoin de ${rowRemaining} rail${rowRemaining === 1 ? '' : 's'}, et la colonne ${step.position.column + 1} de ${columnRemaining}. Les indices et la continuité du trajet ne laissent qu’un seul chemin complet : si la case ${locationLabel(step.position)} restait vide, l’entrée ne pourrait plus rejoindre la sortie.`,
    position: step.position,
  };
}

export function getMostObviousHint(
  puzzle: PuzzleDefinition,
  grid: Grid,
): PuzzleHint {
  const analysis = analyzeGrid(puzzle, grid);
  if (analysis.isSolved) {
    return {
      title: 'Le puzzle est résolu',
      explanation:
        'Tous les rails forment un trajet continu entre l’entrée et la sortie, et les indices de lignes et de colonnes sont respectés.',
    };
  }

  const correction = getCorrectionHint(analysis);
  if (correction) {
    return correction;
  }

  const solutions = findPuzzleSolutions(puzzle, grid, 2);
  if (solutions.length === 0) {
    return getUnsatisfiableHint();
  }

  const directCandidates = [
    ...getLineHintCandidates(puzzle, grid),
    getRailConnectionHint(puzzle, grid),
    getPlaceholderHint(puzzle, grid),
  ].filter((candidate): candidate is HintCandidate => candidate !== undefined);
  directCandidates.sort((first, second) => second.priority - first.priority);
  const directHint = directCandidates[0]?.hint;
  if (directHint) {
    return directHint;
  }

  if (solutions.length === 1) {
    return getUniquePathHint(puzzle, grid, solutions[0] ?? []) ?? {
      title: 'Le trajet est presque terminé',
      explanation:
        'Les rails posés respectent les indices. Suis leurs connexions pour rejoindre la sortie sans créer de détour ni de branche.',
    };
  }

  return {
    title: 'Compare les contraintes',
    explanation:
      'Plusieurs trajets restent possibles. Repère la ligne ou la colonne qui a le moins de cases indéterminées, puis vérifie combien de rails son indice réclame encore.',
  };
}
