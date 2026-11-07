import { analyzeGrid, createInitialGrid, isFixedCell } from '../../src/game/rules';
import { railCell } from '../../src/game/types';
import type { CellState, PuzzleDefinition } from '../../src/game/types';
import { getHintAction, getMostObviousHint } from '../../src/content/hints';
import { getCampaignPuzzles } from '../../src/content/puzzles';
import { findPuzzleSolutions } from '../../src/content/solutionValidator';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const HINT_TEST_PUZZLES: readonly PuzzleDefinition[] = [
  {
    id: 'zero-column',
    difficulty: 'Facile',
    rows: 3,
    columns: 4,
    rowClues: [1, 3, 1],
    columnClues: [2, 1, 2, 0],
    entry: { position: { row: 0, column: 0 }, side: 'north' },
    exit: { position: { row: 2, column: 2 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: ['north', 'south'] },
      { position: { row: 2, column: 2 }, connections: ['north', 'south'] },
    ],
  },
  {
    id: 'unique-route',
    difficulty: 'Moyen',
    rows: 4,
    columns: 4,
    rowClues: [2, 2, 2, 1],
    columnClues: [1, 2, 2, 2],
    entry: { position: { row: 0, column: 0 }, side: 'west' },
    exit: { position: { row: 3, column: 3 }, side: 'south' },
    forcedCells: [
      { position: { row: 0, column: 0 }, connections: ['west', 'east'] },
    ],
  },
];
const ALL_HINT_TEST_PUZZLES = [FULL_LINE_TEST_PUZZLE, ...HINT_TEST_PUZZLES];

function getPuzzle(id: string) {
  const puzzle = ALL_HINT_TEST_PUZZLES.find((candidate) => candidate.id === id);
  if (!puzzle) {
    throw new Error(`Puzzle de test absent : ${id}`);
  }
  return puzzle;
}

