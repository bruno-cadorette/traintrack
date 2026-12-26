/** D-27: the connection breaks, later a 503; the network is back but nothing is sent again. */
import { save, scenario } from '../app';

scenario('submission_never_retried', () => ({ save: save(1, (document) => { document.settings.playerName = 'Ann'; }), record: true }), [
  async (app) => {
    await app.launch();
    const [lost] = await app.sendDelay();
    await app.connectionDrops(lost!);
    await app.pass(5000);
    await app.tap('dailyPuzzle');
    await app.draw(1);
    const [refused] = await app.sendDelay();
    await app.serverRefuses(refused!);
    await app.pass(5000);
  },
]);
