/** D-26: a submission the client gave up on is applied after the newer one. */
import { save, scenario } from '../app';

scenario('submission_applied_late', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    const [older] = await app.sendDelay();
    await app.timeoutPasses();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    const requests = await app.sendDelay(2);
    const newer = requests.find(({ id }) => id !== older!.id)!;
    await app.serverHandles(newer);
    await app.answerArrives(newer);
    await app.serverHandles(older!);
  },
]);
