import {
  BRIDGE_RISE,
  CUTTING_DEPTH,
  cellAtPoint,
  cellOrigin,
  sampleAt,
  sampleRoute,
  trackThroughCell,
} from '../../src/game/three/trackPath';
import { createInitialGrid } from '../../src/game/rules';
import { traceRoute } from '../../src/game/trainPath';
import { PuzzleDefinition, railCell } from '../../src/game/types';

const BRIDGE_PUZZLE: PuzzleDefinition = {
  id: 'bridge',
  rows: 3,
  columns: 3,
  rowClues: [2, 3, 2],
  columnClues: [2, 3, 2],
  entry: { position: { row: 1, column: 0 }, side: 'west' },
  exit: { position: { row: 2, column: 0 }, side: 'west' },
  bridges: [{ row: 1, column: 1 }],
};

describe('3D board geometry', () => {
  it('runs a track from side to side, straight or round the corner', () => {
    const straight = trackThroughCell('west', 'east');
    const turn = trackThroughCell('west', 'north');

    expect(straight[0]).toEqual({ x: 0, y: 0, z: 0.5 });
    expect(straight[straight.length - 1]).toEqual({ x: 1, y: 0, z: 0.5 });
    expect(turn[0]!.x).toBeCloseTo(0);
    expect(turn[0]!.z).toBeCloseTo(0.5);
    expect(turn[turn.length - 1]!.x).toBeCloseTo(0.5);
    expect(turn[turn.length - 1]!.z).toBeCloseTo(0);
  });

  it('humps the east–west track over a bridge and sinks the other under it', () => {
    const over = trackThroughCell('west', 'east', true);
    const under = trackThroughCell('north', 'south', true);

    expect(Math.max(...over.map((point) => point.y))).toBeCloseTo(BRIDGE_RISE);
    expect(Math.min(...under.map((point) => point.y))).toBeCloseTo(-CUTTING_DEPTH);
    expect(over[0]!.y).toBeCloseTo(0);
    expect(under[under.length - 1]!.y).toBeCloseTo(0);
  });

  it('maps board points back to the cell under them', () => {
    const puzzle = { rows: 4, columns: 5 };
    for (let index = 0; index < 20; index += 1) {
      const origin = cellOrigin(puzzle, index);
      expect(cellAtPoint(puzzle, origin.x + 0.5, origin.z + 0.5)).toBe(index);
    }
    expect(cellAtPoint(puzzle, -3, 0)).toBeNull();
  });

  it('follows the finished route over and under the bridge', () => {
    const grid = createInitialGrid(BRIDGE_PUZZLE);
    grid[3] = railCell(['west', 'east']);
    grid[5] = railCell(['west', 'north']);
    grid[2] = railCell(['south', 'west']);
    grid[1] = railCell(['east', 'south']);
    grid[7] = railCell(['north', 'west']);
    grid[6] = railCell(['east', 'west']);
    const samples = sampleRoute(BRIDGE_PUZZLE, grid, traceRoute(BRIDGE_PUZZLE, grid)!, 1);
    const heights = samples.map((sample) => sample.y);

    expect(Math.max(...heights)).toBeCloseTo(BRIDGE_RISE);
    expect(Math.min(...heights)).toBeCloseTo(-CUTTING_DEPTH);
    expect(samples[0]).toMatchObject({ x: -2.5, z: 0 });
    expect(samples[samples.length - 1]).toMatchObject({ x: -2.5, z: 1 });
    const middle = sampleAt(samples, samples[samples.length - 1]!.distance / 2);
    expect(Number.isFinite(middle.x)).toBe(true);
  });
});
