/** D-6: finishing yesterday's board, left under the tutorial, erases today's. */
import { save, scenario } from '../app';

scenario('old_daily_completes', () => ({ save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.tutorialToMenu();
    await app.awayUntil(2, '08:00');
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
    await app.systemBack();
    await app.systemBack(); // the tutorial
    await app.systemBack(); // the board of day 1
    await app.draw(1);
  },
]);
