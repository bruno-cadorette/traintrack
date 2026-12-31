/** MC-18, remaining path: the creating POST is given up on, then applied; the next creation is refused for good. */
import { save, scenario } from '../app';

scenario('first_submission_late', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }, null) }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step(); // GET: 404
    const late = await app.nextRequest();
    await app.timeoutPasses();
    await app.openSettings();
    await app.rename('Lou');
    await app.sendDelay();
    await app.step(); // GET: still 404
    const refused = await app.nextRequest();
    await app.serverHandles(late); // Ann exists now
    await app.serverHandles(refused);
    await app.answerArrives(refused); // 400
    await app.pass(60000);
  },
]);
