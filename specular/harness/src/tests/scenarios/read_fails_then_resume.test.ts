/** The read fails again and again; the return to the app asks once more, and the timer that is still set asks for nothing new. */
import { save, scenario } from '../app';
import { storageDevice } from '../device/storage';

scenario('read_fails_then_resume', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch('broken');
    await app.storageAnswers();
    await app.tap('tutorialSkipAccessibility');
    await app.pass(2100);
    await app.storageAnswers();
    await app.leaveApp();
    storageDevice.release();
    await app.sleep(1000);
    await app.returnToApp();
    await app.pass(5000); // the timer of the last failure
    await app.openSettings();
    await app.tap('sound');
  },
]);
