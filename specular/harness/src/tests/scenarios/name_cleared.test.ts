/** D-29: the player clears their name; nothing is sent and the old record stays. */
import { save, scenario } from '../app';

scenario('name_cleared', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.exchange();
    await app.openSettings();
    await app.rename('Anna');
    await app.sendDelay();
    await app.exchange();
    await app.rename('');
    await app.pass(3000);
  },
]);
