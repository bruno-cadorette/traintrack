import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createInitialGrid } from '../../src/game/rules';
import { computePuzzlePoints, findPlayablePuzzle, isSolution, parseGrid } from '../src/puzzles';
import { solvedGrid } from './helpers';

const NOW = Date.parse('2026-09-27T12:00:00.000Z');

describe('puzzles', () => {
  it('finds campaign levels and daily puzzles from the archive up to today', () => {
    assert.equal(findPlayablePuzzle('campaign-01', NOW)?.id, 'campaign-01');
    assert.equal(findPlayablePuzzle('daily-2025-01-01', NOW)?.id, 'daily-2025-01-01');
    // Some time zones are already a day ahead of UTC.
    assert.ok(findPlayablePuzzle('daily-2026-09-28', NOW));
    assert.equal(findPlayablePuzzle('daily-2026-09-30', NOW), null);
    assert.equal(findPlayablePuzzle('daily-2024-12-31', NOW), null);
    assert.equal(findPlayablePuzzle('daily-2026-02-30', NOW), null);
    assert.equal(findPlayablePuzzle('campaign-999', NOW), null);
  });

  it('only accepts a grid of the right size made of known cells', () => {
    const puzzle = findPlayablePuzzle('campaign-01', NOW)!;
    const grid = solvedGrid(puzzle);
    assert.ok(parseGrid(grid, puzzle));
    assert.equal(parseGrid(grid.slice(1), puzzle), null);
    assert.equal(parseGrid([...grid.slice(1), { kind: 'teleporter' }], puzzle), null);
    assert.equal(
      parseGrid([...grid.slice(1), { kind: 'rail', connections: ['north', 'north'] }], puzzle),
      null,
    );
    assert.equal(parseGrid('grid', puzzle), null);
  });

  it('checks solutions with the game rules', () => {
    const puzzle = findPlayablePuzzle('daily-2026-09-27', NOW)!;
    assert.equal(isSolution(puzzle, solvedGrid(puzzle)), true);
    assert.equal(isSolution(puzzle, createInitialGrid(puzzle)), false);
  });

  it('rewards bigger boards, speed and going without hints', () => {
    const small = { rows: 3, columns: 3 };
    const big = { rows: 6, columns: 6 };
    // 90 for the board, half again without a hint, no speed bonus past the target time.
    assert.deepEqual(computePuzzlePoints(small, 60_000, false), {
      base: 90,
      speedBonus: 0,
      noHintBonus: 45,
      total: 135,
    });
    assert.equal(computePuzzlePoints(small, 0, true).total, 180);
    assert.ok(computePuzzlePoints(big, 60_000, false).total > computePuzzlePoints(small, 5_000, false).total);
    assert.ok(computePuzzlePoints(big, 30_000, false).total > computePuzzlePoints(big, 60_000, false).total);
  });
});
