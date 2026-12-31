/**
 * Helper of test_bugCR-D-9_older_copy.mjs, not a check of its own: writes the
 * winning route of the first campaign levels, so the browser test can win
 * them by dragging on the real board like a player.
 * Run from the checkout's tests/ folder (test_bugCR-D-9_run.sh copies it there).
 */
import { writeFileSync } from 'node:fs';

import { CAMPAIGN_LEVELS } from '../src/content/campaignLevels';
import { getPuzzleById } from '../src/content/puzzles';
import { findPuzzleSolutions } from '../src/content/solutionValidator';

it('writes the routes', () => {
  const routes = CAMPAIGN_LEVELS.slice(0, 6).map(({ id }, index) => {
    const puzzle = getPuzzleById(id)!;
    const [route] = findPuzzleSolutions(puzzle, undefined, 1);
    return {
      level: index + 1,
      id,
      rows: puzzle.rows,
      columns: puzzle.columns,
      route: route!.map(({ position }) => [position.row, position.column]),
    };
  });
  writeFileSync(process.env.CRD9_ROUTES!, JSON.stringify(routes));
  expect(routes.every(({ route }) => route.length > 1)).toBe(true);
});
