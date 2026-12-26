/** D-26: the older of two submissions reaches the server last. */
import { save, scenario } from '../app';

scenario('submissions_swap', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    const [older] = await app.sendDelay();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    const [, newer] = await app.sendDelay(2);
    await app.serverHandles(newer!);
    await app.answerArrives(newer!);
    await app.serverHandles(older!);
    await app.answerArrives(older!);
    await app.pass(3000); // nothing is sent again
  },
]);
