import {
  connectionsOf,
  hasConnection,
  indexForPosition,
  isInside,
  move,
  oppositeDirection,
} from './rules';
import { Direction, Grid, PuzzleDefinition } from './types';

/** One cell of the route, entered by `from` and left by `to`. */
export type RouteStep = {
  index: number;
  from: Direction;
  to: Direction;
};

/** A point of the train's route, in cell units from the grid's top-left corner. */
export type RoutePoint = {
  x: number;
  y: number;
  /** Heading in degrees, 0 = east, 90 = south. Unwrapped so it never jumps by 360. */
  angle: number;
  /** Distance travelled from the start of the route, in cell units. */
  distance: number;
};

const SIDE_MIDPOINTS: Record<Direction, { x: number; y: number }> = {
  north: { x: 0.5, y: 0 },
  east: { x: 1, y: 0.5 },
  south: { x: 0.5, y: 1 },
  west: { x: 0, y: 0.5 },
};

const OUTWARD: Record<Direction, { x: number; y: number }> = {
  north: { x: 0, y: -1 },
  east: { x: 1, y: 0 },
  south: { x: 0, y: 1 },
  west: { x: -1, y: 0 },
};

/** Where the route passes `distance` cells from its start, clamped to its ends. */
export function pointAtDistance(
  points: readonly RoutePoint[],
  distance: number,
): RoutePoint {
  const first = points[0]!;
  if (distance <= first.distance) {
    return first;
  }
  for (let index = 1; index < points.length; index += 1) {
    const after = points[index]!;
    if (after.distance >= distance) {
      const before = points[index - 1]!;
      const span = after.distance - before.distance || 1;
      const ratio = (distance - before.distance) / span;
      return {
        x: before.x + (after.x - before.x) * ratio,
        y: before.y + (after.y - before.y) * ratio,
        angle: before.angle + (after.angle - before.angle) * ratio,
        distance,
      };
    }
  }
  return points[points.length - 1]!;
}

/** Points sampled along each quarter turn; straight rails need only their ends. */
const CURVE_SAMPLES = 8;

/**
 * Follows the rails from the entry to the exit. Returns null when the grid
 * does not hold one unbroken track between them.
 */
export function traceRoute(
  puzzle: PuzzleDefinition,
  grid: Grid,
): RouteStep[] | null {
  const steps: RouteStep[] = [];
  let position = puzzle.entry.position;
  let from = puzzle.entry.side;

  // Bridges are crossed twice, so the route can hold more steps than cells.
  while (steps.length < grid.length * 2) {
    const index = indexForPosition(puzzle, position);
    const cell = grid[index];
    if (!hasConnection(cell, from)) {
      return null;
    }
    const connections = connectionsOf(cell);
    const to =
      cell?.kind === 'crossing'
        ? oppositeDirection(from)
        : connections[0] === from
          ? connections[1]!
          : connections[0]!;
    steps.push({ index, from, to });

    const next = move(position, to);
    if (!isInside(puzzle, next)) {
      const reachedExit =
        index === indexForPosition(puzzle, puzzle.exit.position) &&
        to === puzzle.exit.side;
      return reachedExit ? steps : null;
    }
    position = next;
    from = oppositeDirection(to);
  }

  return null;
}

/**
 * Turns a route into points along the middle of the rails, following each
 * curve's arc. `leadCells` extends the route past the entry and the exit so
 * the train can roll in from outside the grid and out the other side.
 */
export function routePoints(
  puzzle: PuzzleDefinition,
  route: readonly RouteStep[],
  leadCells: number,
): RoutePoint[] {
  const raw: { x: number; y: number }[] = [];
  const push = (x: number, y: number) => {
    const last = raw[raw.length - 1];
    if (!last || Math.abs(last.x - x) > 1e-6 || Math.abs(last.y - y) > 1e-6) {
      raw.push({ x, y });
    }
  };

  route.forEach(({ index, from, to }, stepIndex) => {
    const row = Math.floor(index / puzzle.columns);
    const column = index % puzzle.columns;
    const start = SIDE_MIDPOINTS[from];
    const end = SIDE_MIDPOINTS[to];

    if (stepIndex === 0) {
      const out = OUTWARD[from];
      push(column + start.x + out.x * leadCells, row + start.y + out.y * leadCells);
    }

    if (from === oppositeDirection(to)) {
      push(column + start.x, row + start.y);
      push(column + end.x, row + end.y);
    } else {
      // A turn is a quarter circle around the cell corner both sides share,
      // exactly like the rail artwork.
      const corner = {
        x: from === 'east' || to === 'east' ? 1 : 0,
        y: from === 'south' || to === 'south' ? 1 : 0,
      };
      const startAngle = Math.atan2(start.y - corner.y, start.x - corner.x);
      let sweep = Math.atan2(end.y - corner.y, end.x - corner.x) - startAngle;
      if (sweep > Math.PI) {
        sweep -= 2 * Math.PI;
      } else if (sweep < -Math.PI) {
        sweep += 2 * Math.PI;
      }
      for (let sample = 0; sample <= CURVE_SAMPLES; sample += 1) {
        const angle = startAngle + (sweep * sample) / CURVE_SAMPLES;
        push(
          column + corner.x + Math.cos(angle) * 0.5,
          row + corner.y + Math.sin(angle) * 0.5,
        );
      }
    }

    if (stepIndex === route.length - 1) {
      const out = OUTWARD[to];
      push(column + end.x + out.x * leadCells, row + end.y + out.y * leadCells);
    }
  });

  let distance = 0;
  let previousAngle: number | undefined;
  return raw.map((point, pointIndex) => {
    const before = raw[Math.max(0, pointIndex - 1)]!;
    const after = raw[Math.min(raw.length - 1, pointIndex + 1)]!;
    let angle = (Math.atan2(after.y - before.y, after.x - before.x) * 180) / Math.PI;
    if (previousAngle !== undefined) {
      while (angle - previousAngle > 180) {
        angle -= 360;
      }
      while (angle - previousAngle < -180) {
        angle += 360;
      }
    }
    previousAngle = angle;
    if (pointIndex > 0) {
      distance += Math.hypot(point.x - before.x, point.y - before.y);
    }
    return { ...point, angle, distance };
  });
}
