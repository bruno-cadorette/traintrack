/** D-12: the activity is recreated while one write runs and a newer one waits. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('remount_loses_change', () => ({ gridMax: 3, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await storageDevice.holdWrites();
    await app.draw(0.34);
    await app.draw(0.67);
    await app.remount();
    storageDevice.release();
    await app.settle();
    await app.openSettings();
    await app.tap('sound');
  },
]);
