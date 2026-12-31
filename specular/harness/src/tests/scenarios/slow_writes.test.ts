/** A slow write lands after its 10 s and takes the message of the next one away. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('slow_writes', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await storageDevice.holdWrites();
    await app.tap('sound');
    await app.pass(5000);
    await app.tap('sound');
    await app.pass(5100); // the first one is announced
    await app.pass(5000); // and the second
    storageDevice.release();
    await app.settle();
  },
]);
