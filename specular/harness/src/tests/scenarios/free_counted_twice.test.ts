/** MC-6: a free board solved again after a reset, and after another one, counts once. */
import { save, scenario } from '../app';

scenario('free_counted_twice', () => ({ modes: ['free'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('freePlayTitle');
    await app.tap('freePlayStart');
    await app.draw(1);
    await app.watchTrain();
    await app.closeDialog();
    await app.openSettings();
    await app.tap('resetLevel');
    await app.answer('reset');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('freePlayChangeSettings');
    await app.tap('freePlayStart');
    await app.draw(0.5);
    await app.tap('previousScreen');
    await app.tap('freePlayResume');
    await app.draw(1);
  },
]);
