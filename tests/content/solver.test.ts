import { getFreePuzzleId, generateFreePuzzleWithRoute } from '../../src/content/freePlay';
import { generatePuzzleWithGround, generateRandomPuzzle } from '../../src/content/generator';
import { getGeneratedHellPuzzleById } from '../../src/content/hell';
import {
  countSolutions,
  makeSolvable,
  rateDifficulty,
  solvePuzzle,
} from '../../src/content/solver';
import { TUTORIAL_STEPS } from '../../src/content/tutorial';
import { createInitialGrid, indexForPosition, validatePuzzleDefinition } from '../../src/game/rules';
import { PuzzleDefinition, Position, Terrain } from '../../src/game/types';

const routeKey = (route: readonly Position[]) =>
  route.map(({ row, column }) => `${row}:${column}`).join(' ');

/** A raw board whose clues alone allow more than one route. */
function ambiguousBoard(): PuzzleDefinition {
  for (let seed = 0; seed < 200; seed += 1) {
    const puzzle = generateRandomPuzzle({ id: `ambiguous-${seed}`, rows: 6, columns: 6, seed });
    if (countSolutions(puzzle) > 1) {
      return puzzle;
    }
  }
  throw new Error('No ambiguous board found');
}

describe('solver', () => {
  it('finds the single route of the handmade tutorial boards, without guessing', () => {
    for (const { puzzle } of TUTORIAL_STEPS) {
      expect(countSolutions(puzzle)).toBe(1);
      expect(rateDifficulty(puzzle)).toBeLessThanOrEqual(3);
    }
  });

  it('solves boards with a bridge, which the route crosses twice', () => {
    const { puzzle, route } = generatePuzzleWithGround({
      id: 'bridge-board',
      rows: 7,
      columns: 7,
      seed: 'bridge-board',
      terrain: { bridge: true },
    });
    expect(puzzle.bridges).toHaveLength(1);
    const solvable = makeSolvable(puzzle, { maxLevel: 3, seed: 'bridge-board' });
    const solutions = solvePuzzle(solvable);
    expect(solutions).toHaveLength(1);
    expect(routeKey(solutions[0]!.map((step) => step.position))).toBe(routeKey(route));
    const bridge = puzzle.bridges![0]!;
    expect(
      solutions[0]!.filter(
        ({ position }) => position.row === bridge.row && position.column === bridge.column,
      ),
    ).toHaveLength(2);
  });

  it('only keeps the routes that agree with what the player laid', () => {
    const puzzle = ambiguousBoard();
    const [first, second] = solvePuzzle(puzzle);
    expect(second).toBeDefined();
    // The player lays the second route's rails: only that route is left.
    const grid = createInitialGrid(puzzle);
    for (const step of second!) {
      const incoming = step.incoming ?? puzzle.entry.side;
      const outgoing = step.outgoing ?? puzzle.exit.side;
      grid[indexForPosition(puzzle, step.position)] = {
        kind: 'rail',
        connections: [incoming, outgoing],
      };
    }
    const remaining = solvePuzzle(puzzle, { grid, limit: 10 });
    expect(remaining).toEqual([second]);
    expect(remaining).not.toContainEqual(first);
  });
});

describe('makeSolvable', () => {
  it('imposes route rails until the board has a single solution, keeping route and clues', () => {
    const puzzle = ambiguousBoard();
    const solvable = makeSolvable(puzzle, { maxLevel: 3, seed: puzzle.id });

    expect(countSolutions(solvable)).toBe(1);
    expect(solvable.rowClues).toEqual(puzzle.rowClues);
    expect(solvable.columnClues).toEqual(puzzle.columnClues);
    expect(solvable.solution).toEqual(puzzle.solution);
    expect(solvable.forcedCells!.length).toBeGreaterThan(puzzle.forcedCells!.length);
    expect(solvable.forcedCells!.slice(0, 2)).toEqual(puzzle.forcedCells);
    expect(validatePuzzleDefinition(solvable).valid).toBe(true);
    const routeKeys = new Set(puzzle.solution!.map(({ row, column }) => `${row}:${column}`));
    for (const { position } of solvable.forcedCells!) {
      expect(routeKeys.has(`${position.row}:${position.column}`)).toBe(true);
    }
    // Deterministic: the same puzzle and seed give the same rails.
    expect(makeSolvable(puzzle, { maxLevel: 3, seed: puzzle.id })).toEqual(solvable);
  });

  it('keeps a board within the reasoning asked for', () => {
    const puzzle = generateRandomPuzzle({ id: 'capped', rows: 8, columns: 8, seed: 'capped' });
    for (const maxLevel of [1, 2, 3] as const) {
      const solvable = makeSolvable(puzzle, { maxLevel, seed: 'capped' });
      expect(solvable.level).toBeLessThanOrEqual(maxLevel);
      expect(rateDifficulty(solvable)).toBe(solvable.level);
      expect(countSolutions(solvable)).toBe(1);
    }
  });

  it('leaves a board alone when it already needs no more than asked', () => {
    const { puzzle } = TUTORIAL_STEPS[0]!;
    const solvable = makeSolvable(
      { ...puzzle, solution: solvePuzzle(puzzle)[0]!.map((step) => step.position) },
      { maxLevel: 3, seed: 'tutorial' },
    );
    expect(solvable.forcedCells).toEqual(puzzle.forcedCells);
  });
});

describe('generated boards', () => {
  const terrainSets: Terrain[][] = [[], ['obstacle'], ['station'], ['ice'], ['bridge'], ['obstacle', 'station', 'ice', 'bridge']];

  it('always have a single solution, the route they were drawn from', () => {
    for (const size of [5, 7, 9]) {
      for (const terrains of terrainSets) {
        for (let trip = 0; trip < 3; trip += 1) {
          const id = getFreePuzzleId({ size, terrains }, `trip${trip}`);
          const { puzzle, route } = generateFreePuzzleWithRoute(id)!;
          const solutions = solvePuzzle(puzzle);
          expect(solutions).toHaveLength(1);
          expect(routeKey(solutions[0]!.map((step) => step.position))).toBe(routeKey(route));
        }
      }
    }
  });

  it('keep the Inferno’s big boards uniquely solvable', () => {
    for (const level of [1, 6, 11, 16]) {
      const puzzle = getGeneratedHellPuzzleById(`hell-${level}`)!;
      expect(countSolutions(puzzle)).toBe(1);
      expect(puzzle.level).toBeDefined();
    }
  });
});
