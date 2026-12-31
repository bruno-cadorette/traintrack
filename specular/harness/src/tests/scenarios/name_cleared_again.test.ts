/** The name is cleared, typed again and cleared while it is being sent: the player stays on the boards. */
import { save, scenario } from '../app';

scenario('name_cleared_again', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.exchange();
    await app.openSettings();
    await app.rename('');
    await app.sendDelay();
    await app.exchange();
    await app.rename('Ann');
    await app.sendDelay();
    await app.step();
    const patch = await app.nextRequest();
    await app.rename('');
    await app.serverHandles(patch);
    await app.answerArrives(patch);
    await app.pass(60000);
  },
]);
