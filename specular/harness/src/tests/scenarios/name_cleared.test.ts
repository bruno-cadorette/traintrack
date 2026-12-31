/** MC-19: a cleared name empties the record; a new name fills it again. */
import { save, scenario } from '../app';

scenario('name_cleared', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.exchange();
    await app.openSettings();
    await app.rename('');
    await app.sendDelay();
    await app.exchange();
    await app.pass(3000);
    await app.rename('Anna');
    await app.sendDelay();
    await app.exchange();
  },
]);
