/** MC-16: a write the client gave up on is applied after a newer one, which it cannot undo. */
import { save, scenario } from '../app';

scenario('submission_applied_late', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step();
    const older = await app.nextRequest();
    await app.timeoutPasses();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.sendDelay();
    await app.exchange();
    await app.serverHandles(older); // refused: its revision is not above the stored one
    await app.pass(3000);
  },
]);
