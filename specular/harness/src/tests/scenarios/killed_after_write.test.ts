/** SIGKILL after the file has the write but before the app hears of it; reminders outlive the process. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('killed_after_write', () => ({ save: save(1, (document) => { document.settings.reminderEnabled = true; }) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await storageDevice.holdWrites();
    await app.draw(0.5);
    await app.kill({ applied: true });
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
