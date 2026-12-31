/** D-13: one setItem never settles; the player goes on, the process is killed, everything since is gone. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('write_never_answers', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await storageDevice.holdWrites();
    await app.draw(0.5);
    app.reportHang(); // the lock is never released again
    await app.draw(1);
    await app.watchTrain();
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
  },
]);
