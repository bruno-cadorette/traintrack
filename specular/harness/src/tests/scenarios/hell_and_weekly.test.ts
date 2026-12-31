/** Hell: clear a level, go down, leave, come back. Weekly: solve it and replay it, then back to the menu. */
import { save, scenario } from '../app';

scenario('hell_and_weekly', () => ({ modes: ['hell', 'weekly'], save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('hellTitle');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('hellNextLevel');
    await app.draw(0.5);
    await app.tap('previousScreen');
    await app.tap('hellTitle');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('backToMenu');
    await app.tap('weeklyChallenge');
    await app.draw(0.5);
    await app.draw(1);
    await app.watchTrain();
    await app.tap('replay');
    await app.draw(0.5);
  },
]);
