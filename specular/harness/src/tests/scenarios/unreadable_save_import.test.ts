/** D-14: the stored save cannot be read; an imported one is accepted but never stored. */
import { boards, save, scenario } from '../app';

const imported = () =>
  save(1, (document) => {
    const puzzle = boards.daily(1);
    document.completedDaily = { '2026-11-02': puzzle.id };
    document.dailyBestTimes = { '2026-11-02': 65000 };
  }, 'importedplayer0000000001');

scenario('unreadable_save_import', () => ({ save: '{"version":2,"settings":{"langu' }), [
  async (app) => {
    await app.launch();
    await app.tap('tutorialSkipAccessibility');
    await app.openSettings();
    await app.importSave(imported());
    await app.closeSettings();
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('tutorialSkipAccessibility');
    await app.openSettings();
    await app.tap('sound');
  },
]);
