/** D-5: replaying yesterday's puzzle from its summary erases today's board. */
import { save, scenario } from '../app';

scenario('replay_drops_today', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.watchTrain();
    await app.tap('menu');
    await app.awayUntil(2, '08:00');
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.systemBack();
    await app.systemBack(); // the summary of day 1
    await app.tap('replay');
  },
]);
