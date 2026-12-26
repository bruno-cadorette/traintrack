/** D-7: a save imported inside a running game; the next gesture writes the old board into it. */
import { boards, gridAt, save, scenario, timeOf } from '../app';

const imported = () =>
  save(1, (document) => {
    const puzzle = boards.daily(1);
    document.dailyDraft = {
      date: '2026-11-02', puzzleId: puzzle.id, grid: gridAt(puzzle, 0.67), startedAtMs: timeOf(1, '08:00'),
    };
  }, 'importedplayer0000000001');

scenario('import_during_game', () => ({ gridMax: 3, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.34);
    await app.openSettings();
    await app.importSave(imported());
    await app.closeSettings();
    await app.tap('undo');
  },
]);
