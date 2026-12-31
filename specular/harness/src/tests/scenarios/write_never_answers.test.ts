/** MC-8: one setItem never settles; after 10 s the player is told, on the way out everything since is gone. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('write_never_answers', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await storageDevice.holdWrites();
    await app.draw(0.5);
    app.reportHang(); // the lock is never released again
    await app.pass(10100);
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
  },
]);
