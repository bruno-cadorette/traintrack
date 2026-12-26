/** The server applies a submission but its answer never arrives: the client gives up and forgets it was sent. */
import { save, scenario } from '../app';

scenario('answer_lost', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await app.rename('Anna');
    const [request] = await app.sendDelay();
    await app.serverHandles(request!);
    await app.timeoutPasses();
    await app.pass(3000);
  },
]);
