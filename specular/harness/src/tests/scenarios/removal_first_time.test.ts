/** A name cleared before any record exists: the read finds nothing and the removal is done. */
import { save, scenario } from '../app';

scenario('removal_first_time', () => ({ save: save(1, (document) => { document.leaderboardRemoval = true; }) }), [
  async (app) => {
    await app.launch();
    await app.sendDelay();
    await app.step(); // 404
    await app.pass(3000);
  },
]);
