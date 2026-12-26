/** Reminders on in the save, permission refused by the system: the sync stops after its cancel. */
import { save, scenario } from '../app';

scenario('reminders_denied', () => ({ notifGranted: false, save: save(1, (document) => { document.settings.reminderEnabled = true; }) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
