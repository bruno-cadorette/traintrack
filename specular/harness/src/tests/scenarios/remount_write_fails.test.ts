/** The activity is recreated while a write is pending, and that write then fails: nothing says so. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('remount_write_fails', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await storageDevice.breakWrites(400);
    await app.tap('sound');
    await app.remount();
    await app.storageAnswers();
    storageDevice.release();
    await app.pass(1000);
  },
]);
