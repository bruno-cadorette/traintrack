/** MC-16: a win while a submission is under way waits for it and is sent after it. */
import { save, scenario } from '../app';

scenario('submissions_swap', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    const read = await app.nextRequest();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.pass(2100); // waits for its turn
    await app.serverHandles(read);
    await app.answerArrives(read);
    await app.step(); // PATCH of the older one
    await app.exchange();
  },
]);
