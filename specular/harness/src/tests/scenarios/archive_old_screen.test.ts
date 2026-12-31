/** MC-1: the way back to the archive closes the solved board; a board only looked at leaves the started one alone. */
import { save, scenario } from '../app';

scenario('archive_old_screen', () => ({ modes: ['archive'], day: 3, save: save(3) }), [
  async (app) => {
    await app.launch();
    await app.tap('archiveTitle');
    await app.openDay(2);
    await app.draw(0.5);
    await app.draw(1);
    await app.watchTrain();
    await app.tap('backToArchive');
    await app.openDay(1);
    await app.draw(0.5);
    await app.tap('previousScreen');
    await app.openDay(2); // a replay, nothing drawn
    await app.tap('previousScreen');
    await app.openDay(1);
    await app.draw(1);
  },
]);
