/** D-2: board A, then board B, then A again from the screen that stayed underneath. */
import { save, scenario } from '../app';

scenario('free_counted_twice', () => ({ modes: ['free'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('freePlayTitle');
    await app.tap('freePlayStart');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('freePlayChangeSettings');
    await app.tap('freePlayStart');
    await app.draw(1);
    await app.watchTrain();
    await app.closeDialog();
    await app.systemBack();
    await app.systemBack(); // board A, solved
    await app.openSettings();
    await app.tap('resetLevel');
    await app.answer('reset');
    await app.draw(1);
  },
]);
