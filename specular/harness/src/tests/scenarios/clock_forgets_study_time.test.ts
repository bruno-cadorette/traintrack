/** MC-22: boards studied without a move, left and opened again; the time goes on. One unit is 20 seconds. */
import { save, scenario } from '../app';

const UNIT = 20 * 1000;

scenario('clock_forgets_study_time', () => ({ modes: ['daily', 'weekly'], tickMs: UNIT, save: save(1) }), [
  async (app) => {
    await app.launch();
    await app.tap('weeklyChallenge');
    await app.pass(UNIT);
    await app.tap('previousScreen');
    await app.tap('weeklyChallenge');
    await app.draw(1);
    await app.tap('previousScreen');
    await app.tap('dailyPuzzle');
    await app.pass(UNIT);
    await app.tap('previousScreen');
    await app.tap('dailyPuzzle');
    await app.draw(1);
  },
]);
