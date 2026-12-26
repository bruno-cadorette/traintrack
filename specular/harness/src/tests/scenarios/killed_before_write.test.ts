/** SIGKILL while setItem still waits: the last moves are not in the file. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('killed_before_write', () => ({ gridMax: 3, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.34);
    await storageDevice.holdWrites();
    await app.draw(0.67);
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
