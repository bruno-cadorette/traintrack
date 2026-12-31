/** MC-2: the summary of a day that is over replays it from the archive, apart from the game of the day. */
import { save, scenario } from '../app';

scenario('replay_drops_today', () => ({ modes: ['daily', 'archive'], save: save(1), at: '23:58' }), [
  async (app) => {
    await app.launch();
    await app.tap('dailyPuzzle');
    await app.draw(1);
    await app.watchTrain();
    await app.passUntil(2, '00:00:05');
    await app.tap('replay');
    await app.draw(0.5);
    await app.tap('previousScreen');
    await app.tap('dailyPuzzle');
    await app.draw(0.5);
  },
]);
