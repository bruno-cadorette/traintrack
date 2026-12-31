/** A stored draft that is already solved, which the game itself never writes: the second effect records it. */
import { boards, gridAt, save, scenario, timeOf } from '../app';

const stored = () =>
  save(1, (document) => {
    const puzzle = boards.daily(1);
    document.dailyDraft = {
      date: '2026-11-02', puzzleId: puzzle.id, grid: gridAt(puzzle, 1), startedAtMs: timeOf(1, '08:00'),
    };
  });

scenario('solved_draft', () => ({ save: stored() }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
  },
]);
