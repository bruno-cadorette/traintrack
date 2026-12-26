/** D-15: the first read fails, storage recovers at once, yet nothing of the session is stored. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('read_fails_once', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch('broken');
    await app.settle();
    storageDevice.release();
    await app.tap('tutorialSkipAccessibility');
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.watchTrain();
    await app.kill();
  },
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
  },
]);
