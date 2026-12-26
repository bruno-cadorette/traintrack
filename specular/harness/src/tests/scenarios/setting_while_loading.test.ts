/** D-16: a setting changed, and a game opened, while the save is still being read. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('setting_while_loading', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch('slow');
    await app.openSettings();
    await app.tap('sound');
    await app.closeSettings();
    await app.tap('archiveTitle');
    await app.openDay(1);
    storageDevice.release();
    await app.settle();
    await app.draw(0.5);
  },
]);
