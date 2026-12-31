/** The activity is recreated while an older name is being sent; its GET is answered late and it overwrites the newer name. */
import { save, scenario } from '../app';

scenario('old_delivery_after_remount', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    const older = await app.nextRequest(); // GET of 'Ann', slow
    await app.openSettings();
    await app.rename('Lou');
    await app.remount();
    await app.sendDelay(2);
    await app.step(); // GET of 'Lou'
    await app.step(); // PATCH of 'Lou', revision 1
    await app.serverHandles(older);
    await app.answerArrives(older); // reads revision 1
    await app.step(); // PATCH of 'Ann', revision 2
    await app.pass(3000);
  },
]);
