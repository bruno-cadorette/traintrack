/** The first read fails and the player only opens the daily puzzle: once read, the stored game is replaced by an empty board. */
import { boards, gridAt, save, scenario, timeOf } from '../app';
import { storageDevice } from '../device/storage';

const stored = () =>
  save(1, (document) => {
    const puzzle = boards.daily(1);
    document.dailyDraft = {
      date: '2026-11-02', puzzleId: puzzle.id, grid: gridAt(puzzle, 0.5), startedAtMs: timeOf(1, '08:00'),
    };
  });

scenario('read_fails_board_opened', () => ({ save: stored() }), [
  async (app) => {
    await app.launch('broken');
    await app.storageAnswers();
    await app.tap('tutorialSkipAccessibility');
    await app.tap('dailyPuzzle');
    await app.storageAnswers();
    storageDevice.release();
    await app.pass(8100); // the read is tried again and answers
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
  },
]);
