/** D-4: an older archive screen, still in the stack, takes the slot of the newer board. */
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
    await app.tap('backToMenu'); // the archive's own back button: day 2, solved
    await app.tap('undo');
  },
]);
