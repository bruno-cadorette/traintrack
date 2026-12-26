/** SIGKILL with a submission on its way: the server carries it out, the next launch sends again. */
import { save, scenario } from '../app';
import { server } from '../server';

scenario('killed_with_request', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.openSettings();
    await app.rename('Anna');
    await app.sendDelay();
    await app.kill();
  },
  async (app) => {
    await app.launch();
    const [orphan] = await server.requests();
    await app.serverHandles(orphan!);
    await app.sendDelay();
    await app.exchange();
  },
]);
