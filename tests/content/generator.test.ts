import seedrandom from 'seedrandom';

import { countPuzzleSolutions } from '../../src/content/solutionValidator';
import { CAMPAIGN_LEVELS, CAMPAIGN_LEVELS_PER_ZONE } from '../../src/content/campaignLevels';
import { generatePuzzleWithRoute, generateRandomPuzzle } from '../../src/content/generator';
import { getPuzzleById } from '../../src/content/puzzles';
import {
  analyzeGrid,
  createInitialGrid,
  isInside,
  move,
  validatePuzzleDefinition,
} from '../../src/game/rules';
import { Direction, Grid, Position, PuzzleDefinition, railCell } from '../../src/game/types';

describe('random puzzle generator', () => {
  it('creates a valid puzzle whose clues admit a solution', () => {
    const puzzle = generateRandomPuzzle({
      id: 'generated-test',
      rows: 3,
      columns: 4,
      seed: 1234,
    });

    expect(validatePuzzleDefinition(puzzle)).toEqual({ valid: true, errors: [] });
    expect(puzzle.rowClues.reduce((sum, clue) => sum + clue, 0)).toBe(
      puzzle.columnClues.reduce((sum, clue) => sum + clue, 0),
    );
    expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
    expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
    expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
  });

  it('is reproducible when given the same seed', () => {
    const options = {
      id: 'generated-test',
      rows: 5,
      columns: 5,
      seed: '2026-09-24',
    };

    expect(generateRandomPuzzle(options)).toEqual(generateRandomPuzzle(options));
    expect(generateRandomPuzzle({ ...options, seed: '2026-09-25' })).not.toEqual(
      generateRandomPuzzle(options),
    );
  });

  it('uses seedrandom’s stable sequence for an ISO date seed', () => {
    const firstRandom = seedrandom('2026-09-24');
    const secondRandom = seedrandom('2026-09-24');

    expect([firstRandom(), firstRandom(), firstRandom()]).toEqual([
      0.16693203630046183,
      0.6189852309278054,
      0.5002467762225018,
    ]);

    expect([secondRandom(), secondRandom(), secondRandom()]).toEqual([
      0.16693203630046183,
      0.6189852309278054,
      0.5002467762225018,
    ]);
  });

  it('is reproducible with numeric campaign seeds', () => {
    const options = {
      id: 'campaign-seed-test',
      rows: 5,
      columns: 5,
      seed: 0x54520000,
    };

    expect(generateRandomPuzzle(options)).toEqual(generateRandomPuzzle(options));
  });

  it('supports one-row and one-column grids', () => {
    for (const [rows, columns] of [[1, 4], [4, 1]] as const) {
      const puzzle = generateRandomPuzzle({
        id: `${rows}x${columns}`,
        rows,
        columns,
        seed: 1234,
      });

      expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
      expect(puzzle.rowClues.every((clue) => clue > 0)).toBe(true);
      expect(puzzle.columnClues.every((clue) => clue > 0)).toBe(true);
      expect(countPuzzleSolutions(puzzle)).toBeGreaterThan(0);
    }
  });

  it('prefills the endpoint rails and opens both toward the outside', () => {
    const puzzle = generateRandomPuzzle({
      id: 'walk-01',
      rows: 5,
      columns: 5,
      seed: 20260922,
    });
    const forcedCells = puzzle.forcedCells ?? [];
    const entryCell = forcedCells.find(
      (cell) =>
        cell.position.row === puzzle.entry.position.row &&
        cell.position.column === puzzle.entry.position.column,
    );
    const exitCell = forcedCells.find(
      (cell) =>
        cell.position.row === puzzle.exit.position.row &&
        cell.position.column === puzzle.exit.position.column,
    );

    expect(forcedCells).toHaveLength(2);
    expect(entryCell?.connections).toContain(puzzle.entry.side);
    expect(exitCell?.connections).toContain(puzzle.exit.side);
    expect(isInside(puzzle, move(puzzle.entry.position, puzzle.entry.side))).toBe(false);
    expect(isInside(puzzle, move(puzzle.exit.position, puzzle.exit.side))).toBe(false);
    expect(validatePuzzleDefinition(puzzle).valid).toBe(true);
  });

  it('rejects grids too small to have distinct endpoints', () => {
    expect(() =>
      generateRandomPuzzle({
        id: 'too-small',
        rows: 1,
        columns: 1,
        seed: 1,
      }),
    ).toThrow(RangeError);
  });

  it('rejects an invalid numeric seed', () => {
    for (const seed of [Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() =>
        generateRandomPuzzle({
          id: 'invalid-seed',
          rows: 3,
          columns: 3,
          seed,
        }),
      ).toThrow(RangeError);
    }
  });

  it('ends every zone on a larger finale that mixes the grounds met so far', () => {
    const finales = CAMPAIGN_LEVELS.filter((level) => level.finale);

    expect(finales.map((level) => level.id)).toEqual([
      'campaign-50',
      'campaign-100',
      'campaign-150',
      'campaign-200',
      'campaign-250',
    ]);
    const last = getPuzzleById('campaign-250');
    expect(last?.bridges).toHaveLength(1);
    expect(last?.stations?.length).toBeGreaterThan(0);
    expect(last?.ice?.length).toBeGreaterThan(0);
    expect(last?.obstacles?.length).toBeGreaterThan(0);
  });

  it('gives the checkable finales a single solution', () => {
    for (const id of ['campaign-50', 'campaign-100', 'campaign-150']) {
      expect(countPuzzleSolutions(getPuzzleById(id)!)).toBe(1);
    }
  });
});

