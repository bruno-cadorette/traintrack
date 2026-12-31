/** CR-3: a save imported from a weekly board that is already won; the imported save never opened it. */
import { save, scenario } from '../app';

scenario('import_from_won_weekly', () => ({ modes: ['weekly'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('weeklyChallenge');
    await app.draw(0.5);
    await app.draw(1);
    await app.watchTrain();
    await app.closeDialog();
    await app.openSettings();
    await app.importSave(save(1, undefined, 'importedplayer0000000001'));
    await app.closeSettings();
    await app.draw(0.5);
  },
]);
