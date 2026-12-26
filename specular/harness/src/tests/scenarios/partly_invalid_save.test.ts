/** A save with one invalid entry: loaded without it, the player is told, the next change is stored. */
import { boards, gridAt, save, scenario, timeOf } from '../app';

const stored = () =>
  save(1, (document) => {
    const puzzle = boards.daily(1);
    document.dailyDraft = {
      date: '2026-11-02', puzzleId: puzzle.id, grid: gridAt(puzzle, 0.5), startedAtMs: timeOf(1, '08:00'),
    };
  });

scenario('partly_invalid_save', () => ({
  save: stored(),
  damage: (text) => text.replace('"reminderHour":18', '"reminderHour":7'),
}), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
