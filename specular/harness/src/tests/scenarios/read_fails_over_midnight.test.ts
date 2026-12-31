/** CR-5: the daily is won while the save cannot be read; the save is read the next morning. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('read_fails_over_midnight', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch('broken');
    await app.storageAnswers();
    await app.tap('tutorialSkipAccessibility');
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.watchTrain();
    await app.storageAnswers();
    await app.leaveApp();
    storageDevice.release();
    await app.sleepUntil(2, '08:00');
    await app.returnToApp();
    await app.pass(1000);
  },
]);
