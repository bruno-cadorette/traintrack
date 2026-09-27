// The server regenerates puzzles with the game's own code and seeds, then checks
// submitted grids with the game's rules: a score only counts for a real solution.
import { DAILY_ARCHIVE_START } from '../../src/content/daily';
import { getPuzzleById } from '../../src/content/puzzles';
import { isDateKey } from '../../src/game/daily';
import { analyzeGrid, isDirection, isValidConnections } from '../../src/game/rules';
import type { CellState, Grid, PuzzleDefinition } from '../../src/game/types';

export { computePuzzlePoints } from '../../src/game/scoring';

const DAILY_ID = /^daily-(\d{4}-\d{2}-\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Campaign levels, or daily puzzles from the archive's first day up to the
 * latest date any time zone has reached.
 */
export function findPlayablePuzzle(puzzleId: string, nowMs: number): PuzzleDefinition | null {
  const date = DAILY_ID.exec(puzzleId)?.[1];
  if (date !== undefined) {
    const latest = new Date(nowMs + DAY_MS).toISOString().slice(0, 10);
    if (!isDateKey(date) || date < DAILY_ARCHIVE_START || date > latest) {
      return null;
    }
  }
  return getPuzzleById(puzzleId) ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseCell(value: unknown): CellState | null {
  if (!isRecord(value)) {
    return null;
  }
  switch (value.kind) {
    case 'unknown':
    case 'empty':
    case 'uncertain':
      return { kind: value.kind };
    case 'placeholder':
      return isDirection(value.incoming) ? { kind: 'placeholder', incoming: value.incoming } : null;
    case 'rail':
      return isValidConnections(value.connections)
        ? { kind: 'rail', connections: [value.connections[0], value.connections[1]] }
        : null;
    default:
      return null;
  }
}

export function parseGrid(value: unknown, puzzle: PuzzleDefinition): Grid | null {
  if (!Array.isArray(value) || value.length !== puzzle.rows * puzzle.columns) {
    return null;
  }
  const grid: Grid = [];
  for (const item of value) {
    const cell = parseCell(item);
    if (!cell) {
      return null;
    }
    grid.push(cell);
  }
  return grid;
}

export function isSolution(puzzle: PuzzleDefinition, grid: Grid): boolean {
  return analyzeGrid(puzzle, grid).isSolved;
}
