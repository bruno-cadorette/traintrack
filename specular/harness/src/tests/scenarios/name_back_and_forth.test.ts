/** The name goes back to the one the server had while another is being sent: the other one stays on the server. */
import { save, scenario } from '../app';

scenario('name_back_and_forth', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.exchange();
    await app.openSettings();
    await app.rename('Lou');
    await app.sendDelay();
    await app.step();
    const patch = await app.nextRequest();
    await app.rename('Ann');
    await app.serverHandles(patch);
    await app.answerArrives(patch);
    await app.pass(60000);
  },
]);
