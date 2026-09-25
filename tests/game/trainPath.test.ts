import { createInitialGrid } from '../../src/game/rules';
import { pointAtDistance, routePoints, traceRoute } from '../../src/game/trainPath';
import { PuzzleDefinition, railCell } from '../../src/game/types';
import { FULL_LINE_TEST_PUZZLE } from '../puzzleFixtures';

const TURNING_PUZZLE: PuzzleDefinition = {
  id: 'turning',
  rows: 2,
  columns: 2,
  rowClues: [2, 1],
  columnClues: [1, 2],
  entry: { position: { row: 0, column: 0 }, side: 'west' },
  exit: { position: { row: 1, column: 1 }, side: 'south' },
};

describe('train route', () => {
  it('follows the rails from the entry to the exit', () => {
    const puzzle = FULL_LINE_TEST_PUZZLE;
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'east']);
    grid[2] = railCell(['east', 'west']);

    expect(traceRoute(puzzle, grid)).toEqual([
      { index: 0, from: 'west', to: 'east' },
      { index: 1, from: 'west', to: 'east' },
      { index: 2, from: 'west', to: 'east' },
    ]);
  });

  it('returns no route when the track is broken', () => {
    const puzzle = FULL_LINE_TEST_PUZZLE;
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'south']);

    expect(traceRoute(puzzle, grid)).toBeNull();
  });

  it('rolls in and out past the grid edges and follows the curves', () => {
    const grid = createInitialGrid(TURNING_PUZZLE);
    grid[0] = railCell(['west', 'east']);
    grid[1] = railCell(['west', 'south']);
    grid[3] = railCell(['north', 'south']);
    const route = traceRoute(TURNING_PUZZLE, grid)!;

    const points = routePoints(TURNING_PUZZLE, route, 0.5);
    const first = points[0]!;
    const last = points[points.length - 1]!;

    expect(first).toMatchObject({ x: -0.5, y: 0.5, angle: 0, distance: 0 });
    expect(last.x).toBeCloseTo(1.5);
    expect(last.y).toBeCloseTo(2.5);
    expect(last.angle).toBeCloseTo(90);
    // Lead-in, straight cell, quarter turn, straight cell, lead-out.
    expect(last.distance).toBeCloseTo(0.5 + 1 + Math.PI / 4 + 1 + 0.5, 2);
    // The quarter turn keeps half a cell from its corner, like the rail artwork.
    points
      .filter((point) => point.x > 1 && point.y < 1)
      .forEach((point) => {
        expect(Math.hypot(point.x - 1, point.y - 1)).toBeCloseTo(0.5);
      });
  });

  it('finds the point at any distance along the route, clamped to its ends', () => {
    const puzzle = FULL_LINE_TEST_PUZZLE;
    const grid = createInitialGrid(puzzle);
    grid[1] = railCell(['west', 'east']);
    grid[2] = railCell(['west', 'east']);
    const points = routePoints(puzzle, traceRoute(puzzle, grid)!, 0.5);

    expect(pointAtDistance(points, 1.75)).toMatchObject({ x: 1.25, y: 0.5, angle: 0 });
    expect(pointAtDistance(points, -1)).toMatchObject({ x: -0.5, y: 0.5 });
    expect(pointAtDistance(points, 99)).toMatchObject({ x: 3.5, y: 0.5 });
  });
});
