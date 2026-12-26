/** D-24: the archive drawn before midnight still offers yesterday as today's puzzle. */
import { save, scenario } from '../app';

scenario('stale_archive', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.awayUntil(1, '23:59:55');
    await app.tap('archiveTitle');
    await app.passUntil(2, '00:00:05');
    await app.openDay(1);
    await app.draw(1);
  },
]);
