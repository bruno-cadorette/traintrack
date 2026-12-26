/** Writes fail for a while; quick changes share one write; the last one is stored in the end. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('write_fails', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await storageDevice.breakWrites();
    await app.tap('sound');
    await app.storageAnswers();
    await app.tap('vibration');
    await app.storageAnswers();
    storageDevice.release();
    await storageDevice.holdWrites();
    await app.tap('sound');
    await app.tap('vibration');
    await app.tap('sound');
    storageDevice.release();
    await app.settle();
  },
]);
