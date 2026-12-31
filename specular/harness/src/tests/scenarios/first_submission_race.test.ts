/** MC-18: name changed while the first submission creates the record; the change is sent after it. */
import { save, scenario } from '../app';

scenario('first_submission_race', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }, null) }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step(); // GET: 404
    const post = await app.nextRequest();
    await app.openSettings();
    await app.rename('Lou');
    await app.pass(2100); // waits for its turn
    await app.serverHandles(post);
    await app.answerArrives(post);
    await app.exchange();
    await app.pass(3000);
  },
]);
