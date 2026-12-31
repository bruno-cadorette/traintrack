/** The first read fails and a weekly board is opened; the save is read while it is open; leaving it replaces the stored game. */
import { boards, gridAt, save, scenario } from '../app';
import { storageDevice } from '../device/storage';

const stored = () =>
  save(1, (document) => {
    const puzzle = boards.weekly(1);
    document.weeklyDraft = { week: '2026-W45', puzzleId: puzzle.id, grid: gridAt(puzzle, 0.5), elapsedMs: 0 };
  });

scenario('read_fails_game_left_open', () => ({ modes: ['weekly'], save: stored() }), [
  async (app) => {
    await app.launch('broken');
    await app.storageAnswers();
    await app.tap('tutorialSkipAccessibility');
    await app.storageAnswers();
    await app.tap('weeklyChallenge');
    storageDevice.release();
    await app.pass(4100); // the save is read; the open board stays empty
    await app.tap('previousScreen');
    await app.tap('weeklyChallenge');
  },
]);
