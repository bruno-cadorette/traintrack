/** The server applies a write but its answer never arrives: the client gives up and tries again. */
import { save, scenario } from '../app';

scenario('answer_lost', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step();
    await app.serverHandles(await app.nextRequest());
    await app.timeoutPasses();
    await app.pass(15100);
    await app.exchange();
  },
]);
