/** MC-15: the archive left open over midnight; yesterday opens as an archive game. */
import { save, scenario } from '../app';

scenario('stale_archive', () => ({ modes: ['daily', 'archive'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.awayUntil(1, '23:59:55');
    await app.tap('archiveTitle');
    await app.passUntil(2, '00:00:05');
    await app.openDay(1);
    await app.draw(1);
    await app.watchTrain();
    await app.tap('backToArchive');
    await app.openDay(2);
    await app.draw(1);
  },
]);
