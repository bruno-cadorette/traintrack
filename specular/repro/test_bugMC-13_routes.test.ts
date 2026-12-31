/**
 * Helper for test_bugMC-13_run.sh: writes the drawing routes of the daily
 * puzzles used by the browser test. A player finds these by solving the puzzle.
 */
import { writeFileSync } from 'node:fs';

import { getDailyPuzzle } from '../src/content/daily';

it('writes the daily routes', () => {
  const routes = Object.fromEntries(
    ['2026-11-05', '2026-11-06', '2026-11-07'].map((date) => {
      const { rows, columns, solution } = getDailyPuzzle(date);
      expect(solution?.length).toBeGreaterThan(1);
      return [date, { rows, columns, solution }];
    }),
  );
  writeFileSync(process.env.ROUTES_OUT!, JSON.stringify(routes));
});
