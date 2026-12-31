/** MC-16: a late older write lands between the read and the write of the newer one, which is tried again. */
import { save, scenario } from '../app';

scenario('submission_conflict', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step();
    const older = await app.nextRequest();
    await app.timeoutPasses();
    await app.openSettings();
    await app.rename('Anna');
    await app.sendDelay();
    await app.step(); // reads revision 0
    const newer = await app.nextRequest();
    await app.serverHandles(older); // revision 1
    await app.serverHandles(newer);
    await app.answerArrives(newer); // conflict
    await app.pass(15100);
    await app.exchange();
  },
]);