/** Lays the generator's own route on the board: it must solve the puzzle. */
function solutionGrid(puzzle: PuzzleDefinition, route: readonly Position[]): Grid {
  const grid = createInitialGrid(puzzle);
  const towards = (from: Position, to: Position): Direction =>
    to.row < from.row ? 'north' : to.row > from.row ? 'south' : to.column > from.column ? 'east' : 'west';
  route.forEach((position, index) => {
    const cellIndex = position.row * puzzle.columns + position.column;
    if (grid[cellIndex]?.kind === 'crossing') {
      return;
    }
    const previous = route[index - 1];
    const next = route[index + 1];
    grid[cellIndex] = railCell([
      previous ? towards(position, previous) : puzzle.entry.side,
      next ? towards(position, next) : puzzle.exit.side,
    ]);
  });
  return grid;
}

describe('special ground', () => {
  it('leaves a board without ground options exactly as before', () => {
    const plain = generateRandomPuzzle({ id: 'plain', rows: 5, columns: 5, seed: 7 });

    expect(generateRandomPuzzle({ id: 'plain', rows: 5, columns: 5, seed: 7, terrain: {} })).toEqual(
      plain,
    );
    expect(
      generateRandomPuzzle({
        id: 'plain',
        rows: 5,
        columns: 5,
        seed: 7,
        terrain: { obstacleShare: 0.4, stations: 2, ice: 3 },
      }),
    ).toMatchObject({ rowClues: plain.rowClues, columnClues: plain.columnClues, entry: plain.entry });
  });

  it('builds a route that crosses itself on a bridge', () => {
    const { puzzle, route } = generatePuzzleWithRoute({
      id: 'bridge',
      rows: 7,
      columns: 7,
      seed: 3,
      terrain: { bridge: true },
    });
    const bridge = puzzle.bridges?.[0];

    expect(bridge).toBeDefined();
    expect(route.filter((position) => position.row === bridge?.row && position.column === bridge.column)).toHaveLength(2);
    expect(analyzeGrid(puzzle, solutionGrid(puzzle, route)).isSolved).toBe(true);
  });

  it('gives every campaign zone its ground and keeps every level solvable', () => {
    const terrainsByZone = CAMPAIGN_LEVELS.reduce<Set<string>[]>((zones, level, index) => {
      const zone = Math.floor(index / CAMPAIGN_LEVELS_PER_ZONE);
      const { puzzle, route } = generatePuzzleWithRoute({
        id: level.id,
        rows: level.rows,
        columns: level.columns,
        seed: level.seed,
        ...(level.terrain ? { terrain: level.terrain } : {}),
      });
      expect(validatePuzzleDefinition(puzzle).errors).toEqual([]);
      expect(analyzeGrid(puzzle, solutionGrid(puzzle, route)).isSolved).toBe(true);
      zones[zone] ??= new Set();
      if (level.finale) {
        return zones;
      }
      for (const terrain of ['obstacles', 'stations', 'ice', 'bridges'] as const) {
        if ((puzzle[terrain]?.length ?? 0) > 0) {
          zones[zone]!.add(terrain);
        }
      }
      return zones;
    }, []);

    expect(terrainsByZone.map((zone) => Array.from(zone ?? []))).toEqual([
      [],
      ['obstacles'],
      ['stations'],
      ['ice'],
      ['bridges'],
    ]);
  });
});

describe('trace flag', () => {
  const options = {
    id: 'traced',
    rows: 7,
    columns: 7,
    seed: 3,
    terrain: { bridge: true, stations: 2, ice: 2, obstacleShare: 0.3 },
  };

  /** Generates the board in a generator loaded with the flag, and what it printed. */
  function generateWithFlag(flag: string) {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const previous = process.env.EXPO_PUBLIC_TRACE_GENERATOR;
    process.env.EXPO_PUBLIC_TRACE_GENERATOR = flag;
    try {
      let generated!: ReturnType<typeof generatePuzzleWithRoute>;
      jest.isolateModules(() => {
        const generator: typeof import('../../src/content/generator') = require('../../src/content/generator');
        generated = generator.generatePuzzleWithRoute(options);
      });
      return { ...generated, lines: log.mock.calls.map(([line]) => String(line)) };
    } finally {
      if (previous === undefined) {
        delete process.env.EXPO_PUBLIC_TRACE_GENERATOR;
      } else {
        process.env.EXPO_PUBLIC_TRACE_GENERATOR = previous;
      }
      log.mockRestore();
    }
  }

  it('prints nothing when it is off', () => {
    expect(generateWithFlag('').lines).toEqual([]);
  });

  it('prints the choices that lead to the board without changing it', () => {
    const { puzzle, route, lines } = generateWithFlag('1');
    const events = lines.map((line) => JSON.parse(line.replace('[generator] ', '')));
    const lastWalk = events.slice(events.map(({ event }) => event).lastIndexOf('entry'));
    const cellsOf = (ground: string) =>
      events.find((item) => item.event === 'ground' && item.ground === ground).cells;

    expect(puzzle).toEqual(generatePuzzleWithRoute(options).puzzle);
    expect(events[0]).toEqual({ event: 'seed', ...options });
    expect(lastWalk[0]).toEqual({ event: 'entry', ...puzzle.entry });
    expect(lastWalk[1]).toEqual({ event: 'bridge', position: puzzle.bridges?.[0] });
    expect([
      puzzle.entry.position,
      ...lastWalk.flatMap(({ event, cells }) => (event === 'move' ? cells : [])),
    ]).toEqual(route);
    expect(lastWalk).toContainEqual({ event: 'exit', ...puzzle.exit });
    expect(new Set(cellsOf('stations'))).toEqual(new Set(puzzle.stations));
    expect(new Set([...cellsOf('routeIce'), ...cellsOf('groundIce')])).toEqual(new Set(puzzle.ice));
    expect(new Set(cellsOf('obstacles'))).toEqual(new Set(puzzle.obstacles));
  });
});
