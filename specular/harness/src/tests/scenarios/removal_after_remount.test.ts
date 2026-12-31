/** The removal is answered after the activity was recreated: the old provider writes its old document. */
import { save, scenario } from '../app';

scenario('removal_after_remount', () => ({ save: save(1, (document) => { document.leaderboardRemoval = true; }) }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    const read = await app.nextRequest();
    await app.remount();
    await app.openSettings();
    await app.tap('sound');
    await app.serverHandles(read);
    await app.answerArrives(read);
  },
]);
