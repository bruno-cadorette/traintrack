/** MC-17: a broken connection and a 503 are tried again, by timer and on the return to the app. */
import { save, scenario } from '../app';

scenario('submission_never_retried', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.connectionDrops(await app.nextRequest());
    await app.pass(15100);
    await app.serverRefuses(await app.nextRequest());
    await app.leaveApp();
    await app.sleep(5000);
    await app.returnToApp();
    await app.exchange();
  },
]);