describe('puzzle hints', () => {
  it('explains a full line and points to one of its required rails', () => {
    const puzzle = getPuzzle('full-line');
    const hint = getMostObviousHint(puzzle, createInitialGrid(puzzle));

    expect(hint.position).toEqual({ row: 0, column: 1 });
    expect(hint.explanation).toContain('3 rails pour 3 cases');
    expect(hint.explanation).toContain('entièrement parcourue');
  });

  it('returns an English hint when English is selected', () => {
    const puzzle = getPuzzle('full-line');
    const hint = getMostObviousHint(puzzle, createInitialGrid(puzzle), 'en');

    expect(hint.title).toBe('A track piece is required here');
    expect(hint.explanation).toContain('Row 1 calls for 3 track pieces across 3 cells');
  });

  it('uses a zero column clue to explain where no rail can go', () => {
    const puzzle = getPuzzle('zero-column');
    const hint = getMostObviousHint(puzzle, createInitialGrid(puzzle));

    expect(hint.position).toEqual({ row: 0, column: 3 });
    expect(hint.explanation).toContain('colonne 4 est 0');
    expect(hint.explanation).toContain('doit donc rester vide');
  });

  it('follows the open connection from an endpoint when no clue is more direct', () => {
    const puzzle = getPuzzle('unique-route');
    const grid = createInitialGrid(puzzle);
    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.position).toEqual({ row: 0, column: 1 });
    expect(hint.explanation).toContain('orienté vers la droite');
    expect(hint.explanation).toContain('chemin continu');
  });

  it('updates the next connection hint as the player extends the path', () => {
    const puzzle = getPuzzle('unique-route');
    const grid = createInitialGrid(puzzle);
    const solution = findPuzzleSolutions(puzzle)[0];
    const firstDrawnStep = solution?.[1];
    const nextStep = solution?.[2];
    if (!firstDrawnStep?.incoming || !firstDrawnStep.outgoing || !nextStep) {
      throw new Error('Chemin de test incomplet');
    }
    grid[firstDrawnStep.position.row * puzzle.columns + firstDrawnStep.position.column] =
      railCell([firstDrawnStep.incoming, firstDrawnStep.outgoing]);

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.position).toEqual(nextStep.position);
    expect(hint.explanation).toContain(
      `ligne ${firstDrawnStep.position.row + 1}, colonne ${firstDrawnStep.position.column + 1}`,
    );
    expect(hint.explanation).toContain(
      `ligne ${nextStep.position.row + 1}, colonne ${nextStep.position.column + 1}`,
    );
  });

  it('explains when a line has already reached its quota', () => {
    const puzzle = getPuzzle('zero-column');
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'empty' };
    grid[3] = { kind: 'empty' };

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.title).toBe('Cette case doit rester vide');
    expect(hint.position).toEqual({ row: 0, column: 2 });
    expect(hint.explanation).toContain('La ligne 1 demande 1 rail');
    expect(hint.explanation).toContain('quota est déjà atteint');
  });

  it('finds a route that respects the player’s current marks', () => {
    const puzzle = getPuzzle('full-line');
    const grid = createInitialGrid(puzzle);

    expect(findPuzzleSolutions(puzzle, grid)).toHaveLength(1);

    grid[1] = { kind: 'empty' };
    expect(findPuzzleSolutions(puzzle, grid)).toHaveLength(0);
  });

  it('clears a drawn rail that makes the clues impossible to satisfy', () => {
    const puzzle = getPuzzle('unique-route');
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'east']);

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.title).toBe('Cette case est à revoir');
    expect(hint.position).toEqual({ row: 0, column: 1 });
    expect(getHintAction(puzzle, grid, hint)).toEqual({ index: 1, cell: { kind: 'unknown' } });
  });

  it('follows the only two ways out of an undecided cell', () => {
    const puzzle: PuzzleDefinition = {
      id: 'corner',
      rows: 4,
      columns: 4,
      rowClues: [2, 2, 2, 2],
      columnClues: [2, 2, 2, 2],
      entry: { position: { row: 0, column: 0 }, side: 'north' },
      exit: { position: { row: 0, column: 3 }, side: 'north' },
    };
    const grid = createInitialGrid(puzzle);
    // The bottom-left corner can only open up and to the right.
    grid[12] = { kind: 'uncertain' };

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.mark).toEqual({ kind: 'uncertain' });
    expect([{ row: 2, column: 0 }, { row: 3, column: 1 }]).toContainEqual(hint.position);
    expect(hint.explanation).toContain('« À définir »');
  });

  it('lays the real rails once every cell of the route is marked', () => {
    const puzzle = getPuzzle('full-line');
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'uncertain' };
    grid[2] = { kind: 'uncertain' };
    for (const index of [3, 4, 5, 6, 7, 8]) {
      grid[index] = { kind: 'empty' };
    }

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.mark?.kind).toBe('rail');
    expect(getHintAction(puzzle, grid, hint)).toBeDefined();
  });

  it('always changes the board until the puzzle is solved, even from wrong marks', () => {
    const kinds: CellState[] = [
      { kind: 'uncertain' },
      { kind: 'empty' },
      railCell(['north', 'east']),
    ];
    const puzzles = [
      ...getCampaignPuzzles().filter((_, index) => index % 40 === 7),
      getPuzzle('unique-route'),
    ];
    for (const puzzle of puzzles) {
      let grid = createInitialGrid(puzzle);
      // A few wrong guesses spread over the board.
      for (let index = 1; index < grid.length; index += 4) {
        if (!isFixedCell(puzzle, index)) {
          grid[index] = kinds[index % kinds.length]!;
        }
      }
      let steps = 0;
      while (!analyzeGrid(puzzle, grid).isSolved) {
        const action = getHintAction(puzzle, grid, getMostObviousHint(puzzle, grid));
        expect(action).toBeDefined();
        if (!action || steps > grid.length * 6) {
          break;
        }
        grid = [...grid];
        grid[action.index] = action.cell;
        steps += 1;
      }
      expect(analyzeGrid(puzzle, grid).isSolved).toBe(true);
    }
  });

  it('explains how to finish a provisional rail using the unique route', () => {
    const puzzle = getPuzzle('unique-route');
    const solution = findPuzzleSolutions(puzzle)[0];
    if (!solution || solution.length < 3) {
      throw new Error('Chemin de test incomplet');
    }

    const grid = createInitialGrid(puzzle);
    const routeIndices = new Set(
      solution.map(
        (step) => step.position.row * puzzle.columns + step.position.column,
      ),
    );
    grid.forEach((_, index) => {
      if (!routeIndices.has(index)) {
        grid[index] = { kind: 'empty' };
      }
    });

    const placeholderIndex = solution.length - 2;
    solution.forEach((step, index) => {
      const cellIndex = step.position.row * puzzle.columns + step.position.column;
      if (index === placeholderIndex) {
        if (!step.incoming) {
          throw new Error('Rail provisoire sans connexion entrante');
        }
        grid[cellIndex] = { kind: 'placeholder', incoming: step.incoming };
        return;
      }

      const connections =
        index === 0
          ? [puzzle.entry.side, step.outgoing]
          : index === solution.length - 1
            ? [step.incoming, puzzle.exit.side]
            : [step.incoming, step.outgoing];
      const [first, second] = connections;
      if (!first || !second) {
        throw new Error('Rail de test incomplet');
      }
      grid[cellIndex] = railCell([first, second]);
    });

    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.title).toBe('Prolonge le chemin provisoire');
    expect(hint.position).toEqual(solution[solution.length - 1]?.position);
    expect(hint.explanation).toContain('l’unique trajet complet');
  });

  it('can produce a hint for every embedded puzzle', () => {
    for (const puzzle of getCampaignPuzzles()) {
      const hint = getMostObviousHint(puzzle, createInitialGrid(puzzle));
      expect(hint.explanation.length).toBeGreaterThan(20);
      expect(hint.title).not.toBe('Le trajet est bloqué');
    }
  });

  it('tells which hinted cells are sure to hold a rail, and moves past undecided marks', () => {
    const puzzle = getPuzzle('full-line');
    const grid = createInitialGrid(puzzle);
    const first = getMostObviousHint(puzzle, grid);

    expect(first.mark).toEqual({ kind: 'uncertain' });
    expect(first.position).toEqual({ row: 0, column: 1 });

    grid[1] = { kind: 'uncertain' };
    const second = getMostObviousHint(puzzle, grid);

    expect(second.mark).toEqual({ kind: 'uncertain' });
    expect(second.position).toEqual({ row: 0, column: 2 });
  });

  it('counts undecided marks toward a line when looking for cells to leave empty', () => {
    const puzzle = getPuzzle('full-line');
    const grid = createInitialGrid(puzzle);
    grid[1] = { kind: 'uncertain' };
    grid[2] = { kind: 'uncertain' };
    const hint = getMostObviousHint(puzzle, grid);

    expect(hint.mark).toEqual({ kind: 'empty' });
  });
});
