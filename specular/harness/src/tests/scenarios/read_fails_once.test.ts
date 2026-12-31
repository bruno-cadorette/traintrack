/** MC-9: the first read fails; the change made meanwhile is stored with the save that is read later. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('read_fails_once', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch('broken');
    await app.storageAnswers();
    await app.tap('tutorialSkipAccessibility');
    await app.openSettings();
    await app.tap('sound');
    await app.storageAnswers();
    storageDevice.release();
    await app.closeSettings();
    await app.pass(2100);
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
