import { isInside, oppositeDirection } from '../rules';
import type { RouteStep } from '../trainPath';
import { Direction, Grid, PuzzleDefinition } from '../types';

/*
 * Geometry of the 3D board, kept free of three.js so it can be tested alone.
 * World units are cells: the board lies on y = 0, centred on the origin, with
 * columns along +x and rows along +z (north is -z).
 */

/** Height of the deck's rails over the middle of a bridge cell. */
export const BRIDGE_RISE = 0.34;
/** How far the lower track sinks as it passes under a bridge. */
export const CUTTING_DEPTH = 0.16;

/** A point inside one cell: x across (west → east) and z down (north → south), both 0 to 1. */
export type LocalPoint = { x: number; y: number; z: number };
export type WorldPoint = { x: number; y: number; z: number };
export type RouteSample = WorldPoint & { distance: number };

const SIDE_MIDPOINTS: Record<Direction, [number, number]> = {
  north: [0.5, 0],
  east: [1, 0.5],
  south: [0.5, 1],
  west: [0, 0.5],
};

const OUTWARD: Record<Direction, [number, number]> = {
  north: [0, -1],
  east: [1, 0],
  south: [0, 1],
  west: [-1, 0],
};

export type Axis = 'h' | 'v';

export function axisOf(direction: Direction): Axis {
  return direction === 'east' || direction === 'west' ? 'h' : 'v';
}

/**
 * Height of a track crossing a bridge cell, `t` from 0 to 1 along it: the
 * east–west track humps over the deck, the north–south one dips under it.
 */
export function crossingHeight(axis: Axis, t: number): number {
  const bump = (1 - Math.cos(2 * Math.PI * t)) / 2;
  return axis === 'h' ? BRIDGE_RISE * bump : -CUTTING_DEPTH * bump;
}

/**
 * Points along a track entering a cell by `from` and leaving by `to`: a
 * straight line or a quarter circle round the shared corner, like the 2D art.
 */
export function trackThroughCell(
  from: Direction,
  to: Direction,
  crossing = false,
  samples = 12,
): LocalPoint[] {
  const [sx, sz] = SIDE_MIDPOINTS[from];
  const [ex, ez] = SIDE_MIDPOINTS[to];
  const points: LocalPoint[] = [];
  if (from === oppositeDirection(to)) {
    const axis = axisOf(from);
    for (let k = 0; k <= samples; k += 1) {
      const t = k / samples;
      points.push({
        x: sx + (ex - sx) * t,
        y: crossing ? crossingHeight(axis, t) : 0,
        z: sz + (ez - sz) * t,
      });
    }
    return points;
  }
  const cx = from === 'east' || to === 'east' ? 1 : 0;
  const cz = from === 'south' || to === 'south' ? 1 : 0;
  const start = Math.atan2(sz - cz, sx - cx);
  let sweep = Math.atan2(ez - cz, ex - cx) - start;
  if (sweep > Math.PI) {
    sweep -= 2 * Math.PI;
  } else if (sweep < -Math.PI) {
    sweep += 2 * Math.PI;
  }
  for (let k = 0; k <= samples; k += 1) {
    const angle = start + (sweep * k) / samples;
    points.push({ x: cx + Math.cos(angle) * 0.5, y: 0, z: cz + Math.sin(angle) * 0.5 });
  }
  return points;
}

/** A track drawn in from one side that stops short, for a provisional "?" end. */
export function partialTrack(incoming: Direction, reach = 0.7, samples = 6): LocalPoint[] {
  const [sx, sz] = SIDE_MIDPOINTS[incoming];
  const [dx, dz] = OUTWARD[oppositeDirection(incoming)];
  return Array.from({ length: samples + 1 }, (_, k) => {
    const t = (k / samples) * reach;
    return { x: sx + dx * t, y: 0, z: sz + dz * t };
  });
}

export function cellOrigin(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
  index: number,
): { x: number; z: number } {
  const row = Math.floor(index / puzzle.columns);
  const column = index % puzzle.columns;
  return { x: column - puzzle.columns / 2, z: row - puzzle.rows / 2 };
}

/** The cell under a point of the board plane, or null off the board. */
export function cellAtPoint(
  puzzle: Pick<PuzzleDefinition, 'rows' | 'columns'>,
  x: number,
  z: number,
): number | null {
  const column = Math.floor(x + puzzle.columns / 2);
  const row = Math.floor(z + puzzle.rows / 2);
  return isInside(puzzle, { row, column }) ? row * puzzle.columns + column : null;
}

/**
 * The train's line through the finished route, in world units, with the
 * climb over bridges. `lead` cells of track extend past the entry and exit.
 */
export function sampleRoute(
  puzzle: PuzzleDefinition,
  grid: Grid,
  route: readonly RouteStep[],
  lead: number,
): RouteSample[] {
  const points: WorldPoint[] = [];
  const push = (point: WorldPoint) => {
    const last = points[points.length - 1];
    if (
      !last ||
      Math.hypot(last.x - point.x, last.y - point.y, last.z - point.z) > 1e-6
    ) {
      points.push(point);
    }
  };

  route.forEach(({ index, from, to }, stepIndex) => {
    const origin = cellOrigin(puzzle, index);
    const local = trackThroughCell(from, to, grid[index]?.kind === 'crossing');
    if (stepIndex === 0) {
      const [ox, oz] = OUTWARD[from];
      const [sx, sz] = SIDE_MIDPOINTS[from];
      for (let k = 0; k < 8; k += 1) {
        const t = lead * (1 - k / 8);
        push({ x: origin.x + sx + ox * t, y: 0, z: origin.z + sz + oz * t });
      }
    }
    local.forEach((point) => push({ x: origin.x + point.x, y: point.y, z: origin.z + point.z }));
    if (stepIndex === route.length - 1) {
      const [ox, oz] = OUTWARD[to];
      const [ex, ez] = SIDE_MIDPOINTS[to];
      for (let k = 1; k <= 8; k += 1) {
        const t = (lead * k) / 8;
        push({ x: origin.x + ex + ox * t, y: 0, z: origin.z + ez + oz * t });
      }
    }
  });

  let distance = 0;
  return points.map((point, index) => {
    const before = points[index - 1];
    if (before) {
      distance += Math.hypot(point.x - before.x, point.y - before.y, point.z - before.z);
    }
    return { ...point, distance };
  });
}

/** Where the route passes `distance` cells from its start, clamped to its ends. */
export function sampleAt(samples: readonly RouteSample[], distance: number): WorldPoint {
  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  if (distance <= first.distance) {
    return first;
  }
  if (distance >= last.distance) {
    return last;
  }
  let low = 0;
  let high = samples.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (samples[middle]!.distance < distance) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const a = samples[low]!;
  const b = samples[high]!;
  const t = (distance - a.distance) / (b.distance - a.distance || 1);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Straight track reaching `lead` cells out from an entry or exit side, for the stubs off the board. */
export function stubTrack(
  puzzle: PuzzleDefinition,
  index: number,
  side: Direction,
  lead: number,
): WorldPoint[] {
  const origin = cellOrigin(puzzle, index);
  const [sx, sz] = SIDE_MIDPOINTS[side];
  const [ox, oz] = OUTWARD[side];
  return Array.from({ length: 7 }, (_, k) => {
    const t = (lead * k) / 6;
    return { x: origin.x + sx + ox * t, y: 0, z: origin.z + sz + oz * t };
  });
}
